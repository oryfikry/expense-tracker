import { Elysia } from 'elysia'
import { createWalletSchema, updateWalletSchema, walletSchema } from '@budgdt/shared/contracts'
import type { Env } from '../../config/env'
import type { SqliteDatabase } from '../../db/client'
import { executeIdempotentFinanceMutation, requireIdempotencyKey } from '../finance/finance.idempotency'
import { authenticatedRequest, requireRevision } from '../finance/finance.http'
import { parseInput } from '../finance/finance.validation'
import { createWalletService } from './wallets.service'

const bodyWithRevision = <T extends object>(body: unknown, revision: string) => ({
  ...((body && typeof body === 'object') ? body : {}),
  revision,
}) as T

export const walletRoutes = (db: SqliteDatabase, env: Env) => {
  const wallets = createWalletService(db)

  return new Elysia()
    .get('/v1/wallets', ({ request }) => wallets.list(authenticatedRequest(request, db, env).user.id))
    .post('/v1/wallets', async ({ request, set }) => {
      const session = authenticatedRequest(request, db, env)
      const input = parseInput(createWalletSchema, await request.json())
      const result = executeIdempotentFinanceMutation(db, {
        userId: session.user.id,
        operation: 'wallet.create',
        key: requireIdempotencyKey(request),
        command: input,
        create: () => {
          const resource = wallets.create(session.user.id, input)
          return { resourceId: resource.id, resource }
        },
      })
      set.status = result.replayed ? 200 : 201
      set.headers.etag = `"${result.resource.revision}"`
      if (result.replayed) set.headers['idempotency-replayed'] = 'true'
      return walletSchema.parse(result.resource)
    })
    .get('/v1/wallets/:walletId', ({ params, request, set }) => {
      const wallet = wallets.get(authenticatedRequest(request, db, env).user.id, params.walletId)
      set.headers.etag = `"${wallet.revision}"`
      return walletSchema.parse(wallet)
    })
    .patch('/v1/wallets/:walletId', async ({ params, request, set }) => {
      const session = authenticatedRequest(request, db, env)
      const revision = requireRevision(request)
      const input = parseInput(updateWalletSchema, bodyWithRevision(await request.json(), revision))
      const wallet = wallets.update(session.user.id, params.walletId, input)
      set.headers.etag = `"${wallet.revision}"`
      return walletSchema.parse(wallet)
    })
    .delete('/v1/wallets/:walletId', ({ params, request, set }) => {
      const session = authenticatedRequest(request, db, env)
      wallets.archive(session.user.id, params.walletId, requireRevision(request))
      set.status = 204
      return null
    })
}

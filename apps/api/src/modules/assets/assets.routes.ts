import { Elysia } from 'elysia'
import { assetSchema, createAssetSchema, updateAssetSchema } from '@budgdt/shared/contracts'
import type { Env } from '../../config/env'
import type { SqliteDatabase } from '../../db/client'
import { executeIdempotentFinanceMutation, requireIdempotencyKey } from '../finance/finance.idempotency'
import { authenticatedRequest, requireRevision } from '../finance/finance.http'
import { parseInput } from '../finance/finance.validation'
import { createAssetService } from './assets.service'

const bodyWithRevision = <T extends object>(body: unknown, revision: string) => ({
  ...((body && typeof body === 'object') ? body : {}),
  revision,
}) as T

const readJson = (request: Request) => request.json().catch(() => ({}))

export const assetRoutes = (db: SqliteDatabase, env: Env) => {
  const assets = createAssetService(db)

  return new Elysia()
    .get('/v1/assets', ({ request }) => assets.list(authenticatedRequest(request, db, env).user.id))
    .post('/v1/assets', async ({ request, set }) => {
      const session = authenticatedRequest(request, db, env)
      const input = parseInput(createAssetSchema, await readJson(request))
      const result = executeIdempotentFinanceMutation(db, {
        userId: session.user.id,
        operation: 'asset.create',
        key: requireIdempotencyKey(request),
        command: input,
        create: () => {
          const resource = assets.create(session.user.id, input)
          return { resourceId: resource.id, resource }
        },
      })
      set.status = result.replayed ? 200 : 201
      set.headers.etag = `"${result.resource.revision}"`
      if (result.replayed) set.headers['idempotency-replayed'] = 'true'
      return assetSchema.parse(result.resource)
    })
    .get('/v1/assets/:assetId', ({ params, request, set }) => {
      const asset = assets.get(authenticatedRequest(request, db, env).user.id, params.assetId)
      set.headers.etag = `"${asset.revision}"`
      return assetSchema.parse(asset)
    })
    .patch('/v1/assets/:assetId', async ({ params, request, set }) => {
      const revision = requireRevision(request)
      const asset = assets.update(authenticatedRequest(request, db, env).user.id, params.assetId, parseInput(updateAssetSchema, bodyWithRevision(await readJson(request), revision)))
      set.headers.etag = `"${asset.revision}"`
      return assetSchema.parse(asset)
    })
    .delete('/v1/assets/:assetId', ({ params, request, set }) => {
      assets.archive(authenticatedRequest(request, db, env).user.id, params.assetId, requireRevision(request))
      set.status = 204
      return null
    })
}

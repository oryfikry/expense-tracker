import { Elysia } from 'elysia'
import {
  createTransactionSchema,
  transactionListQuerySchema,
  transactionSchema,
  updateTransactionSchema,
} from '@budgdt/shared/contracts'
import type { Env } from '../../config/env'
import type { SqliteDatabase } from '../../db/client'
import { HttpError } from '../../lib/http-error'
import { authenticatedRequest, requireRevision } from '../finance/finance.http'
import { parseInput } from '../finance/finance.validation'
import { createTransactionService } from './transactions.service'

const bodyWithRevision = <T extends object>(body: unknown, revision: string) => ({
  ...((body && typeof body === 'object') ? body : {}),
  revision,
}) as T

const readJson = async (request: Request) => {
  try {
    return await request.json()
  } catch {
    throw new HttpError({
      status: 400,
      title: 'Invalid request',
      code: 'invalid-request',
      detail: 'The request body must contain valid JSON.',
    })
  }
}

export const transactionRoutes = (db: SqliteDatabase, env: Env) => {
  const transactions = createTransactionService(db)

  return new Elysia()
    .get('/v1/transactions', ({ query, request }) => {
      const parsedQuery = parseInput(transactionListQuerySchema, query)
      return transactions.list(authenticatedRequest(request, db, env).user.id, {
        ...parsedQuery,
        limit: parsedQuery.limit ?? 50,
      })
    })
    .post('/v1/transactions', async ({ request, set }) => {
      const session = authenticatedRequest(request, db, env)
      const idempotencyKey = request.headers.get('idempotency-key')
      if (!idempotencyKey) {
        throw new HttpError({
          status: 400,
          title: 'Invalid request',
          code: 'validation-failed',
          detail: 'An Idempotency-Key header is required.',
          errors: [{ path: 'idempotency-key', message: 'An idempotency key is required.', code: 'custom' }],
        })
      }
      const parsedInput = parseInput(createTransactionSchema, await readJson(request))
      const result = transactions.create(session.user.id, {
        ...parsedInput,
        note: parsedInput.note ?? '',
        source: parsedInput.source ?? 'manual',
      }, idempotencyKey)
      set.status = result.duplicate ? 200 : 201
      set.headers.etag = `"${result.transaction.revision}"`
      if (result.duplicate) set.headers['idempotency-replayed'] = 'true'
      return transactionSchema.parse(result.transaction)
    })
    .get('/v1/transactions/:transactionId', ({ params, request, set }) => {
      const transaction = transactions.get(authenticatedRequest(request, db, env).user.id, params.transactionId)
      set.headers.etag = `"${transaction.revision}"`
      return transactionSchema.parse(transaction)
    })
    .patch('/v1/transactions/:transactionId', async ({ params, request, set }) => {
      const session = authenticatedRequest(request, db, env)
      const revision = requireRevision(request)
      const input = parseInput(updateTransactionSchema, bodyWithRevision(await readJson(request), revision))
      const transaction = transactions.update(session.user.id, params.transactionId, input)
      set.headers.etag = `"${transaction.revision}"`
      return transactionSchema.parse(transaction)
    })
    .delete('/v1/transactions/:transactionId', ({ params, request, set }) => {
      const session = authenticatedRequest(request, db, env)
      transactions.archive(session.user.id, params.transactionId, requireRevision(request))
      set.status = 204
      return null
    })
}

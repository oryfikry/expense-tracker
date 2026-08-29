import { Elysia } from 'elysia'
import { categorySchema, createCategorySchema, transactionKindSchema, updateCategoryBudgetSchema, updateCategorySchema } from '@budgdt/shared/contracts'
import type { Env } from '../../config/env'
import type { SqliteDatabase } from '../../db/client'
import { executeIdempotentFinanceMutation, requireIdempotencyKey } from '../finance/finance.idempotency'
import { authenticatedRequest, requireRevision } from '../finance/finance.http'
import { parseInput } from '../finance/finance.validation'
import { createCategoryService } from './categories.service'

const bodyWithRevision = <T extends object>(body: unknown, revision: string) => ({
  ...((body && typeof body === 'object') ? body : {}),
  revision,
}) as T

export const categoryRoutes = (db: SqliteDatabase, env: Env) => {
  const categories = createCategoryService(db)

  return new Elysia()
    .get('/v1/categories', ({ query, request }) => {
      const kind = query.kind === undefined ? undefined : parseInput(transactionKindSchema, query.kind)
      return categories.list(authenticatedRequest(request, db, env).user.id, kind)
    })
    .post('/v1/categories', async ({ request, set }) => {
      const session = authenticatedRequest(request, db, env)
      const input = parseInput(createCategorySchema, await request.json())
      const result = executeIdempotentFinanceMutation(db, {
        userId: session.user.id,
        operation: 'category.create',
        key: requireIdempotencyKey(request),
        command: input,
        create: () => {
          const resource = categories.create(session.user.id, input)
          return { resourceId: resource.id, resource }
        },
      })
      set.status = result.replayed ? 200 : 201
      set.headers.etag = `"${result.resource.revision}"`
      if (result.replayed) set.headers['idempotency-replayed'] = 'true'
      return categorySchema.parse(result.resource)
    })
    .get('/v1/categories/:categoryId', ({ params, request, set }) => {
      const category = categories.get(authenticatedRequest(request, db, env).user.id, params.categoryId)
      set.headers.etag = `"${category.revision}"`
      return categorySchema.parse(category)
    })
    .patch('/v1/categories/:categoryId', async ({ params, request, set }) => {
      const session = authenticatedRequest(request, db, env)
      const revision = requireRevision(request)
      const input = parseInput(updateCategorySchema, bodyWithRevision(await request.json(), revision))
      const category = categories.update(session.user.id, params.categoryId, input)
      set.headers.etag = `"${category.revision}"`
      return categorySchema.parse(category)
    })
    .patch('/v1/categories/:categoryId/budget', async ({ params, request, set }) => {
      const session = authenticatedRequest(request, db, env)
      const revision = requireRevision(request)
      const input = parseInput(updateCategoryBudgetSchema, bodyWithRevision(await request.json(), revision))
      const category = categories.updateBudget(session.user.id, params.categoryId, input)
      set.headers.etag = `"${category.revision}"`
      return categorySchema.parse(category)
    })
    .delete('/v1/categories/:categoryId', ({ params, request, set }) => {
      const session = authenticatedRequest(request, db, env)
      categories.archive(session.user.id, params.categoryId, requireRevision(request))
      set.status = 204
      return null
    })
}

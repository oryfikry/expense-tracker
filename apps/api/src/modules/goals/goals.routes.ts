import { Elysia } from 'elysia'
import { contributeGoalSchema, createGoalSchema, goalSchema, updateGoalSchema } from '@budgdt/shared/contracts'
import type { Env } from '../../config/env'
import type { SqliteDatabase } from '../../db/client'
import { executeIdempotentFinanceMutation, requireIdempotencyKey } from '../finance/finance.idempotency'
import { authenticatedRequest, requireRevision } from '../finance/finance.http'
import { parseInput } from '../finance/finance.validation'
import { createGoalService } from './goals.service'

const bodyWithRevision = <T extends object>(body: unknown, revision: string) => ({
  ...((body && typeof body === 'object') ? body : {}),
  revision,
}) as T

const readJson = (request: Request) => request.json().catch(() => ({}))

export const goalRoutes = (db: SqliteDatabase, env: Env) => {
  const goals = createGoalService(db)

  return new Elysia()
    .get('/v1/goals', ({ request }) => goals.list(authenticatedRequest(request, db, env).user.id))
    .post('/v1/goals', async ({ request, set }) => {
      const session = authenticatedRequest(request, db, env)
      const input = parseInput(createGoalSchema, await readJson(request))
      const result = executeIdempotentFinanceMutation(db, {
        userId: session.user.id,
        operation: 'goal.create',
        key: requireIdempotencyKey(request),
        command: input,
        create: () => {
          const resource = goals.create(session.user.id, input)
          return { resourceId: resource.id, resource }
        },
      })
      set.status = result.replayed ? 200 : 201
      set.headers.etag = `"${result.resource.revision}"`
      if (result.replayed) set.headers['idempotency-replayed'] = 'true'
      return goalSchema.parse(result.resource)
    })
    .get('/v1/goals/:goalId', ({ params, request, set }) => {
      const goal = goals.get(authenticatedRequest(request, db, env).user.id, params.goalId)
      set.headers.etag = `"${goal.revision}"`
      return goalSchema.parse(goal)
    })
    .patch('/v1/goals/:goalId', async ({ params, request, set }) => {
      const revision = requireRevision(request)
      const goal = goals.update(authenticatedRequest(request, db, env).user.id, params.goalId, parseInput(updateGoalSchema, bodyWithRevision(await readJson(request), revision)))
      set.headers.etag = `"${goal.revision}"`
      return goalSchema.parse(goal)
    })
    .post('/v1/goals/:goalId/contributions', async ({ params, request, set }) => {
      const session = authenticatedRequest(request, db, env)
      const revision = requireRevision(request)
      const input = parseInput(contributeGoalSchema, bodyWithRevision(await readJson(request), revision))
      const result = executeIdempotentFinanceMutation(db, {
        userId: session.user.id,
        operation: 'goal.contribution',
        key: requireIdempotencyKey(request),
        command: { goalId: params.goalId, ...input },
        create: () => {
          const resource = goals.contribute(session.user.id, params.goalId, input)
          return { resourceId: resource.id, resource }
        },
      })
      set.headers.etag = `"${result.resource.revision}"`
      if (result.replayed) set.headers['idempotency-replayed'] = 'true'
      return goalSchema.parse(result.resource)
    })
    .delete('/v1/goals/:goalId', ({ params, request, set }) => {
      goals.archive(authenticatedRequest(request, db, env).user.id, params.goalId, requireRevision(request))
      set.status = 204
      return null
    })
}

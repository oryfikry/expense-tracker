import { Elysia } from 'elysia'
import { localV1ImportResponseSchema, localV1ImportSchema } from '@budgdt/shared/contracts'
import type { Env } from '../../config/env'
import type { SqliteDatabase } from '../../db/client'
import { authenticatedRequest } from '../finance/finance.http'
import { parseInput } from '../finance/finance.validation'
import { createImportService } from './imports.service'

const readJson = (request: Request) => request.json().catch(() => ({}))

export const importRoutes = (db: SqliteDatabase, env: Env) => {
  const imports = createImportService(db)

  return new Elysia()
    .post('/v1/imports/local-v1', async ({ request, set }) => {
      const session = authenticatedRequest(request, db, env)
      const result = imports.importLocalV1(session.user.id, parseInput(localV1ImportSchema, await readJson(request)))
      set.status = result.duplicate ? 200 : 201
      return localV1ImportResponseSchema.parse(result)
    })
}

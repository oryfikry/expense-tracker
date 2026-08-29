import { Elysia } from 'elysia'
import type { SqliteDatabase } from '../../db/client'
import { checkDatabase } from '../../db/client'

export const healthRoutes = (db: SqliteDatabase) => new Elysia()
  .get('/health/live', () => ({ status: 'ok' }))
  .get('/health/ready', () => {
    checkDatabase(db)
    return { status: 'ok', database: 'ready' }
  })

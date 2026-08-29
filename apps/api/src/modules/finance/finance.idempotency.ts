import { createHash } from 'node:crypto'
import type { SqliteDatabase } from '../../db/client'
import { HttpError } from '../../lib/http-error'
import { conflict } from './finance.http'

export type FinanceIdempotencyOperation =
  | 'wallet.create'
  | 'category.create'
  | 'goal.create'
  | 'goal.contribution'
  | 'asset.create'

type IdempotencyRecord = {
  request_hash: string
  resource_id: string
  response_body: string
}

type IdempotentMutation<T> = {
  userId: string
  operation: FinanceIdempotencyOperation
  key: string
  command: unknown
  create: () => { resourceId: string; resource: T }
}

const canonicalJson = (value: unknown): string => {
  if (value === null) return 'null'
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Idempotency commands must be JSON serializable.')
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`
  if (typeof value === 'object') {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left.localeCompare(right))
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`
  }
  throw new TypeError('Idempotency commands must be JSON serializable.')
}

const fingerprint = (command: unknown) => createHash('sha256').update(canonicalJson(command)).digest('hex')

const getRecord = (db: SqliteDatabase, userId: string, operation: FinanceIdempotencyOperation, key: string) => (
  db.query(`SELECT request_hash, resource_id, response_body FROM finance_idempotency
    WHERE user_id = ? AND operation = ? AND idempotency_key = ?`).get(userId, operation, key) as IdempotencyRecord | null
)

const insertRecord = (db: SqliteDatabase, input: {
  userId: string
  operation: FinanceIdempotencyOperation
  key: string
  requestHash: string
  resourceId: string
  responseBody: string
  now: string
}) => {
  db.query(`INSERT INTO finance_idempotency (
    user_id, operation, idempotency_key, request_hash, resource_id, response_body, created_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    input.userId, input.operation, input.key, input.requestHash, input.resourceId, input.responseBody, input.now,
  )
}

const replayOrConflict = <T>(record: IdempotencyRecord, requestHash: string) => {
  if (record.request_hash !== requestHash) {
    throw conflict('This Idempotency-Key was already used for a different request.')
  }
  return { resource: JSON.parse(record.response_body) as T, replayed: true }
}

export const requireIdempotencyKey = (request: Request) => {
  const key = request.headers.get('idempotency-key')?.trim()
  if (!key || key.length > 256) {
    throw new HttpError({
      status: 400,
      title: 'Invalid request',
      code: 'validation-failed',
      detail: 'An Idempotency-Key header is required.',
      errors: [{ path: 'idempotency-key', message: 'An idempotency key is required.', code: 'custom' }],
    })
  }
  return key
}

export const executeIdempotentFinanceMutation = <T>(db: SqliteDatabase, mutation: IdempotentMutation<T>) => {
  const requestHash = fingerprint(mutation.command)
  db.exec('BEGIN IMMEDIATE')
  try {
    const existing = getRecord(db, mutation.userId, mutation.operation, mutation.key)
    if (existing) {
      const result = replayOrConflict<T>(existing, requestHash)
      db.exec('COMMIT')
      return result
    }

    const created = mutation.create()
    insertRecord(db, {
      userId: mutation.userId,
      operation: mutation.operation,
      key: mutation.key,
      requestHash,
      resourceId: created.resourceId,
      responseBody: JSON.stringify(created.resource),
      now: new Date().toISOString(),
    })
    db.exec('COMMIT')
    return { resource: created.resource, replayed: false }
  } catch (error) {
    try { db.exec('ROLLBACK') } catch {}
    throw error
  }
}

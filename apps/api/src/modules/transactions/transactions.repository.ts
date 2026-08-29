import type { SqliteDatabase } from '../../db/client'
import { revisionFor } from '../finance/finance.revision'
import type { TransactionRecord } from '../finance/finance.types'

type TransactionRow = {
  id: string
  title: string
  amount_minor: number
  kind: 'income' | 'expense'
  wallet_id: string
  category_id: string | null
  transaction_date: string
  note: string
  source: 'manual' | 'receipt' | 'advisor'
  revision: number
  wallet_name: string | null
  category_name: string | null
}

type IdempotencyRow = {
  request_hash: string
  transaction_id: string
}

export type TransactionCursor = { date: string; id: string }

const transactionFields = `id, title, amount_minor, kind, wallet_id, category_id, transaction_date, note, source, revision,
  (SELECT name FROM wallets WHERE user_id = transactions.user_id AND id = transactions.wallet_id AND deleted_at IS NOT NULL) AS wallet_name,
  (SELECT name FROM categories WHERE user_id = transactions.user_id AND id = transactions.category_id AND deleted_at IS NOT NULL) AS category_name`

const toTransaction = (row: TransactionRow): TransactionRecord => ({
  id: row.id,
  title: row.title,
  amount: row.amount_minor,
  kind: row.kind,
  walletId: row.wallet_id,
  categoryId: row.category_id,
  ...(row.wallet_name ? { walletName: row.wallet_name } : {}),
  ...(row.category_name ? { categoryName: row.category_name } : {}),
  date: row.transaction_date,
  note: row.note,
  source: row.source,
  revision: revisionFor(row.revision),
})

export const encodeCursor = (cursor: TransactionCursor) => Buffer.from(JSON.stringify(cursor)).toString('base64url')

export const decodeCursor = (value: string): TransactionCursor | null => {
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
    return typeof parsed?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) && typeof parsed.id === 'string' && parsed.id.length > 0
      ? { date: parsed.date, id: parsed.id }
      : null
  } catch {
    return null
  }
}

export const listTransactions = (db: SqliteDatabase, input: {
  userId: string
  limit: number
  cursor?: TransactionCursor
  walletId?: string
  categoryId?: string
  kind?: 'income' | 'expense'
  source?: 'manual' | 'receipt' | 'advisor'
  from?: string
  to?: string
  query?: string
}) => {
  const conditions = ['user_id = ?', 'deleted_at IS NULL']
  const values: Array<string | number> = [input.userId]

  if (input.walletId) {
    conditions.push('wallet_id = ?')
    values.push(input.walletId)
  }
  if (input.categoryId) {
    conditions.push('category_id = ?')
    values.push(input.categoryId)
  }
  if (input.kind) {
    conditions.push('kind = ?')
    values.push(input.kind)
  }
  if (input.source) {
    conditions.push('source = ?')
    values.push(input.source)
  }
  if (input.from) {
    conditions.push('transaction_date >= ?')
    values.push(input.from)
  }
  if (input.to) {
    conditions.push('transaction_date <= ?')
    values.push(input.to)
  }
  if (input.query) {
    conditions.push("title LIKE ? ESCAPE '\\'")
    values.push(`%${input.query.replace(/[\\%_]/g, '\\$&')}%`)
  }
  if (input.cursor) {
    conditions.push('(transaction_date < ? OR (transaction_date = ? AND id < ?))')
    values.push(input.cursor.date, input.cursor.date, input.cursor.id)
  }

  values.push(input.limit + 1)
  const rows = db.query(`SELECT ${transactionFields} FROM transactions
    WHERE ${conditions.join(' AND ')}
    ORDER BY transaction_date DESC, id DESC
    LIMIT ?`).all(...values) as TransactionRow[]
  const page = rows.slice(0, input.limit)
  const last = page.at(-1)

  return {
    items: page.map(toTransaction),
    nextCursor: rows.length > input.limit && last ? encodeCursor({ date: last.transaction_date, id: last.id }) : null,
  }
}

export const getTransaction = (db: SqliteDatabase, userId: string, transactionId: string) => {
  const row = db.query(`SELECT ${transactionFields} FROM transactions
    WHERE user_id = ? AND id = ? AND deleted_at IS NULL`).get(userId, transactionId) as TransactionRow | null
  return row ? toTransaction(row) : null
}

export const insertTransaction = (db: SqliteDatabase, input: {
  userId: string
  id: string
  title: string
  amount: number
  kind: 'income' | 'expense'
  walletId: string
  categoryId: string | null
  date: string
  note: string
  source: 'manual' | 'receipt' | 'advisor'
  now: string
}) => {
  db.query(`INSERT INTO transactions (
    user_id, id, wallet_id, category_id, title, amount_minor, kind, transaction_date, note, source, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    input.userId,
    input.id,
    input.walletId,
    input.categoryId,
    input.title,
    input.amount,
    input.kind,
    input.date,
    input.note,
    input.source,
    input.now,
    input.now,
  )
  return getTransaction(db, input.userId, input.id)!
}

export const updateTransaction = (db: SqliteDatabase, input: {
  userId: string
  id: string
  expectedRevision: number
  title?: string
  amount?: number
  kind?: 'income' | 'expense'
  walletId?: string
  categoryId?: string | null
  date?: string
  note?: string
  source?: 'manual' | 'receipt' | 'advisor'
  now: string
}) => {
  const values: Array<string | number | null> = []
  const fields: string[] = []
  const patches = [
    ['title', input.title],
    ['amount_minor', input.amount],
    ['kind', input.kind],
    ['wallet_id', input.walletId],
    ['category_id', input.categoryId],
    ['transaction_date', input.date],
    ['note', input.note],
    ['source', input.source],
  ] as const

  for (const [column, value] of patches) {
    if (value !== undefined) {
      fields.push(`${column} = ?`)
      values.push(value)
    }
  }

  if (!fields.length) return getTransaction(db, input.userId, input.id)
  fields.push('updated_at = ?', 'revision = revision + 1')
  values.push(input.now, input.userId, input.id, input.expectedRevision)
  const result = db.query(`UPDATE transactions SET ${fields.join(', ')}
    WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL`).run(...values)
  return result.changes === 1 ? getTransaction(db, input.userId, input.id) : null
}

export const archiveTransaction = (db: SqliteDatabase, userId: string, transactionId: string, expectedRevision: number, now: string) => {
  const result = db.query(`UPDATE transactions SET deleted_at = ?, updated_at = ?, revision = revision + 1
    WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL`).run(now, now, userId, transactionId, expectedRevision)
  return result.changes === 1
}

export const getIdempotencyRecord = (db: SqliteDatabase, userId: string, key: string) => db.query(`SELECT request_hash, transaction_id
  FROM transaction_idempotency WHERE user_id = ? AND idempotency_key = ?`).get(userId, key) as IdempotencyRow | null

export const insertIdempotencyRecord = (db: SqliteDatabase, input: {
  userId: string
  key: string
  requestHash: string
  transactionId: string
  now: string
}) => {
  db.query(`INSERT INTO transaction_idempotency (
    user_id, idempotency_key, request_hash, transaction_id, created_at
  ) VALUES (?, ?, ?, ?, ?)`).run(input.userId, input.key, input.requestHash, input.transactionId, input.now)
}

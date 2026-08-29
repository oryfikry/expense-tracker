import type { SqliteDatabase } from '../../db/client'
import { revisionFor } from '../finance/finance.revision'
import type { WalletRecord } from '../finance/finance.types'

type WalletRow = {
  id: string
  name: string
  emoji: string
  color: string
  type: string
  opening_balance_minor: number
  current_balance_minor: number
  revision: number
}

const toWallet = (row: WalletRow): WalletRecord => ({
  id: row.id,
  name: row.name,
  emoji: row.emoji,
  color: row.color,
  type: row.type,
  openingBalance: row.opening_balance_minor,
  currentBalance: row.current_balance_minor,
  revision: revisionFor(row.revision),
})

const walletFields = `id, name, emoji, color, type, opening_balance_minor, revision,
  opening_balance_minor + COALESCE((SELECT SUM(CASE WHEN kind = 'income' THEN amount_minor ELSE -amount_minor END)
    FROM transactions
    WHERE transactions.user_id = wallets.user_id
      AND transactions.wallet_id = wallets.id
      AND transactions.deleted_at IS NULL), 0) AS current_balance_minor`
const selectWallet = `SELECT ${walletFields} FROM wallets WHERE user_id = ? AND id = ? AND deleted_at IS NULL`

export const listWallets = (db: SqliteDatabase, userId: string) => (db.query(`SELECT ${walletFields}
  FROM wallets WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, id ASC`).all(userId) as WalletRow[]).map(toWallet)

export const getWallet = (db: SqliteDatabase, userId: string, walletId: string) => {
  const row = db.query(selectWallet).get(userId, walletId) as WalletRow | null
  return row ? toWallet(row) : null
}

export const insertWallet = (db: SqliteDatabase, input: {
  userId: string
  id: string
  name: string
  emoji: string
  color: string
  type: string
  openingBalance: number
  now: string
}) => {
  db.query(`INSERT INTO wallets (
    user_id, id, name, emoji, color, type, opening_balance_minor, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    input.userId, input.id, input.name, input.emoji, input.color, input.type, input.openingBalance, input.now, input.now,
  )
  return getWallet(db, input.userId, input.id)!
}

export const updateWallet = (db: SqliteDatabase, input: {
  userId: string
  id: string
  expectedRevision: number
  name?: string
  emoji?: string
  color?: string
  type?: string
  openingBalance?: number
  now: string
}) => {
  const values: Array<string | number | null> = []
  const fields: string[] = []
  const patches = [
    ['name', input.name],
    ['emoji', input.emoji],
    ['color', input.color],
    ['type', input.type],
    ['opening_balance_minor', input.openingBalance],
  ] as const

  for (const [column, value] of patches) {
    if (value !== undefined) {
      fields.push(`${column} = ?`)
      values.push(value)
    }
  }

  if (!fields.length) return getWallet(db, input.userId, input.id)
  fields.push('updated_at = ?', 'revision = revision + 1')
  values.push(input.now, input.userId, input.id, input.expectedRevision)
  const result = db.query(`UPDATE wallets SET ${fields.join(', ')}
    WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL`).run(...values)
  return result.changes === 1 ? getWallet(db, input.userId, input.id) : null
}

export const hasActiveWalletTransactions = (db: SqliteDatabase, userId: string, walletId: string) => Boolean(
  db.query('SELECT 1 FROM transactions WHERE user_id = ? AND wallet_id = ? AND deleted_at IS NULL LIMIT 1').get(userId, walletId),
)

export const archiveWallet = (db: SqliteDatabase, userId: string, walletId: string, expectedRevision: number, now: string) => {
  const result = db.query(`UPDATE wallets SET deleted_at = ?, updated_at = ?, revision = revision + 1
    WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL`).run(now, now, userId, walletId, expectedRevision)
  return result.changes === 1
}

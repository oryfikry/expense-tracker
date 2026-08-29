import type { SqliteDatabase } from '../../db/client'
import { revisionFor } from '../finance/finance.revision'
import type { CategoryRecord } from '../finance/finance.types'

type CategoryRow = {
  id: string
  name: string
  emoji: string
  color: string
  kind: 'income' | 'expense'
  monthly_budget_minor: number | null
  revision: number
}

const toCategory = (row: CategoryRow): CategoryRecord => ({
  id: row.id,
  name: row.name,
  emoji: row.emoji,
  color: row.color,
  kind: row.kind,
  monthlyBudget: row.monthly_budget_minor,
  revision: revisionFor(row.revision),
})

const categoryFields = 'id, name, emoji, color, kind, monthly_budget_minor, revision'
const selectCategory = `SELECT ${categoryFields} FROM categories WHERE user_id = ? AND id = ? AND deleted_at IS NULL`

export const listCategories = (db: SqliteDatabase, userId: string, kind?: 'income' | 'expense') => {
  const rows = kind
    ? db.query(`SELECT ${categoryFields} FROM categories
        WHERE user_id = ? AND kind = ? AND deleted_at IS NULL ORDER BY created_at ASC, id ASC`).all(userId, kind)
    : db.query(`SELECT ${categoryFields} FROM categories
        WHERE user_id = ? AND deleted_at IS NULL ORDER BY kind ASC, created_at ASC, id ASC`).all(userId)
  return (rows as CategoryRow[]).map(toCategory)
}

export const getCategory = (db: SqliteDatabase, userId: string, categoryId: string) => {
  const row = db.query(selectCategory).get(userId, categoryId) as CategoryRow | null
  return row ? toCategory(row) : null
}

export const insertCategory = (db: SqliteDatabase, input: {
  userId: string
  id: string
  name: string
  emoji: string
  color: string
  kind: 'income' | 'expense'
  monthlyBudget: number | null
  now: string
}) => {
  db.query(`INSERT INTO categories (
    user_id, id, name, emoji, color, kind, monthly_budget_minor, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    input.userId, input.id, input.name, input.emoji, input.color, input.kind, input.monthlyBudget, input.now, input.now,
  )
  return getCategory(db, input.userId, input.id)!
}

export const updateCategory = (db: SqliteDatabase, input: {
  userId: string
  id: string
  expectedRevision: number
  name?: string
  emoji?: string
  color?: string
  kind?: 'income' | 'expense'
  monthlyBudget?: number | null
  now: string
}) => {
  const values: Array<string | number | null> = []
  const fields: string[] = []
  const patches = [
    ['name', input.name],
    ['emoji', input.emoji],
    ['color', input.color],
    ['kind', input.kind],
    ['monthly_budget_minor', input.monthlyBudget],
  ] as const

  for (const [column, value] of patches) {
    if (value !== undefined) {
      fields.push(`${column} = ?`)
      values.push(value)
    }
  }

  if (!fields.length) return getCategory(db, input.userId, input.id)
  fields.push('updated_at = ?', 'revision = revision + 1')
  values.push(input.now, input.userId, input.id, input.expectedRevision)
  const result = db.query(`UPDATE categories SET ${fields.join(', ')}
    WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL`).run(...values)
  return result.changes === 1 ? getCategory(db, input.userId, input.id) : null
}

export const hasActiveCategoryTransactions = (db: SqliteDatabase, userId: string, categoryId: string) => Boolean(
  db.query('SELECT 1 FROM transactions WHERE user_id = ? AND category_id = ? AND deleted_at IS NULL LIMIT 1').get(userId, categoryId),
)

export const archiveCategory = (db: SqliteDatabase, userId: string, categoryId: string, expectedRevision: number, now: string) => {
  const result = db.query(`UPDATE categories SET deleted_at = ?, updated_at = ?, revision = revision + 1
    WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL`).run(now, now, userId, categoryId, expectedRevision)
  return result.changes === 1
}

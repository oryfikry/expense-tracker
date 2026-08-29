import type { SqliteDatabase } from '../../db/client'
import { revisionFor } from '../finance/finance.revision'
import type { GoalRecord } from '../finance/finance.types'

type GoalRow = {
  id: string
  name: string
  emoji: string
  target_amount_minor: number
  saved_amount_minor: number
  deadline: string
  color: string
  revision: number
}

const goalFields = 'id, name, emoji, target_amount_minor, saved_amount_minor, deadline, color, revision'

const toGoal = (row: GoalRow): GoalRecord => ({
  id: row.id,
  name: row.name,
  emoji: row.emoji,
  targetAmount: row.target_amount_minor,
  savedAmount: row.saved_amount_minor,
  deadline: row.deadline,
  color: row.color,
  revision: revisionFor(row.revision),
})

export const listGoals = (db: SqliteDatabase, userId: string) => (db.query(`SELECT ${goalFields} FROM goals
  WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, id ASC`).all(userId) as GoalRow[]).map(toGoal)

export const getGoal = (db: SqliteDatabase, userId: string, goalId: string) => {
  const row = db.query(`SELECT ${goalFields} FROM goals
    WHERE user_id = ? AND id = ? AND deleted_at IS NULL`).get(userId, goalId) as GoalRow | null
  return row ? toGoal(row) : null
}

export const insertGoal = (db: SqliteDatabase, input: {
  userId: string
  id: string
  name: string
  emoji: string
  targetAmount: number
  savedAmount: number
  deadline: string
  color: string
  now: string
}) => {
  db.query(`INSERT INTO goals (
    user_id, id, name, emoji, target_amount_minor, saved_amount_minor, deadline, color, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    input.userId, input.id, input.name, input.emoji, input.targetAmount, input.savedAmount, input.deadline, input.color, input.now, input.now,
  )
  return getGoal(db, input.userId, input.id)!
}

export const updateGoal = (db: SqliteDatabase, input: {
  userId: string
  id: string
  expectedRevision: number
  name?: string
  emoji?: string
  targetAmount?: number
  savedAmount?: number
  deadline?: string
  color?: string
  now: string
}) => {
  const values: Array<string | number> = []
  const fields: string[] = []
  const patches = [
    ['name', input.name],
    ['emoji', input.emoji],
    ['target_amount_minor', input.targetAmount],
    ['saved_amount_minor', input.savedAmount],
    ['deadline', input.deadline],
    ['color', input.color],
  ] as const

  for (const [column, value] of patches) {
    if (value !== undefined) {
      fields.push(`${column} = ?`)
      values.push(value)
    }
  }

  if (!fields.length) return getGoal(db, input.userId, input.id)
  fields.push('updated_at = ?', 'revision = revision + 1')
  values.push(input.now, input.userId, input.id, input.expectedRevision)
  const result = db.query(`UPDATE goals SET ${fields.join(', ')}
    WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL`).run(...values)
  return result.changes === 1 ? getGoal(db, input.userId, input.id) : null
}

export const contributeToGoal = (db: SqliteDatabase, input: {
  userId: string
  id: string
  expectedRevision: number
  amount: number
  now: string
}) => {
  const result = db.query(`UPDATE goals
    SET saved_amount_minor = saved_amount_minor + ?, updated_at = ?, revision = revision + 1
    WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL
      AND saved_amount_minor + ? <= target_amount_minor`).run(
    input.amount, input.now, input.userId, input.id, input.expectedRevision, input.amount,
  )
  return result.changes === 1 ? getGoal(db, input.userId, input.id) : null
}

export const archiveGoal = (db: SqliteDatabase, userId: string, goalId: string, expectedRevision: number, now: string) => {
  const result = db.query(`UPDATE goals SET deleted_at = ?, updated_at = ?, revision = revision + 1
    WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL`).run(now, now, userId, goalId, expectedRevision)
  return result.changes === 1
}

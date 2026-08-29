import type { SqliteDatabase } from '../../db/client'
import { revisionFor } from '../finance/finance.revision'
import type { AssetRecord } from '../finance/finance.types'

type AssetRow = {
  id: string
  name: string
  emoji: string
  value_minor: number
  kind: 'liquid' | 'fixed' | 'liability'
  revision: number
}

const assetFields = 'id, name, emoji, value_minor, kind, revision'

const toAsset = (row: AssetRow): AssetRecord => ({
  id: row.id,
  name: row.name,
  emoji: row.emoji,
  value: row.value_minor,
  kind: row.kind,
  revision: revisionFor(row.revision),
})

export const listAssets = (db: SqliteDatabase, userId: string) => (db.query(`SELECT ${assetFields} FROM assets
  WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at ASC, id ASC`).all(userId) as AssetRow[]).map(toAsset)

export const getAsset = (db: SqliteDatabase, userId: string, assetId: string) => {
  const row = db.query(`SELECT ${assetFields} FROM assets
    WHERE user_id = ? AND id = ? AND deleted_at IS NULL`).get(userId, assetId) as AssetRow | null
  return row ? toAsset(row) : null
}

export const insertAsset = (db: SqliteDatabase, input: {
  userId: string
  id: string
  name: string
  emoji: string
  value: number
  kind: 'liquid' | 'fixed' | 'liability'
  now: string
}) => {
  db.query(`INSERT INTO assets (
    user_id, id, name, emoji, value_minor, kind, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
    input.userId, input.id, input.name, input.emoji, input.value, input.kind, input.now, input.now,
  )
  return getAsset(db, input.userId, input.id)!
}

export const updateAsset = (db: SqliteDatabase, input: {
  userId: string
  id: string
  expectedRevision: number
  name?: string
  emoji?: string
  value?: number
  kind?: 'liquid' | 'fixed' | 'liability'
  now: string
}) => {
  const values: Array<string | number> = []
  const fields: string[] = []
  const patches = [['name', input.name], ['emoji', input.emoji], ['value_minor', input.value], ['kind', input.kind]] as const
  for (const [column, value] of patches) {
    if (value !== undefined) {
      fields.push(`${column} = ?`)
      values.push(value)
    }
  }
  if (!fields.length) return getAsset(db, input.userId, input.id)
  fields.push('updated_at = ?', 'revision = revision + 1')
  values.push(input.now, input.userId, input.id, input.expectedRevision)
  const result = db.query(`UPDATE assets SET ${fields.join(', ')}
    WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL`).run(...values)
  return result.changes === 1 ? getAsset(db, input.userId, input.id) : null
}

export const archiveAsset = (db: SqliteDatabase, userId: string, assetId: string, expectedRevision: number, now: string) => {
  const result = db.query(`UPDATE assets SET deleted_at = ?, updated_at = ?, revision = revision + 1
    WHERE user_id = ? AND id = ? AND revision = ? AND deleted_at IS NULL`).run(now, now, userId, assetId, expectedRevision)
  return result.changes === 1
}

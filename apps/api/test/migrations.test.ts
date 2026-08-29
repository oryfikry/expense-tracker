import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../src/db/client'
import { migrate, migrationStatus } from '../src/db/migrate'

const directories: string[] = []
const createDatabase = () => {
  const directory = mkdtempSync(join(tmpdir(), 'budgdt-db-'))
  directories.push(directory)
  return openDatabase(join(directory, 'finance.db'))
}

afterEach(() => {
  while (directories.length) rmSync(directories.pop()!, { recursive: true, force: true })
})

describe('SQLite migrations', () => {
  test('applies the baseline exactly once and enables integrity constraints', () => {
    const db = createDatabase()
    expect(migrate(db).every((migration) => migration.state === 'applied')).toBe(true)
    expect(migrationStatus(db).every((migration) => migration.state === 'applied')).toBe(true)
    expect(() => db.exec("INSERT INTO transactions (user_id, id, wallet_id, title, amount_minor, kind, transaction_date, created_at, updated_at) VALUES ('missing', 't1', 'missing', 'Test', 1, 'expense', '2026-08-28', '2026-08-28T00:00:00.000Z', '2026-08-28T00:00:00.000Z')")).toThrow()
    expect(db.query('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
    db.close()
  })
})

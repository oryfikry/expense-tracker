import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { SqliteDatabase } from './client'

export type MigrationStatus = { name: string; checksum: string; appliedAt: string | null; state: 'applied' | 'pending' }

type Migration = { name: string; checksum: string; sql: string }
type AppliedMigration = { name: string; checksum: string; applied_at: string }

const migrationsDirectory = Bun.env.MIGRATIONS_PATH || join(dirname(fileURLToPath(import.meta.url)), 'migrations')

const migrationChecksum = (sql: string) => createHash('sha256').update(sql).digest('hex')

const loadMigrations = (): Migration[] => readdirSync(migrationsDirectory)
  .filter((file) => /^\d{4}_.+\.sql$/.test(file))
  .sort()
  .map((name) => {
    const sql = readFileSync(join(migrationsDirectory, name), 'utf8')
    return { name, sql, checksum: migrationChecksum(sql) }
  })

const ensureMigrationsTable = (db: SqliteDatabase) => {
  db.exec(`CREATE TABLE IF NOT EXISTS _migrations (
    name TEXT PRIMARY KEY NOT NULL,
    checksum TEXT NOT NULL,
    applied_at TEXT NOT NULL
  ) STRICT`)
}

const readAppliedMigrations = (db: SqliteDatabase) => db.query('SELECT name, checksum, applied_at FROM _migrations ORDER BY name').all() as AppliedMigration[]

export const migrate = (db: SqliteDatabase) => {
  ensureMigrationsTable(db)
  const migrations = loadMigrations()
  const applied = new Map(readAppliedMigrations(db).map((migration) => [migration.name, migration]))

  for (const migration of migrations) {
    const recorded = applied.get(migration.name)
    if (recorded && recorded.checksum !== migration.checksum) throw new Error(`Migration checksum changed: ${migration.name}`)
    if (recorded) continue

    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(migration.sql)
      db.query('INSERT INTO _migrations (name, checksum, applied_at) VALUES (?, ?, ?)').run(migration.name, migration.checksum, new Date().toISOString())
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  return migrationStatus(db)
}

export const migrationStatus = (db: SqliteDatabase): MigrationStatus[] => {
  ensureMigrationsTable(db)
  const applied = new Map(readAppliedMigrations(db).map((migration) => [migration.name, migration]))
  return loadMigrations().map((migration) => {
    const recorded = applied.get(migration.name)
    if (recorded && recorded.checksum !== migration.checksum) throw new Error(`Migration checksum changed: ${migration.name}`)
    return { name: migration.name, checksum: migration.checksum, appliedAt: recorded?.applied_at ?? null, state: recorded ? 'applied' : 'pending' }
  })
}

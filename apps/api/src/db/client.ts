import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { Database } from 'bun:sqlite'

export type SqliteDatabase = Database

export const openDatabase = (databasePath: string): SqliteDatabase => {
  const absolutePath = resolve(databasePath)
  mkdirSync(dirname(absolutePath), { recursive: true })

  const db = new Database(absolutePath, { create: true })
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA synchronous = FULL')
  db.exec('PRAGMA busy_timeout = 5000')
  db.exec('PRAGMA wal_autocheckpoint = 1000')
  return db
}

export const checkDatabase = (db: SqliteDatabase) => {
  db.query('SELECT 1 AS healthy').get()
  return true
}

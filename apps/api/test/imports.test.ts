import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../src/app'
import type { Env } from '../src/config/env'
import { openDatabase } from '../src/db/client'
import { migrate } from '../src/db/migrate'
import { hashSecret } from '../src/modules/auth/auth.crypto'

const directories: string[] = []
const databases: ReturnType<typeof openDatabase>[] = []

const env: Env = {
  NODE_ENV: 'test',
  PORT: 3000,
  DATABASE_PATH: ':memory:',
  APP_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'error',
  SESSION_PEPPER: 'test-session-pepper-with-at-least-thirty-two-characters',
  SESSION_COOKIE_NAME: 'budgdt_session',
  SESSION_TTL_SECONDS: 3_600,
  LOGIN_STATE_TTL_SECONDS: 600,
}

const createTestApp = () => {
  const directory = mkdtempSync(join(tmpdir(), 'budgdt-imports-'))
  directories.push(directory)
  const db = openDatabase(join(directory, 'finance.db'))
  databases.push(db)
  migrate(db)
  return { app: createApp({ db, env, version: 'test' }), db }
}

const createSession = (db: ReturnType<typeof openDatabase>, userId: string) => {
  const now = new Date().toISOString()
  const token = `session-token-${userId}`
  const csrfToken = `csrf-token-${userId}-with-sufficient-entropy`
  db.query(`INSERT INTO users (id, email, display_name, avatar_url, created_at, updated_at)
    VALUES (?, ?, ?, NULL, ?, ?)`).run(userId, `${userId}@example.com`, userId, now, now)
  db.query(`INSERT INTO sessions (
    id, user_id, token_hash, csrf_token_hash, created_at, last_seen_at, expires_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    `session-${userId}`,
    userId,
    hashSecret(token, env.SESSION_PEPPER!, 'session'),
    hashSecret(csrfToken, env.SESSION_PEPPER!, 'csrf'),
    now,
    now,
    new Date(Date.now() + 3_600_000).toISOString(),
  )
  return { token, csrfToken }
}

const requestFor = (session: { token: string; csrfToken: string }, input: unknown) => new Request('http://api.local/api/v1/imports/local-v1', {
  method: 'POST',
  headers: {
    cookie: `${env.SESSION_COOKIE_NAME}=${session.token}; ${env.SESSION_COOKIE_NAME}_csrf=${session.csrfToken}`,
    origin: env.APP_ORIGIN,
    'x-csrf-token': session.csrfToken,
    'content-type': 'application/json',
  },
  body: JSON.stringify(input),
})

const importPayload = () => ({
  version: 1 as const,
  wallets: [
    { id: 'wallet-z', name: 'Z Wallet', emoji: '💳', color: '#DCEAFF', openingBalance: 50_000, type: 'Bank' },
    { id: 'wallet-a', name: 'A Wallet', emoji: '💵', color: '#FFF0D7', openingBalance: 0, type: 'Cash' },
  ],
  categories: [
    { id: 'category-income', name: 'Gaji', emoji: '💼', color: '#DFF5E5', kind: 'income' as const },
    { id: 'category-food', name: 'Makan', emoji: '🍜', color: '#FFE7C2', kind: 'expense' as const, budget: 500_000 },
  ],
  transactions: [
    { id: 'transaction-z', title: 'Makan siang', amount: 25_000, kind: 'expense' as const, walletId: 'wallet-z', categoryId: 'category-food', date: '2026-08-29', note: 'Nasi', source: 'manual' as const },
    { id: 'transaction-a', title: 'Gaji', amount: 1_000_000, kind: 'income' as const, walletId: 'wallet-a', categoryId: 'category-income', date: '2026-08-01', note: '', source: 'manual' as const },
  ],
  goals: [{ id: 'goal-a', name: 'Dana darurat', emoji: '🛟', target: 1_000_000, saved: 250_000, deadline: '2026-12-31', color: '#C8FF00' }],
  assets: [{ id: 'asset-a', name: 'Reksa Dana', emoji: '📈', value: 1_500_000, kind: 'liquid' as const }],
})

afterEach(() => {
  while (databases.length) databases.pop()!.close()
  while (directories.length) rmSync(directories.pop()!, { recursive: true, force: true })
})

describe('local-v1 imports', () => {
  test('preserves legacy IDs, maps legacy fields, and defaults revisions', async () => {
    const { app, db } = createTestApp()
    const session = createSession(db, 'alice')

    const response = await app.handle(requestFor(session, importPayload()))
    expect(response.status).toBe(201)
    const result = await response.json() as { importId: string; duplicate: boolean; imported: Record<string, number> }
    expect(result).toMatchObject({
      duplicate: false,
      imported: { wallets: 2, categories: 2, transactions: 2, goals: 1, assets: 1 },
    })

    expect(db.query('SELECT id, opening_balance_minor, revision FROM wallets WHERE user_id = ? ORDER BY id').all('alice')).toEqual([
      { id: 'wallet-a', opening_balance_minor: 0, revision: 1 },
      { id: 'wallet-z', opening_balance_minor: 50_000, revision: 1 },
    ])
    expect(db.query('SELECT id, monthly_budget_minor, revision FROM categories WHERE user_id = ? ORDER BY id').all('alice')).toEqual([
      { id: 'category-food', monthly_budget_minor: 500_000, revision: 1 },
      { id: 'category-income', monthly_budget_minor: null, revision: 1 },
    ])
    expect(db.query('SELECT id, wallet_id, category_id, revision FROM transactions WHERE user_id = ? ORDER BY id').all('alice')).toEqual([
      { id: 'transaction-a', wallet_id: 'wallet-a', category_id: 'category-income', revision: 1 },
      { id: 'transaction-z', wallet_id: 'wallet-z', category_id: 'category-food', revision: 1 },
    ])
    expect(db.query('SELECT id, target_amount_minor, saved_amount_minor, revision FROM goals WHERE user_id = ?').get('alice')).toEqual(
      { id: 'goal-a', target_amount_minor: 1_000_000, saved_amount_minor: 250_000, revision: 1 },
    )
    expect(db.query('SELECT id, value_minor, revision FROM assets WHERE user_id = ?').get('alice')).toEqual(
      { id: 'asset-a', value_minor: 1_500_000, revision: 1 },
    )
    expect(db.query('SELECT id, format FROM data_imports WHERE id = ?').get(result.importId)).toEqual({ id: result.importId, format: 'local-v1' })
  })

  test('recognizes equivalent collections reordered by legacy ID as a duplicate', async () => {
    const { app, db } = createTestApp()
    const session = createSession(db, 'alice')
    const payload = importPayload()
    const first = await app.handle(requestFor(session, payload))
    const firstResult = await first.json() as { importId: string }

    const replay = await app.handle(requestFor(session, {
      ...payload,
      wallets: [...payload.wallets].reverse(),
      categories: [...payload.categories].reverse(),
      transactions: [...payload.transactions].reverse(),
    }))
    expect(replay.status).toBe(200)
    expect(await replay.json()).toEqual({
      importId: firstResult.importId,
      duplicate: true,
      imported: { wallets: 0, categories: 0, transactions: 0, goals: 0, assets: 0 },
    })
    expect(db.query('SELECT count(*) AS count FROM data_imports WHERE user_id = ?').get('alice')).toEqual({ count: 1 })
  })

  test('rejects an account with finance rows and leaves no partial import on failure', async () => {
    const { app, db } = createTestApp()
    const session = createSession(db, 'alice')
    const now = new Date().toISOString()
    db.query(`INSERT INTO wallets (user_id, id, name, emoji, color, type, opening_balance_minor, created_at, updated_at, revision)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`).run('alice', 'existing', 'Existing', '💳', '#DCEAFF', 'Bank', 0, now, now)

    const rejected = await app.handle(requestFor(session, importPayload()))
    expect(rejected.status).toBe(409)
    expect(db.query('SELECT count(*) AS count FROM categories WHERE user_id = ?').get('alice')).toEqual({ count: 0 })
    expect(db.query('SELECT count(*) AS count FROM data_imports WHERE user_id = ?').get('alice')).toEqual({ count: 0 })
  })

  test('rolls back all writes when a database constraint fails', async () => {
    const { app, db } = createTestApp()
    const session = createSession(db, 'alice')
    db.exec(`CREATE TRIGGER abort_local_v1_asset_insert
      BEFORE INSERT ON assets
      BEGIN
        SELECT RAISE(ABORT, 'test asset insert failure');
      END`)

    const response = await app.handle(requestFor(session, importPayload()))
    expect(response.status).toBe(500)
    for (const table of ['wallets', 'categories', 'transactions', 'goals', 'assets', 'data_imports']) {
      expect(db.query(`SELECT count(*) AS count FROM ${table} WHERE user_id = ?`).get('alice')).toEqual({ count: 0 })
    }
  })
})

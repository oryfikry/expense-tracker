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
  const directory = mkdtempSync(join(tmpdir(), 'budgdt-finance-'))
  directories.push(directory)
  const db = openDatabase(join(directory, 'finance.db'))
  databases.push(db)
  migrate(db)
  return { app: createApp({ db, env, version: 'test' }), db }
}

const createSession = (db: ReturnType<typeof openDatabase>, user: { id: string; email: string }) => {
  const now = new Date().toISOString()
  const token = `session-token-${user.id}`
  const csrfToken = `csrf-token-${user.id}-with-sufficient-entropy`
  db.query(`INSERT INTO users (id, email, display_name, avatar_url, created_at, updated_at)
    VALUES (?, ?, ?, NULL, ?, ?)`).run(user.id, user.email, user.id, now, now)
  db.query(`INSERT INTO sessions (
    id, user_id, token_hash, csrf_token_hash, created_at, last_seen_at, expires_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    `session-${user.id}`,
    user.id,
    hashSecret(token, env.SESSION_PEPPER!, 'session'),
    hashSecret(csrfToken, env.SESSION_PEPPER!, 'csrf'),
    now,
    now,
    new Date(Date.now() + 3_600_000).toISOString(),
  )
  return { token, csrfToken }
}

let idempotencySequence = 0

const requestFor = (session: { token: string; csrfToken: string }, path: string, init: RequestInit = {}) => {
  const requiresIdempotencyKey = init.method === 'POST' && /^\/v1\/(?:wallets|categories|assets|goals)(?:$|\/[^/]+\/contributions$)/.test(path)
  return new Request(`http://api.local/api${path}`, {
    ...init,
    headers: {
      cookie: `${env.SESSION_COOKIE_NAME}=${session.token}; ${env.SESSION_COOKIE_NAME}_csrf=${session.csrfToken}`,
      origin: env.APP_ORIGIN,
      'x-csrf-token': session.csrfToken,
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(requiresIdempotencyKey ? { 'idempotency-key': `test-finance-create-${++idempotencySequence}` } : {}),
      ...init.headers,
    },
  })
}

afterEach(() => {
  while (databases.length) databases.pop()!.close()
  while (directories.length) {
    try {
      rmSync(directories.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'EBUSY') throw error
    }
  }
})

describe('owner-scoped finance routes', () => {
  test('isolates wallets and rejects stale writes', async () => {
    const { app, db } = createTestApp()
    const alice = createSession(db, { id: 'alice', email: 'alice@example.com' })
    const bob = createSession(db, { id: 'bob', email: 'bob@example.com' })

    const created = await app.handle(requestFor(alice, '/v1/wallets', {
      method: 'POST',
      body: JSON.stringify({ name: 'BCA', emoji: '🏦', color: '#DCEAFF', type: 'Bank', openingBalance: 500_000 }),
    }))
    expect(created.status).toBe(201)
    const wallet = await created.json() as { id: string; revision: string; name: string }
    expect(wallet).toMatchObject({ name: 'BCA', currentBalance: 500_000, revision: '1' })
    expect(created.headers.get('etag')).toBe('"1"')

    const listForBob = await app.handle(requestFor(bob, '/v1/wallets'))
    expect(await listForBob.json()).toEqual([])

    for (const init of [
      {},
      { method: 'PATCH', headers: { 'if-match': '"1"' }, body: JSON.stringify({ name: 'Attempted access' }) },
      { method: 'DELETE', headers: { 'if-match': '"1"' } },
    ]) {
      const response = await app.handle(requestFor(bob, `/v1/wallets/${wallet.id}`, init))
      expect(response.status).toBe(404)
    }

    const updated = await app.handle(requestFor(alice, `/v1/wallets/${wallet.id}`, {
      method: 'PATCH',
      headers: { 'if-match': '"1"' },
      body: JSON.stringify({ name: 'BCA Utama' }),
    }))
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({ name: 'BCA Utama', revision: '2' })

    const stale = await app.handle(requestFor(alice, `/v1/wallets/${wallet.id}`, {
      method: 'PATCH',
      headers: { 'if-match': '"1"' },
      body: JSON.stringify({ name: 'Stale tab' }),
    }))
    expect(stale.status).toBe(409)
  })

  test('isolates categories and protects mutation requests with CSRF', async () => {
    const { app, db } = createTestApp()
    const alice = createSession(db, { id: 'alice', email: 'alice@example.com' })
    const bob = createSession(db, { id: 'bob', email: 'bob@example.com' })

    const missingCsrf = await app.handle(new Request('http://api.local/api/v1/categories', {
      method: 'POST',
      headers: {
        cookie: `${env.SESSION_COOKIE_NAME}=${alice.token}; ${env.SESSION_COOKIE_NAME}_csrf=${alice.csrfToken}`,
        origin: env.APP_ORIGIN,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ name: 'Makan', emoji: '🍜', color: '#FFE7C2', kind: 'expense', monthlyBudget: 500_000 }),
    }))
    expect(missingCsrf.status).toBe(403)

    const created = await app.handle(requestFor(alice, '/v1/categories', {
      method: 'POST',
      body: JSON.stringify({ name: 'Makan', emoji: '🍜', color: '#FFE7C2', kind: 'expense', monthlyBudget: 500_000 }),
    }))
    expect(created.status).toBe(201)
    const category = await created.json() as { id: string; revision: string }

    const otherUserRead = await app.handle(requestFor(bob, `/v1/categories/${category.id}`))
    expect(otherUserRead.status).toBe(404)

    const missingRevision = await app.handle(requestFor(alice, `/v1/categories/${category.id}/budget`, {
      method: 'PATCH',
      body: JSON.stringify({ monthlyBudget: 600_000 }),
    }))
    expect(missingRevision.status).toBe(400)

    const updated = await app.handle(requestFor(alice, `/v1/categories/${category.id}/budget`, {
      method: 'PATCH',
      headers: { 'if-match': `"${category.revision}"` },
      body: JSON.stringify({ monthlyBudget: 600_000 }),
    }))
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({ monthlyBudget: 600_000, revision: '2' })

    const otherUserDelete = await app.handle(requestFor(bob, `/v1/categories/${category.id}`, {
      method: 'DELETE',
      headers: { 'if-match': '"2"' },
    }))
    expect(otherUserDelete.status).toBe(404)
  })

  test('requires, scopes, and replays generic finance idempotency keys', async () => {
    const { app, db } = createTestApp()
    const alice = createSession(db, { id: 'alice', email: 'alice@example.com' })
    const bob = createSession(db, { id: 'bob', email: 'bob@example.com' })
    const walletInput = { name: 'Cash', emoji: '💵', color: '#FFF0D7', type: 'Cash', openingBalance: 100_000 }

    const missingKey = await app.handle(requestFor(alice, '/v1/wallets', {
      method: 'POST',
      headers: { 'idempotency-key': '' },
      body: JSON.stringify(walletInput),
    }))
    expect(missingKey.status).toBe(400)

    const created = await app.handle(requestFor(alice, '/v1/wallets', {
      method: 'POST',
      headers: { 'idempotency-key': 'wallet-create-001' },
      body: JSON.stringify(walletInput),
    }))
    expect(created.status).toBe(201)
    const wallet = await created.json() as { id: string; revision: string }

    const replay = await app.handle(requestFor(alice, '/v1/wallets', {
      method: 'POST',
      headers: { 'idempotency-key': 'wallet-create-001' },
      body: JSON.stringify({ type: 'Cash', openingBalance: 100_000, color: '#FFF0D7', emoji: '💵', name: 'Cash' }),
    }))
    expect(replay.status).toBe(200)
    expect(replay.headers.get('idempotency-replayed')).toBe('true')
    expect(await replay.json()).toMatchObject({ id: wallet.id, revision: '1' })

    const conflictingReplay = await app.handle(requestFor(alice, '/v1/wallets', {
      method: 'POST',
      headers: { 'idempotency-key': 'wallet-create-001' },
      body: JSON.stringify({ ...walletInput, openingBalance: 100_001 }),
    }))
    expect(conflictingReplay.status).toBe(409)

    const sameKeyDifferentOperation = await app.handle(requestFor(alice, '/v1/categories', {
      method: 'POST',
      headers: { 'idempotency-key': 'wallet-create-001' },
      body: JSON.stringify({ name: 'Food', emoji: '🍜', color: '#FFE7C2', kind: 'expense', monthlyBudget: 50_000 }),
    }))
    expect(sameKeyDifferentOperation.status).toBe(201)

    const sameKeyDifferentUser = await app.handle(requestFor(bob, '/v1/wallets', {
      method: 'POST',
      headers: { 'idempotency-key': 'wallet-create-001' },
      body: JSON.stringify(walletInput),
    }))
    expect(sameKeyDifferentUser.status).toBe(201)

    const createdGoal = await app.handle(requestFor(alice, '/v1/goals', {
      method: 'POST',
      headers: { 'idempotency-key': 'goal-create-001' },
      body: JSON.stringify({ name: 'Emergency fund', emoji: '🛟', targetAmount: 100_000, savedAmount: 50_000, deadline: '2026-12-31', color: '#C8FF00' }),
    }))
    expect(createdGoal.status).toBe(201)
    const goal = await createdGoal.json() as { id: string; revision: string }

    const contributionInput = { amount: 20_000 }
    const contribution = await app.handle(requestFor(alice, `/v1/goals/${goal.id}/contributions`, {
      method: 'POST',
      headers: { 'if-match': `"${goal.revision}"`, 'idempotency-key': 'goal-contribution-001' },
      body: JSON.stringify(contributionInput),
    }))
    expect(contribution.status).toBe(200)
    expect(await contribution.json()).toMatchObject({ savedAmount: 70_000, revision: '2' })

    const updatedGoal = await app.handle(requestFor(alice, `/v1/goals/${goal.id}`, {
      method: 'PATCH',
      headers: { 'if-match': '"2"' },
      body: JSON.stringify({ name: 'Emergency fund updated' }),
    }))
    expect(updatedGoal.status).toBe(200)
    expect(await updatedGoal.json()).toMatchObject({ revision: '3' })

    const contributionReplay = await app.handle(requestFor(alice, `/v1/goals/${goal.id}/contributions`, {
      method: 'POST',
      headers: { 'if-match': `"${goal.revision}"`, 'idempotency-key': 'goal-contribution-001' },
      body: JSON.stringify(contributionInput),
    }))
    expect(contributionReplay.status).toBe(200)
    expect(contributionReplay.headers.get('idempotency-replayed')).toBe('true')
    expect(await contributionReplay.json()).toMatchObject({ savedAmount: 70_000, revision: '2' })

    const contributionKeyConflict = await app.handle(requestFor(alice, `/v1/goals/${goal.id}/contributions`, {
      method: 'POST',
      headers: { 'if-match': `"${goal.revision}"`, 'idempotency-key': 'goal-contribution-001' },
      body: JSON.stringify({ amount: 10_000 }),
    }))
    expect(contributionKeyConflict.status).toBe(409)

    const asset = await app.handle(requestFor(alice, '/v1/assets', {
      method: 'POST',
      headers: { 'idempotency-key': 'asset-create-001' },
      body: JSON.stringify({ name: 'Fund', emoji: '📈', value: 1_000, kind: 'liquid' }),
    }))
    expect(asset.status).toBe(201)
  })

  test('creates an idempotent, owner-scoped, cursor-paginated transaction ledger', async () => {
    const { app, db } = createTestApp()
    const alice = createSession(db, { id: 'alice', email: 'alice@example.com' })
    const bob = createSession(db, { id: 'bob', email: 'bob@example.com' })

    const walletResponse = await app.handle(requestFor(alice, '/v1/wallets', {
      method: 'POST',
      body: JSON.stringify({ name: 'BCA', emoji: '🏦', color: '#DCEAFF', type: 'Bank', openingBalance: 0 }),
    }))
    const wallet = await walletResponse.json() as { id: string }

    const categoryResponse = await app.handle(requestFor(alice, '/v1/categories', {
      method: 'POST',
      body: JSON.stringify({ name: 'Makan', emoji: '🍜', color: '#FFE7C2', kind: 'expense', monthlyBudget: 500_000 }),
    }))
    const category = await categoryResponse.json() as { id: string }

    const transactionInput = {
      title: 'Makan siang', amount: 25_000, kind: 'expense', walletId: wallet.id, categoryId: category.id, date: '2026-08-02', note: '', source: 'manual',
    }
    const created = await app.handle(requestFor(alice, '/v1/transactions', {
      method: 'POST',
      headers: { 'idempotency-key': 'create-lunch-001' },
      body: JSON.stringify(transactionInput),
    }))
    expect(created.status).toBe(201)
    const transaction = await created.json() as { id: string; revision: string; title: string }
    expect(transaction).toMatchObject({ title: 'Makan siang', revision: '1' })

    const replay = await app.handle(requestFor(alice, '/v1/transactions', {
      method: 'POST',
      headers: { 'idempotency-key': 'create-lunch-001' },
      body: JSON.stringify(transactionInput),
    }))
    expect(replay.status).toBe(200)
    expect(replay.headers.get('idempotency-replayed')).toBe('true')
    expect((await replay.json() as { id: string }).id).toBe(transaction.id)

    const conflictingReplay = await app.handle(requestFor(alice, '/v1/transactions', {
      method: 'POST',
      headers: { 'idempotency-key': 'create-lunch-001' },
      body: JSON.stringify({ ...transactionInput, amount: 30_000 }),
    }))
    expect(conflictingReplay.status).toBe(409)

    const invalidReference = await app.handle(requestFor(alice, '/v1/transactions', {
      method: 'POST',
      headers: { 'idempotency-key': 'missing-wallet-001' },
      body: JSON.stringify({ ...transactionInput, walletId: 'missing-wallet' }),
    }))
    expect(invalidReference.status).toBe(404)

    const invalidCategoryKind = await app.handle(requestFor(alice, '/v1/transactions', {
      method: 'POST',
      headers: { 'idempotency-key': 'wrong-kind-001' },
      body: JSON.stringify({ ...transactionInput, kind: 'income' }),
    }))
    expect(invalidCategoryKind.status).toBe(409)

    const newer = await app.handle(requestFor(alice, '/v1/transactions', {
      method: 'POST',
      headers: { 'idempotency-key': 'create-newer-001' },
      body: JSON.stringify({ ...transactionInput, title: 'Kopi sore', date: '2026-08-03' }),
    }))
    expect(newer.status).toBe(201)

    const firstPage = await app.handle(requestFor(alice, '/v1/transactions?limit=1'))
    expect(firstPage.status).toBe(200)
    const first = await firstPage.json() as { items: Array<{ title: string }>; nextCursor: string | null }
    expect(first.items).toHaveLength(1)
    expect(first.items[0]?.title).toBe('Kopi sore')
    expect(first.nextCursor).toBeTruthy()

    const secondPage = await app.handle(requestFor(alice, `/v1/transactions?limit=1&cursor=${encodeURIComponent(first.nextCursor!)}`))
    const second = await secondPage.json() as { items: Array<{ id: string; title: string; amount: number; kind: string; walletId: string; categoryId: string | null; date: string; note: string; source: string; revision: string }> }
    expect(second.items).toEqual([{ id: transaction.id, title: 'Makan siang', amount: 25_000, kind: 'expense', walletId: wallet.id, categoryId: category.id, date: '2026-08-02', note: '', source: 'manual', revision: '1' }])

    const bobList = await app.handle(requestFor(bob, '/v1/transactions'))
    expect((await bobList.json() as { items: unknown[] }).items).toEqual([])
    for (const init of [
      {},
      { method: 'PATCH', headers: { 'if-match': '"1"' }, body: JSON.stringify({ title: 'Attempted access' }) },
      { method: 'DELETE', headers: { 'if-match': '"1"' } },
    ]) {
      expect((await app.handle(requestFor(bob, `/v1/transactions/${transaction.id}`, init))).status).toBe(404)
    }

    const deleted = await app.handle(requestFor(alice, `/v1/transactions/${transaction.id}`, {
      method: 'DELETE',
      headers: { 'if-match': '"1"' },
    }))
    expect(deleted.status).toBe(204)
    expect((await app.handle(requestFor(alice, `/v1/transactions/${transaction.id}`))).status).toBe(404)
  })

  test('archives wallets and categories without losing transaction history', async () => {
    const { app, db } = createTestApp()
    const alice = createSession(db, { id: 'alice', email: 'alice@example.com' })

    const walletResponse = await app.handle(requestFor(alice, '/v1/wallets', {
      method: 'POST',
      body: JSON.stringify({ name: 'BCA', emoji: '🏦', color: '#DCEAFF', type: 'Bank', openingBalance: 0 }),
    }))
    const wallet = await walletResponse.json() as { id: string; revision: string }
    const categoryResponse = await app.handle(requestFor(alice, '/v1/categories', {
      method: 'POST',
      body: JSON.stringify({ name: 'Makan', emoji: '🍜', color: '#FFE7C2', kind: 'expense', monthlyBudget: 100_000 }),
    }))
    const category = await categoryResponse.json() as { id: string; revision: string }

    const transactionResponse = await app.handle(requestFor(alice, '/v1/transactions', {
      method: 'POST',
      headers: { 'idempotency-key': 'archive-references-001' },
      body: JSON.stringify({ title: 'Makan siang', amount: 25_000, kind: 'expense', walletId: wallet.id, categoryId: category.id, date: '2026-08-02' }),
    }))
    expect(transactionResponse.status).toBe(201)
    const transaction = await transactionResponse.json() as { id: string; walletId: string; categoryId: string | null; source: string }
    expect(transaction.source).toBe('manual')

    expect((await app.handle(requestFor(alice, `/v1/wallets/${wallet.id}`, {
      method: 'DELETE', headers: { 'if-match': `"${wallet.revision}"` },
    }))).status).toBe(204)
    expect((await app.handle(requestFor(alice, `/v1/categories/${category.id}`, {
      method: 'DELETE', headers: { 'if-match': `"${category.revision}"` },
    }))).status).toBe(204)

    expect(await (await app.handle(requestFor(alice, '/v1/wallets'))).json()).toEqual([])
    expect(await (await app.handle(requestFor(alice, '/v1/categories'))).json()).toEqual([])
    expect((await app.handle(requestFor(alice, `/v1/wallets/${wallet.id}`))).status).toBe(404)
    expect((await app.handle(requestFor(alice, `/v1/categories/${category.id}`))).status).toBe(404)
    expect(await (await app.handle(requestFor(alice, `/v1/transactions/${transaction.id}`))).json()).toMatchObject({
      id: transaction.id,
      walletId: wallet.id,
      categoryId: category.id,
      walletName: 'BCA',
      categoryName: 'Makan',
    })
    expect((await (await app.handle(requestFor(alice, '/v1/transactions'))).json() as { items: Array<{ id: string }> }).items).toMatchObject([{ id: transaction.id }])
  })

  test('rejects invalid category candidates and public non-manual sources', async () => {
    const { app, db } = createTestApp()
    const alice = createSession(db, { id: 'alice', email: 'alice@example.com' })

    const categoryResponse = await app.handle(requestFor(alice, '/v1/categories', {
      method: 'POST',
      body: JSON.stringify({ name: 'Makan', emoji: '🍜', color: '#FFE7C2', kind: 'expense', monthlyBudget: 100_000 }),
    }))
    const category = await categoryResponse.json() as { id: string; revision: string }
    const kindChange = await app.handle(requestFor(alice, `/v1/categories/${category.id}`, {
      method: 'PATCH', headers: { 'if-match': `"${category.revision}"` }, body: JSON.stringify({ kind: 'income' }),
    }))
    expect(kindChange.status).toBe(409)

    const wallet = await (await app.handle(requestFor(alice, '/v1/wallets', {
      method: 'POST',
      body: JSON.stringify({ name: 'Cash', emoji: '💵', color: '#FFF0D7', type: 'Cash', openingBalance: 0 }),
    }))).json() as { id: string }
    const receiptSource = await app.handle(requestFor(alice, '/v1/transactions', {
      method: 'POST', headers: { 'idempotency-key': 'reject-receipt-source-001' },
      body: JSON.stringify({ title: 'Makan', amount: 25_000, kind: 'expense', walletId: wallet.id, categoryId: null, date: '2026-08-02', source: 'receipt' }),
    }))
    expect(receiptSource.status).toBe(400)
  })

  test('caps cash-neutral goal contributions and isolates goals', async () => {
    const { app, db } = createTestApp()
    const alice = createSession(db, { id: 'alice', email: 'alice@example.com' })
    const bob = createSession(db, { id: 'bob', email: 'bob@example.com' })

    const walletResponse = await app.handle(requestFor(alice, '/v1/wallets', {
      method: 'POST',
      body: JSON.stringify({ name: 'Cash', emoji: '💵', color: '#FFF0D7', type: 'Cash', openingBalance: 100_000 }),
    }))
    const wallet = await walletResponse.json() as { id: string; openingBalance: number }

    const created = await app.handle(requestFor(alice, '/v1/goals', {
      method: 'POST',
      body: JSON.stringify({ name: 'Dana darurat', emoji: '🛟', targetAmount: 100_000, savedAmount: 80_000, deadline: '2026-12-31', color: '#C8FF00' }),
    }))
    expect(created.status).toBe(201)
    const goal = await created.json() as { id: string; revision: string; savedAmount: number }
    expect(goal).toMatchObject({ savedAmount: 80_000, revision: '1' })

    const overTarget = await app.handle(requestFor(alice, `/v1/goals/${goal.id}/contributions`, {
      method: 'POST',
      headers: { 'if-match': '"1"' },
      body: JSON.stringify({ amount: 20_001 }),
    }))
    expect(overTarget.status).toBe(409)

    const contribution = await app.handle(requestFor(alice, `/v1/goals/${goal.id}/contributions`, {
      method: 'POST',
      headers: { 'if-match': '"1"' },
      body: JSON.stringify({ amount: 20_000 }),
    }))
    expect(contribution.status).toBe(200)
    expect(await contribution.json()).toMatchObject({ savedAmount: 100_000, revision: '2' })

    const walletAfterContribution = await app.handle(requestFor(alice, `/v1/wallets/${wallet.id}`))
    expect((await walletAfterContribution.json() as { openingBalance: number }).openingBalance).toBe(100_000)
    expect((await app.handle(requestFor(bob, `/v1/goals/${goal.id}`))).status).toBe(404)
  })

  test('isolates assets and rejects stale asset writes', async () => {
    const { app, db } = createTestApp()
    const alice = createSession(db, { id: 'alice', email: 'alice@example.com' })
    const bob = createSession(db, { id: 'bob', email: 'bob@example.com' })

    const created = await app.handle(requestFor(alice, '/v1/assets', {
      method: 'POST',
      body: JSON.stringify({ name: 'Reksa Dana', emoji: '📈', value: 1_500_000, kind: 'liquid' }),
    }))
    expect(created.status).toBe(201)
    const asset = await created.json() as { id: string; revision: string }
    expect(asset.revision).toBe('1')

    expect((await app.handle(requestFor(bob, `/v1/assets/${asset.id}`))).status).toBe(404)
    const updated = await app.handle(requestFor(alice, `/v1/assets/${asset.id}`, {
      method: 'PATCH',
      headers: { 'if-match': '"1"' },
      body: JSON.stringify({ value: 1_600_000 }),
    }))
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({ value: 1_600_000, revision: '2' })

    const stale = await app.handle(requestFor(alice, `/v1/assets/${asset.id}`, {
      method: 'PATCH',
      headers: { 'if-match': '"1"' },
      body: JSON.stringify({ value: 1_700_000 }),
    }))
    expect(stale.status).toBe(409)
  })

  test('returns an owner-scoped budget period summary using dashboard period semantics', async () => {
    const { app, db } = createTestApp()
    const alice = createSession(db, { id: 'alice', email: 'alice@example.com' })
    const bob = createSession(db, { id: 'bob', email: 'bob@example.com' })

    const wallet = await (await app.handle(requestFor(alice, '/v1/wallets', {
      method: 'POST',
      body: JSON.stringify({ name: 'Cash', emoji: '💵', color: '#FFF0D7', type: 'Cash', openingBalance: 0 }),
    }))).json() as { id: string }
    const food = await (await app.handle(requestFor(alice, '/v1/categories', {
      method: 'POST',
      body: JSON.stringify({ name: 'Makan', emoji: '🍜', color: '#FFE7C2', kind: 'expense', monthlyBudget: 100_000 }),
    }))).json() as { id: string; revision: string }
    const transport = await (await app.handle(requestFor(alice, '/v1/categories', {
      method: 'POST',
      body: JSON.stringify({ name: 'Transportasi', emoji: '🚌', color: '#DCEAFF', kind: 'expense', monthlyBudget: null }),
    }))).json() as { id: string }

    for (const [key, input] of [
      ['budget-period-food', { title: 'Makan siang', amount: 130_000, kind: 'expense', walletId: wallet.id, categoryId: food.id, date: '2026-07-31' }],
      ['budget-period-transport', { title: 'Bus', amount: 12_000, kind: 'expense', walletId: wallet.id, categoryId: transport.id, date: '2026-07-30' }],
    ] as const) {
      expect((await app.handle(requestFor(alice, '/v1/transactions', {
        method: 'POST', headers: { 'idempotency-key': key }, body: JSON.stringify(input),
      }))).status).toBe(201)
    }

    const response = await app.handle(requestFor(alice, '/v1/dashboard/budget-period?date=2026-08-15'))
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      period: '2026-07',
      monthlyBudget: 100_000,
      spend: 130_000,
      spendPercent: 100,
      categories: [
        expect.objectContaining({ id: food.id, monthlyBudget: 100_000, spend: 130_000, spendPercent: 100 }),
        expect.objectContaining({ id: transport.id, monthlyBudget: null, spend: 12_000, spendPercent: 0 }),
      ],
    })

    const otherUser = await app.handle(requestFor(bob, '/v1/dashboard/budget-period?date=2026-08-15'))
    expect(await otherUser.json()).toEqual({ period: '2026-08', categories: [], monthlyBudget: 0, spend: 0, spendPercent: 0 })
    expect((await app.handle(requestFor(alice, '/v1/dashboard/budget-period?date=2026-02-30'))).status).toBe(400)

    expect((await app.handle(requestFor(alice, `/v1/categories/${food.id}`, {
      method: 'DELETE', headers: { 'if-match': `"${food.revision}"` },
    }))).status).toBe(204)
    const afterArchive = await (await app.handle(requestFor(alice, '/v1/dashboard/budget-period?date=2026-08-15'))).json() as { categories: Array<{ id: string }>; monthlyBudget: number; spend: number }
    expect(afterArchive.categories.map((category) => category.id)).toEqual([transport.id])
    expect(afterArchive).toMatchObject({ monthlyBudget: 0, spend: 0 })
  })

  test('returns a bounded owner-scoped dashboard summary', async () => {
    const { app, db } = createTestApp()
    const alice = createSession(db, { id: 'alice', email: 'alice@example.com' })
    const bob = createSession(db, { id: 'bob', email: 'bob@example.com' })

    const wallet = await (await app.handle(requestFor(alice, '/v1/wallets', {
      method: 'POST',
      body: JSON.stringify({ name: 'BCA', emoji: '🏦', color: '#DCEAFF', type: 'Bank', openingBalance: 0 }),
    }))).json() as { id: string }
    const expenseCategory = await (await app.handle(requestFor(alice, '/v1/categories', {
      method: 'POST',
      body: JSON.stringify({ name: 'Makan', emoji: '🍜', color: '#FFE7C2', kind: 'expense', monthlyBudget: 100_000 }),
    }))).json() as { id: string }
    const incomeCategory = await (await app.handle(requestFor(alice, '/v1/categories', {
      method: 'POST',
      body: JSON.stringify({ name: 'Gaji', emoji: '💼', color: '#DFF5E5', kind: 'income', monthlyBudget: null }),
    }))).json() as { id: string }

    for (const [key, input] of [
      ['dashboard-income', { title: 'Gaji', amount: 1_000_000, kind: 'income', walletId: wallet.id, categoryId: incomeCategory.id, date: '2026-08-02', note: '', source: 'manual' }],
      ['dashboard-expense-1', { title: 'Sarapan', amount: 20_000, kind: 'expense', walletId: wallet.id, categoryId: expenseCategory.id, date: '2026-08-02', note: '', source: 'manual' }],
      ['dashboard-expense-2', { title: 'Kopi', amount: 10_000, kind: 'expense', walletId: wallet.id, categoryId: expenseCategory.id, date: '2026-08-01', note: '', source: 'manual' }],
    ] as const) {
      expect((await app.handle(requestFor(alice, '/v1/transactions', {
        method: 'POST', headers: { 'idempotency-key': key }, body: JSON.stringify(input),
      }))).status).toBe(201)
    }

    const summaryResponse = await app.handle(requestFor(alice, '/v1/dashboard?date=2026-08-15'))
    expect(summaryResponse.status).toBe(200)
    expect(await summaryResponse.json()).toMatchObject({
      period: '2026-08',
      date: '2026-08-02',
      day: 2,
      daysInPeriod: 31,
      dailyIncome: 1_000_000,
      dailyExpense: 20_000,
      monthlyIncome: 1_000_000,
      monthlyExpense: 30_000,
      monthlyBudget: 100_000,
      remainingBudget: 70_000,
      remainingDays: 30,
      dailyAllowance: 2_333,
      spendPercent: 30,
      daySpendPercent: 100,
    })

    const otherUserSummary = await app.handle(requestFor(bob, '/v1/dashboard?date=2026-08-15'))
    expect(await otherUserSummary.json()).toMatchObject({
      period: '2026-08',
      monthlyIncome: 0,
      monthlyExpense: 0,
      recentTransactions: [],
    })
  })
})

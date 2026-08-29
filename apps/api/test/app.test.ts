import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { problemSchema } from '@budgdt/shared/contracts'
import { createApp } from '../src/app'
import { type Env } from '../src/config/env'
import { openDatabase } from '../src/db/client'
import { migrate } from '../src/db/migrate'

const paths: string[] = []
const databases: ReturnType<typeof openDatabase>[] = []

const securityHeaders = {
  'content-security-policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
} as const

const expectSecurityHeaders = (response: Response) => {
  for (const [name, value] of Object.entries(securityHeaders)) {
    expect(response.headers.get(name)).toBe(value)
  }
}

const createTestApp = (envOverrides: Partial<Env> = {}) => {
  const directory = mkdtempSync(join(tmpdir(), 'budgdt-api-'))
  paths.push(directory)
  const db = openDatabase(join(directory, 'finance.db'))
  databases.push(db)
  migrate(db)
  const env: Env = {
    NODE_ENV: 'test',
    PORT: 0,
    DATABASE_PATH: join(directory, 'finance.db'),
    APP_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'error',
    SESSION_COOKIE_NAME: 'budgdt_session',
    SESSION_TTL_SECONDS: 60 * 60,
    LOGIN_STATE_TTL_SECONDS: 600,
    ...envOverrides,
  }
  return { app: createApp({ env, db, version: 'test' }), db }
}

afterEach(() => {
  while (databases.length) databases.pop()!.close()
  while (paths.length) rmSync(paths.pop()!, { recursive: true, force: true })
})

describe('health API', () => {
  test('reports live, ready, and version status', async () => {
    const { app, db } = createTestApp()
    const live = await app.handle(new Request('http://api.local/api/health/live'))
    expect(live.status).toBe(200)
    expect(await live.json()).toEqual({ status: 'ok' })

    const ready = await app.handle(new Request('http://api.local/api/health/ready'))
    expect(ready.status).toBe(200)
    expect(await ready.json()).toEqual({ status: 'ok', database: 'ready' })

    const version = await app.handle(new Request('http://api.local/api/v1/version'))
    expect(await version.json()).toEqual({ version: 'test' })
    db.close()
  })

  test('adds security headers and preserves a supplied request ID on ordinary responses', async () => {
    const { app, db } = createTestApp()
    const response = await app.handle(new Request('http://api.local/api/v1/version', {
      headers: { 'x-request-id': 'browser-request-123' },
    }))

    expectSecurityHeaders(response)
    expect(response.headers.get('x-request-id')).toBe('browser-request-123')
    db.close()
  })

  test('returns a non-leaking standard problem response for unknown API routes', async () => {
    const { app, db } = createTestApp()
    const response = await app.handle(new Request('http://api.local/api/unknown', {
      headers: { 'x-request-id': 'missing-route-123' },
    }))

    expect(response.status).toBe(404)
    expectSecurityHeaders(response)
    expect(response.headers.get('content-type')).toContain('application/problem+json')
    expect(response.headers.get('x-request-id')).toBe('missing-route-123')
    expect(problemSchema.parse(await response.json())).toMatchObject({
      title: 'Not found',
      status: 404,
      code: 'not-found',
      requestId: 'missing-route-123',
    })
    db.close()
  })

  test('keeps OIDC initiation redirects intact while applying security headers', async () => {
    const { app, db } = createTestApp({
      SESSION_PEPPER: 'test-session-pepper-with-at-least-thirty-two-characters',
      GOOGLE_CLIENT_ID: 'test-client-id',
      GOOGLE_CLIENT_SECRET: 'test-google-client-secret-with-at-least-32-chars',
      GOOGLE_REDIRECT_URI: 'http://api.local/api/v1/auth/google/callback',
    })
    const response = await app.handle(new Request('http://api.local/api/v1/auth/google'))

    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toStartWith('https://accounts.google.com/o/oauth2/v2/auth')
    expectSecurityHeaders(response)
    db.close()
  })

  test('maps unconfigured sign-in and anonymous session checks to safe problems', async () => {
    const { app, db } = createTestApp()

    const signIn = await app.handle(new Request('http://api.local/api/v1/auth/google', {
      headers: { 'x-request-id': 'google-unavailable-123' },
    }))
    expect(signIn.status).toBe(503)
    expect(problemSchema.parse(await signIn.json())).toMatchObject({
      title: 'Sign-in unavailable',
      status: 503,
      code: 'service-unavailable',
      requestId: 'google-unavailable-123',
    })

    const session = await app.handle(new Request('http://api.local/api/v1/auth/session', {
      headers: { 'x-request-id': 'anonymous-session-123' },
    }))
    expect(session.status).toBe(401)
    expect(problemSchema.parse(await session.json())).toMatchObject({
      title: 'Authentication required',
      status: 401,
      code: 'authentication-required',
      requestId: 'anonymous-session-123',
    })
    db.close()
  })
})

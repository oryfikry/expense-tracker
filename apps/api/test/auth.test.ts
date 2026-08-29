import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Env } from '../src/config/env'
import { loadEnv } from '../src/config/env'
import { openDatabase } from '../src/db/client'
import { migrate } from '../src/db/migrate'
import { HttpError } from '../src/lib/http-error'
import { authRoutes } from '../src/modules/auth/auth.routes'
import { hashSecret } from '../src/modules/auth/auth.crypto'
import { getSessionByTokenHash } from '../src/modules/auth/auth.repository'
import { createAuthService, type GoogleOidcClient } from '../src/modules/auth/auth.service'
import { requireCsrfToken, requireSession } from '../src/plugins/auth'

const directories: string[] = []
const databases: ReturnType<typeof openDatabase>[] = []

const createTestDatabase = () => {
  const directory = mkdtempSync(join(tmpdir(), 'budgdt-auth-'))
  directories.push(directory)
  const db = openDatabase(join(directory, 'finance.db'))
  databases.push(db)
  migrate(db)
  return db
}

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
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-google-client-secret-with-at-least-32-chars',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/v1/auth/google/callback',
}

const google: GoogleOidcClient = {
  async exchangeCode({ code, codeVerifier }) {
    expect(code).toBe('authorization-code')
    expect(codeVerifier.length).toBeGreaterThan(40)
    return { idToken: 'verified-by-test-client' }
  },
  async verifyIdentity({ idToken, nonce }) {
    expect(idToken).toBe('verified-by-test-client')
    expect(nonce.length).toBeGreaterThan(20)
    return {
      sub: 'google-subject-123',
      email: 'person@example.com',
      emailVerified: true,
      name: 'Test Person',
      picture: null,
    }
  },
}

afterEach(() => {
  while (databases.length) databases.pop()!.close()
  while (directories.length) rmSync(directories.pop()!, { recursive: true, force: true })
})

describe('Google OIDC service', () => {
  test('uses one-time PKCE state and issues opaque, peppered sessions', async () => {
    const db = createTestDatabase()
    const service = createAuthService({ db, env, google })
    const start = new URL(service.startGoogleLogin('/transactions?from=dashboard'))
    const state = start.searchParams.get('state')!

    expect(start.origin + start.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(start.searchParams.get('code_challenge_method')).toBe('S256')
    expect(start.searchParams.get('code_challenge')).toBeTruthy()
    expect(start.searchParams.get('nonce')).toBeTruthy()

    const storedState = db.query('SELECT state_hash, code_verifier_ciphertext, return_to FROM oauth_login_states').get() as {
      state_hash: string
      code_verifier_ciphertext: string
      return_to: string
    }
    expect(storedState.state_hash).toBe(hashSecret(state, env.SESSION_PEPPER!, 'oauth-state'))
    expect(storedState.code_verifier_ciphertext).not.toContain(start.searchParams.get('code_challenge')!)
    expect(storedState.return_to).toBe('/transactions?from=dashboard')

    const complete = await service.completeGoogleLogin({ state, code: 'authorization-code' })
    expect(complete.returnTo).toBe('/transactions?from=dashboard')
    expect(complete.user).toMatchObject({ email: 'person@example.com', displayName: 'Test Person' })
    expect(complete.token).not.toContain('person@example.com')

    const session = getSessionByTokenHash(db, hashSecret(complete.token, env.SESSION_PEPPER!, 'session'))
    expect(session?.user.id).toBe(complete.user.id)
    expect(session?.csrfTokenHash).toBe(hashSecret(complete.csrfToken, env.SESSION_PEPPER!, 'csrf'))

    await expect(service.completeGoogleLogin({ state, code: 'authorization-code' })).rejects.toBeInstanceOf(HttpError)
  })

  test('keeps a returning Google subject attached to the same owner', async () => {
    const db = createTestDatabase()
    const service = createAuthService({ db, env, google })
    const first = await service.completeGoogleLogin({
      state: new URL(service.startGoogleLogin()).searchParams.get('state')!,
      code: 'authorization-code',
    })
    const second = await service.completeGoogleLogin({
      state: new URL(service.startGoogleLogin()).searchParams.get('state')!,
      code: 'authorization-code',
    })

    expect(second.user.id).toBe(first.user.id)
    expect(db.query("SELECT COUNT(*) AS count FROM users").get()).toEqual({ count: 1 })
    expect(db.query("SELECT COUNT(*) AS count FROM oauth_accounts").get()).toEqual({ count: 1 })
    expect(db.query("SELECT COUNT(*) AS count FROM sessions WHERE revoked_at IS NULL").get()).toEqual({ count: 1 })
  })
})

describe('session and CSRF enforcement', () => {
  test('rejects missing session, rejects CSRF mismatch, and revokes on authorized logout', async () => {
    const db = createTestDatabase()
    const service = createAuthService({ db, env, google })
    const complete = await service.completeGoogleLogin({
      state: new URL(service.startGoogleLogin()).searchParams.get('state')!,
      code: 'authorization-code',
    })
    const cookie = `${env.SESSION_COOKIE_NAME}=${complete.token}; ${env.SESSION_COOKIE_NAME}_csrf=${complete.csrfToken}`

    const session = requireSession(new Request('http://api.local/api/v1/auth/session', { headers: { cookie } }), db, env)
    expect(session.user.email).toBe('person@example.com')
    expect(() => requireCsrfToken(new Request('http://api.local/api/v1/auth/logout', { headers: { cookie, origin: env.APP_ORIGIN, 'x-csrf-token': 'wrong' } }), session, env)).toThrow(HttpError)

    const routes = authRoutes(db, env, google)
    const forbidden = await routes.handle(new Request('http://api.local/v1/auth/logout', { method: 'POST', headers: { cookie } }))
    expect(forbidden.status).toBe(403)

    const response = await routes.handle(new Request('http://api.local/v1/auth/logout', {
      method: 'POST',
      headers: { cookie, origin: env.APP_ORIGIN, 'x-csrf-token': complete.csrfToken },
    }))
    expect(response.status).toBe(204)
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0')
    expect(() => requireSession(new Request('http://api.local/api/v1/auth/session', { headers: { cookie } }), db, env)).toThrow(HttpError)
  })
})

describe('auth configuration', () => {
  test('rejects incomplete or unsafe production configuration', () => {
    expect(() => loadEnv({ NODE_ENV: 'production', APP_ORIGIN: 'http://example.test' })).toThrow()
    expect(() => loadEnv({
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://app.example.test',
      SESSION_PEPPER: env.SESSION_PEPPER,
      GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET,
      GOOGLE_REDIRECT_URI: 'https://api.example.test/api/v1/auth/google/callback',
    })).not.toThrow()
  })
})

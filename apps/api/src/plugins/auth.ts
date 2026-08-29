import type { Env } from '../config/env'
import type { SqliteDatabase } from '../db/client'
import { HttpError } from '../lib/http-error'
import { cookieValue, csrfCookieName } from '../modules/auth/auth.cookies'
import { hashSecret } from '../modules/auth/auth.crypto'
import { getSessionByTokenHash } from '../modules/auth/auth.repository'
import type { AuthSession } from '../modules/auth/auth.types'

export const requireSession = (request: Request, db: SqliteDatabase, env: Env): AuthSession => {
  const token = cookieValue(request, env.SESSION_COOKIE_NAME)
  if (!token || !env.SESSION_PEPPER) {
    throw new HttpError({ status: 401, title: 'Authentication required', code: 'authentication-required' })
  }

  const session = getSessionByTokenHash(db, hashSecret(token, env.SESSION_PEPPER, 'session'))
  if (!session) throw new HttpError({ status: 401, title: 'Authentication required', code: 'authentication-required' })
  return session
}

export const requireCsrfToken = (request: Request, session: AuthSession, env: Env) => {
  const header = request.headers.get('x-csrf-token')
  const cookie = cookieValue(request, csrfCookieName(env))
  if (!header || !cookie || header !== cookie || !env.SESSION_PEPPER || hashSecret(header, env.SESSION_PEPPER, 'csrf') !== session.csrfTokenHash) {
    throw new HttpError({ status: 403, title: 'Invalid CSRF token', code: 'authorization-failed' })
  }
}

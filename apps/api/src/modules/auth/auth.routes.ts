import { Elysia } from 'elysia'
import { sessionSchema } from '@budgdt/shared/contracts'
import type { Env } from '../../config/env'
import type { SqliteDatabase } from '../../db/client'
import { HttpError } from '../../lib/http-error'
import { requireCsrfToken, requireSession } from '../../plugins/auth'
import { assertTrustedOrigin } from '../../plugins/security'
import { clearCsrfCookie, clearSessionCookie, cookieValue, csrfCookie, sessionCookie } from './auth.cookies'
import { createAuthService, type GoogleOidcClient } from './auth.service'

const callbackFailure = (env: Env, reason: string) => {
  const url = new URL('/login', env.APP_ORIGIN)
  url.searchParams.set('error', reason)
  return Response.redirect(url, 303)
}

export const authRoutes = (db: SqliteDatabase, env: Env, google?: GoogleOidcClient) => {
  const auth = createAuthService({ db, env, google })

  return new Elysia()
    .get('/v1/auth/google', ({ query }) => Response.redirect(auth.startGoogleLogin(query.returnTo), 303))
    .get('/v1/auth/google/callback', async ({ query }) => {
      if (query.error || !query.state || !query.code) return callbackFailure(env, 'google-sign-in-failed')

      try {
        const session = await auth.completeGoogleLogin({ state: query.state, code: query.code })
        const response = Response.redirect(new URL(session.returnTo, env.APP_ORIGIN), 303)
        response.headers.append('set-cookie', sessionCookie(session.token, env))
        response.headers.append('set-cookie', csrfCookie(session.csrfToken, env))
        return response
      } catch {
        return callbackFailure(env, 'google-sign-in-failed')
      }
    })
    .get('/v1/auth/session', ({ request }) => {
      const session = requireSession(request, db, env)
      const csrfToken = cookieValue(request, `${env.SESSION_COOKIE_NAME}_csrf`)
      if (!csrfToken) throw new HttpError({ status: 401, title: 'Session expired', code: 'session-expired' })
      return sessionSchema.parse({ user: session.user, csrfToken })
    })
    .post('/v1/auth/logout', ({ request }) => {
      assertTrustedOrigin(request, env)
      const session = requireSession(request, db, env)
      requireCsrfToken(request, session, env)
      const token = cookieValue(request, env.SESSION_COOKIE_NAME)
      auth.logout(token)
      const headers = new Headers()
      headers.append('set-cookie', clearSessionCookie(env))
      headers.append('set-cookie', clearCsrfCookie(env))
      return new Response(null, { status: 204, headers })
    })
}

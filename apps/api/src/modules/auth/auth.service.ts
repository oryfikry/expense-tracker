import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { Env } from '../../config/env'
import { hasGoogleOidcConfig } from '../../config/env'
import type { SqliteDatabase } from '../../db/client'
import { HttpError } from '../../lib/http-error'
import { decryptLoginSecret, encryptLoginSecret, hashSecret, pkceChallenge, randomToken } from './auth.crypto'
import { consumeLoginState, deleteExpiredLoginStates, insertLoginState, insertSession, revokeActiveSessionsForUser, revokeSessionByTokenHash, upsertGoogleUser } from './auth.repository'
import type { GoogleIdentity } from './auth.types'

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com']
const GOOGLE_AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))

export type GoogleOidcClient = {
  exchangeCode(input: { code: string; codeVerifier: string; redirectUri: string; clientId: string; clientSecret: string }): Promise<{ idToken: string }>
  verifyIdentity(input: { idToken: string; nonce: string; clientId: string }): Promise<GoogleIdentity>
}

const googleOidcClient: GoogleOidcClient = {
  async exchangeCode({ code, codeVerifier, redirectUri, clientId, clientSecret }) {
    const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        code,
        code_verifier: codeVerifier,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    })

    const result = await response.json().catch(() => null) as { id_token?: unknown } | null
    if (!response.ok || !result || typeof result.id_token !== 'string') {
      throw new HttpError({ status: 401, title: 'Google sign-in failed', code: 'authentication-required', detail: 'Google could not complete the sign-in request.' })
    }
    return { idToken: result.id_token }
  },

  async verifyIdentity({ idToken, nonce, clientId }) {
    try {
      const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
        audience: clientId,
        issuer: GOOGLE_ISSUERS,
      })
      if (payload.nonce !== nonce || typeof payload.sub !== 'string' || typeof payload.email !== 'string' || payload.email_verified !== true) {
        throw new Error('Invalid Google identity claims')
      }
      return {
        sub: payload.sub,
        email: payload.email,
        emailVerified: payload.email_verified,
        name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim().slice(0, 160) : payload.email,
        picture: typeof payload.picture === 'string' && payload.picture.length <= 2_048 ? payload.picture : null,
      }
    } catch {
      throw new HttpError({ status: 401, title: 'Google sign-in failed', code: 'authentication-required', detail: 'Google identity verification failed.' })
    }
  },
}

const nowPlusSeconds = (seconds: number) => new Date(Date.now() + seconds * 1_000).toISOString()

const safeReturnTo = (value: string | null | undefined) => {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/'
  return value
}

export const createAuthService = ({ db, env, google = googleOidcClient }: { db: SqliteDatabase; env: Env; google?: GoogleOidcClient }) => ({
  startGoogleLogin(returnTo?: string | null) {
    if (!hasGoogleOidcConfig(env)) {
      throw new HttpError({ status: 503, title: 'Sign-in unavailable', code: 'service-unavailable', detail: 'Google sign-in has not been configured.' })
    }

    const state = randomToken()
    const nonce = randomToken()
    const codeVerifier = randomToken(64)
    const now = new Date().toISOString()
    deleteExpiredLoginStates(db, now)
    insertLoginState(db, {
      stateHash: hashSecret(state, env.SESSION_PEPPER, 'oauth-state'),
      nonce,
      codeVerifierCiphertext: encryptLoginSecret(codeVerifier, env.SESSION_PEPPER),
      returnTo: safeReturnTo(returnTo),
      createdAt: now,
      expiresAt: nowPlusSeconds(env.LOGIN_STATE_TTL_SECONDS),
    })

    const authorizationUrl = new URL(GOOGLE_AUTHORIZATION_ENDPOINT)
    authorizationUrl.search = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: env.GOOGLE_REDIRECT_URI,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: pkceChallenge(codeVerifier),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString()
    return authorizationUrl.toString()
  },

  async completeGoogleLogin(input: { state: string; code: string }) {
    if (!hasGoogleOidcConfig(env)) {
      throw new HttpError({ status: 503, title: 'Sign-in unavailable', code: 'service-unavailable' })
    }

    const now = new Date().toISOString()
    const login = consumeLoginState(db, hashSecret(input.state, env.SESSION_PEPPER, 'oauth-state'), now)
    if (!login) throw new HttpError({ status: 401, title: 'Sign-in expired', code: 'authentication-required', detail: 'Start sign-in again and try once more.' })

    let codeVerifier: string
    try {
      codeVerifier = decryptLoginSecret(login.code_verifier_ciphertext, env.SESSION_PEPPER)
    } catch {
      throw new HttpError({ status: 401, title: 'Sign-in failed', code: 'authentication-required' })
    }

    const exchanged = await google.exchangeCode({
      code: input.code,
      codeVerifier,
      redirectUri: env.GOOGLE_REDIRECT_URI,
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    })
    const identity = await google.verifyIdentity({ idToken: exchanged.idToken, nonce: login.nonce, clientId: env.GOOGLE_CLIENT_ID })

    const token = randomToken(48)
    const csrfToken = randomToken(32)
    const expiresAt = nowPlusSeconds(env.SESSION_TTL_SECONDS)
    db.exec('BEGIN IMMEDIATE')
    try {
      const user = upsertGoogleUser(db, {
        userId: crypto.randomUUID(),
        oauthAccountId: crypto.randomUUID(),
        providerAccountId: identity.sub,
        email: identity.email,
        displayName: identity.name,
        avatarUrl: identity.picture,
        now,
      })
      revokeActiveSessionsForUser(db, user.id, now)
      insertSession(db, {
        id: crypto.randomUUID(),
        userId: user.id,
        tokenHash: hashSecret(token, env.SESSION_PEPPER, 'session'),
        csrfTokenHash: hashSecret(csrfToken, env.SESSION_PEPPER, 'csrf'),
        createdAt: now,
        expiresAt,
      })
      db.exec('COMMIT')
      return { user, token, csrfToken, returnTo: login.return_to }
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  },

  logout(token: string | undefined) {
    if (!token || !env.SESSION_PEPPER) return false
    return revokeSessionByTokenHash(db, hashSecret(token, env.SESSION_PEPPER, 'session'), new Date().toISOString())
  },
})

import type { SqliteDatabase } from '../../db/client'
import type { AuthSession, AuthUser } from './auth.types'

type LoginStateRecord = {
  state_hash: string
  nonce: string
  code_verifier_ciphertext: string
  return_to: string
  expires_at: string
  used_at: string | null
}

type SessionRecord = {
  id: string
  csrf_token_hash: string | null
  expires_at: string
  user_id: string
  email: string
  display_name: string
  avatar_url: string | null
}

type UserRecord = {
  id: string
  email: string
  display_name: string
  avatar_url: string | null
}

const toUser = (record: UserRecord): AuthUser => ({
  id: record.id,
  email: record.email,
  displayName: record.display_name,
  avatarUrl: record.avatar_url,
})

const userById = (db: SqliteDatabase, userId: string) => db.query(`SELECT id, email, display_name, avatar_url
  FROM users WHERE id = ? AND deleted_at IS NULL`).get(userId) as UserRecord | null

const userByEmail = (db: SqliteDatabase, email: string) => db.query(`SELECT id, email, display_name, avatar_url
  FROM users WHERE email = ? AND deleted_at IS NULL`).get(email) as UserRecord | null

const userIdByGoogleSubject = (db: SqliteDatabase, providerAccountId: string) => db.query(`SELECT user_id
  FROM oauth_accounts WHERE provider = 'google' AND provider_account_id = ?`).get(providerAccountId) as { user_id: string } | null

export const deleteExpiredLoginStates = (db: SqliteDatabase, now: string) => {
  db.query('DELETE FROM oauth_login_states WHERE expires_at <= ? OR used_at IS NOT NULL').run(now)
}

export const insertLoginState = (db: SqliteDatabase, state: {
  stateHash: string
  nonce: string
  codeVerifierCiphertext: string
  returnTo: string
  createdAt: string
  expiresAt: string
}) => {
  db.query(`INSERT INTO oauth_login_states (
    state_hash, nonce, code_verifier_ciphertext, return_to, created_at, expires_at
  ) VALUES (?, ?, ?, ?, ?, ?)`).run(
    state.stateHash,
    state.nonce,
    state.codeVerifierCiphertext,
    state.returnTo,
    state.createdAt,
    state.expiresAt,
  )
}

export const consumeLoginState = (db: SqliteDatabase, stateHash: string, now: string): LoginStateRecord | null => {
  const state = db.query(`SELECT state_hash, nonce, code_verifier_ciphertext, return_to, expires_at, used_at
    FROM oauth_login_states WHERE state_hash = ?`).get(stateHash) as LoginStateRecord | null

  if (!state || state.used_at || state.expires_at <= now) return null

  const result = db.query('UPDATE oauth_login_states SET used_at = ? WHERE state_hash = ? AND used_at IS NULL').run(now, stateHash)
  return result.changes === 1 ? state : null
}

export const upsertGoogleUser = (db: SqliteDatabase, identity: {
  userId: string
  oauthAccountId: string
  providerAccountId: string
  email: string
  displayName: string
  avatarUrl: string | null
  now: string
}) => {
  const linkedAccount = userIdByGoogleSubject(db, identity.providerAccountId)

  if (linkedAccount) {
    const linkedUser = userById(db, linkedAccount.user_id)
    if (!linkedUser) throw new Error('Google account is linked to an unavailable user')

    const emailOwner = userByEmail(db, identity.email)
    if (emailOwner && emailOwner.id !== linkedUser.id) {
      throw new Error('Google email is already linked to a different user')
    }

    db.query(`UPDATE users
      SET email = ?, display_name = ?, avatar_url = ?, updated_at = ?, deleted_at = NULL
      WHERE id = ?`).run(identity.email, identity.displayName, identity.avatarUrl, identity.now, linkedUser.id)
    return toUser(userById(db, linkedUser.id)!)
  }

  let user = userByEmail(db, identity.email)
  if (!user) {
    db.query(`INSERT INTO users (id, email, display_name, avatar_url, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      identity.userId,
      identity.email,
      identity.displayName,
      identity.avatarUrl,
      identity.now,
      identity.now,
    )
    user = userById(db, identity.userId)
  } else {
    db.query('UPDATE users SET display_name = ?, avatar_url = ?, updated_at = ? WHERE id = ?').run(
      identity.displayName,
      identity.avatarUrl,
      identity.now,
      user.id,
    )
    user = userById(db, user.id)
  }

  if (!user) throw new Error('Failed to persist authenticated user')

  db.query(`INSERT INTO oauth_accounts (id, user_id, provider, provider_account_id, created_at, updated_at)
    VALUES (?, ?, 'google', ?, ?, ?)`).run(
    identity.oauthAccountId,
    user.id,
    identity.providerAccountId,
    identity.now,
    identity.now,
  )

  return toUser(user)
}

export const revokeActiveSessionsForUser = (db: SqliteDatabase, userId: string, now: string) => {
  db.query('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, userId)
}

export const insertSession = (db: SqliteDatabase, session: {
  id: string
  userId: string
  tokenHash: string
  csrfTokenHash: string
  createdAt: string
  expiresAt: string
}) => {
  db.query(`INSERT INTO sessions (
    id, user_id, token_hash, csrf_token_hash, created_at, last_seen_at, expires_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    session.id,
    session.userId,
    session.tokenHash,
    session.csrfTokenHash,
    session.createdAt,
    session.createdAt,
    session.expiresAt,
  )
}

export const getSessionByTokenHash = (db: SqliteDatabase, tokenHash: string): AuthSession | null => {
  const record = db.query(`SELECT s.id, s.csrf_token_hash, s.expires_at,
      u.id AS user_id, u.email, u.display_name, u.avatar_url
    FROM sessions s
    INNER JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.deleted_at IS NULL`).get(tokenHash, new Date().toISOString()) as SessionRecord | null

  if (!record?.csrf_token_hash) return null
  return {
    id: record.id,
    user: {
      id: record.user_id,
      email: record.email,
      displayName: record.display_name,
      avatarUrl: record.avatar_url,
    },
    csrfTokenHash: record.csrf_token_hash,
    expiresAt: record.expires_at,
  }
}

export const revokeSessionByTokenHash = (db: SqliteDatabase, tokenHash: string, now: string) => {
  const result = db.query('UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL').run(now, tokenHash)
  return result.changes === 1
}

export type AuthUser = {
  id: string
  email: string
  displayName: string
  avatarUrl: string | null
}

export type AuthSession = {
  id: string
  user: AuthUser
  csrfTokenHash: string
  expiresAt: string
}

type GoogleIdentityBase = {
  sub: string
  email: string
  emailVerified: boolean
  name: string
  picture: string | null
}

export type GoogleIdentity = GoogleIdentityBase

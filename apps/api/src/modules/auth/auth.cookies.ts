import type { Env } from '../../config/env'

export const csrfCookieName = (env: Env) => `${env.SESSION_COOKIE_NAME}_csrf`

const cookieAttributes = (env: Env, maxAge: number, httpOnly: boolean) => [
  'Path=/api',
  `Max-Age=${maxAge}`,
  'SameSite=Lax',
  ...(env.NODE_ENV === 'production' ? ['Secure'] : []),
  ...(httpOnly ? ['HttpOnly'] : []),
].join('; ')

export const cookieValue = (request: Request, name: string) => {
  const cookies = request.headers.get('cookie') || ''
  for (const part of cookies.split(';')) {
    const [key, ...value] = part.trim().split('=')
    if (key === name) return value.join('=')
  }
  return undefined
}

export const sessionCookie = (token: string, env: Env) => `${env.SESSION_COOKIE_NAME}=${token}; ${cookieAttributes(env, env.SESSION_TTL_SECONDS, true)}`
export const csrfCookie = (token: string, env: Env) => `${csrfCookieName(env)}=${token}; ${cookieAttributes(env, env.SESSION_TTL_SECONDS, false)}`

export const clearSessionCookie = (env: Env) => `${env.SESSION_COOKIE_NAME}=; ${cookieAttributes(env, 0, true)}`
export const clearCsrfCookie = (env: Env) => `${csrfCookieName(env)}=; ${cookieAttributes(env, 0, false)}`

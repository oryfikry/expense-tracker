import type { Env } from '../config/env'
import { trustedOrigins } from '../config/env'
import { HttpError } from '../lib/http-error'

export const assertTrustedOrigin = (request: Request, env: Env) => {
  const origin = request.headers.get('origin')
  if (!origin || !trustedOrigins(env).has(origin)) {
    throw new HttpError({
      status: 403,
      title: 'Origin not allowed',
      code: 'authorization-failed',
      detail: 'This request origin is not trusted.',
    })
  }
}

export const isSafeMethod = (method: string) => ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())

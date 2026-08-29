import type { Env } from '../../config/env'
import type { SqliteDatabase } from '../../db/client'
import { HttpError } from '../../lib/http-error'
import { requireCsrfToken, requireSession } from '../../plugins/auth'
import { assertTrustedOrigin, isSafeMethod } from '../../plugins/security'

export const authenticatedRequest = (request: Request, db: SqliteDatabase, env: Env) => {
  const session = requireSession(request, db, env)

  if (!isSafeMethod(request.method)) {
    assertTrustedOrigin(request, env)
    requireCsrfToken(request, session, env)
  }

  return session
}

export const requireResource = <T>(resource: T | null | undefined): T => {
  if (!resource) throw new HttpError({ status: 404, title: 'Not found', code: 'not-found' })
  return resource
}

export const requireRevision = (request: Request) => {
  const revision = request.headers.get('if-match')?.replace(/^"|"$/g, '')
  if (!revision) {
    throw new HttpError({
      status: 400,
      title: 'Invalid request',
      code: 'validation-failed',
      detail: 'An If-Match revision is required for this request.',
      errors: [{ path: 'if-match', message: 'A resource revision is required.', code: 'custom' }],
    })
  }
  return revision
}

export const conflict = (detail: string) => new HttpError({
  status: 409,
  title: 'Conflict',
  code: 'conflict',
  detail,
})

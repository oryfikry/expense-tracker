import { Elysia } from 'elysia'
import type { ProblemCode, ProblemFieldError } from '@budgdt/shared/contracts'
import type { Env } from './config/env'
import type { SqliteDatabase } from './db/client'
import { healthRoutes } from './modules/health/health.routes'
import { importRoutes } from './modules/imports/imports.routes'
import { assetRoutes } from './modules/assets/assets.routes'
import { authRoutes } from './modules/auth/auth.routes'
import { categoryRoutes } from './modules/categories/categories.routes'
import { dashboardRoutes } from './modules/dashboard/dashboard.routes'
import { goalRoutes } from './modules/goals/goals.routes'
import { HttpError } from './lib/http-error'
import { transactionRoutes } from './modules/transactions/transactions.routes'
import { walletRoutes } from './modules/wallets/wallets.routes'

type AppDependencies = {
  env: Env
  db: SqliteDatabase
  version?: string
}

type Problem = {
  type: string
  title: string
  status: number
  code: ProblemCode
  detail?: string
  requestId: string
  errors?: ProblemFieldError[]
}

type ValidationIssue = {
  path?: unknown
  message?: unknown
  summary?: unknown
  type?: unknown
}

const problem = ({
  status,
  title,
  code,
  requestId,
  detail,
  errors,
}: Omit<Problem, 'type'>): Problem => ({
  type: `https://budgdt.local/problems/${code}`,
  title,
  status,
  code,
  requestId,
  ...(detail ? { detail } : {}),
  ...(errors?.length ? { errors } : {}),
})

const validationErrors = (error: unknown): ProblemFieldError[] => {
  if (!(error instanceof Error) || !('all' in error) || typeof error.all !== 'function') return []

  const issues = error.all() as ValidationIssue[]
  return issues.map((issue) => ({
    path: Array.isArray(issue.path) ? issue.path.join('.') : String(issue.path || 'request'),
    message: String(issue.message || issue.summary || 'Nilai permintaan tidak valid'),
    ...(typeof issue.type === 'string' ? { code: issue.type } : {}),
  }))
}

const requestIdFor = (request: Request) => request.headers.get('x-request-id') || crypto.randomUUID()

const responseSecurityHeaders = {
  'content-security-policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
} as const

const setSecurityHeaders = (headers: Record<string, string | number | undefined>) => {
  Object.assign(headers, responseSecurityHeaders)
}

export const createApp = ({ db, env, version = '0.1.0' }: AppDependencies) => new Elysia({ prefix: '/api' })
  .onAfterHandle(({ request, response, set }) => {
    setSecurityHeaders(set.headers)
    set.headers['x-request-id'] = requestIdFor(request)
    return response
  })
  .onError(({ code, error, request, set }) => {
    const resolvedRequestId = requestIdFor(request)
    const knownError = error instanceof HttpError ? error : null
    const databaseBusy = error instanceof Error && /SQLITE_BUSY|database is locked/i.test(error.message)
    const validationFailed = code === 'VALIDATION' || code === 'PARSE'
    const notFound = code === 'NOT_FOUND'
    const status = knownError?.status ?? (databaseBusy ? 503 : validationFailed ? 400 : notFound ? 404 : 500)

    set.status = status
    setSecurityHeaders(set.headers)
    set.headers['content-type'] = 'application/problem+json; charset=utf-8'
    set.headers['x-request-id'] = resolvedRequestId

    if (knownError) {
      return problem({
        status,
        title: knownError.title,
        code: knownError.code,
        requestId: resolvedRequestId,
        ...(knownError.detail ? { detail: knownError.detail } : {}),
        ...(knownError.errors ? { errors: knownError.errors } : {}),
      })
    }

    if (databaseBusy) {
      return problem({
        status,
        title: 'Database busy',
        code: 'database-busy',
        detail: 'The service is handling another write. Retry this request shortly.',
        requestId: resolvedRequestId,
      })
    }

    if (validationFailed) {
      return problem({
        status,
        title: 'Invalid request',
        code: 'validation-failed',
        detail: 'One or more request values are invalid.',
        requestId: resolvedRequestId,
        errors: validationErrors(error),
      })
    }

    if (notFound) {
      return problem({ status, title: 'Not found', code: 'not-found', requestId: resolvedRequestId })
    }

    return problem({ status, title: 'Internal server error', code: 'internal-error', requestId: resolvedRequestId })
  })
  .use(healthRoutes(db))
  .use(authRoutes(db, env))
  .use(walletRoutes(db, env))
  .use(categoryRoutes(db, env))
  .use(transactionRoutes(db, env))
  .use(dashboardRoutes(db, env))
  .use(goalRoutes(db, env))
  .use(assetRoutes(db, env))
  .use(importRoutes(db, env))
  .get('/v1/version', () => ({ version }))

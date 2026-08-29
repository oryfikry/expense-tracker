import {
  assetSchema,
  budgetPeriodSummarySchema,
  calendarDateSchema,
  categorySchema,
  createAssetSchema,
  createCategorySchema,
  createGoalSchema,
  createTransactionSchema,
  createWalletSchema,
  cursorPageSchema,
  dashboardSummarySchema,
  goalSchema,
  localV1ImportResponseSchema,
  localV1ImportSchema,
  contributeGoalSchema,
  transactionKindSchema,
  transactionListQuerySchema,
  transactionSchema,
  updateAssetSchema,
  updateCategoryBudgetSchema,
  updateCategorySchema,
  updateGoalSchema,
  updateTransactionSchema,
  updateWalletSchema,
  walletSchema,
  sessionSchema,
} from '@budgdt/shared/contracts'
import { z } from 'zod'
import { ApiError, parseProblem } from './api-error'

export const DEFAULT_TIMEOUT_MS = 10_000

let csrfToken = null

export const createIdempotencyKey = () => crypto.randomUUID()
const createRequestId = () => crypto.randomUUID()
const unsafeMethod = (method) => !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())

export const ifMatchHeaders = (revision) => {
  if (typeof revision !== 'string' || !revision.trim()) throw new TypeError('A resource revision is required for If-Match requests')
  return { 'if-match': `"${revision.trim().replace(/^"|"$/g, '')}"` }
}

export const idempotencyHeaders = (key = createIdempotencyKey()) => {
  if (typeof key !== 'string' || !key.trim()) throw new TypeError('An idempotency key is required')
  return { 'idempotency-key': key.trim() }
}

const parseJsonBody = async (response) => {
  const body = await response.text()
  if (!body) return undefined

  try {
    return JSON.parse(body)
  } catch {
    return undefined
  }
}

const combineSignals = (signal, timeoutMs) => {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(new DOMException('The request timed out', 'TimeoutError')), timeoutMs)
  const abort = () => controller.abort(signal?.reason)

  if (signal?.aborted) abort()
  else signal?.addEventListener('abort', abort, { once: true })

  return {
    signal: controller.signal,
    dispose: () => {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
    },
  }
}

const responseSchema = z.unknown()
const resourcePath = (resource, id) => `/api/v1/${resource}/${encodeURIComponent(id)}`
const queryPath = (path, query = {}) => {
  const params = new URLSearchParams()
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
  })
  const search = params.toString()
  return search ? `${path}?${search}` : path
}
const splitRevision = (input, schema) => {
  const parsed = schema.parse(input)
  const { revision, ...body } = parsed
  return { revision, body }
}

export const setCsrfToken = (token) => {
  csrfToken = token || null
}

export const apiRequest = async ({
  path,
  method = 'GET',
  body,
  schema = responseSchema,
  headers = {},
  signal,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) => {
  if (!path.startsWith('/api/')) throw new TypeError('API paths must use the same-origin /api/ prefix')
  if (unsafeMethod(method) && !csrfToken) throw new TypeError('A CSRF token is required for unsafe API requests')

  const requestId = createRequestId()
  const abort = combineSignals(signal, timeoutMs)

  try {
    const response = await fetch(path, {
      method,
      credentials: 'include',
      signal: abort.signal,
      headers: {
        accept: 'application/json, application/problem+json',
        'x-request-id': requestId,
        ...(unsafeMethod(method) ? { 'x-csrf-token': csrfToken } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const responseRequestId = response.headers.get('x-request-id') || requestId
    const parsedBody = await parseJsonBody(response)

    if (!response.ok) throw new ApiError(parseProblem(parsedBody, response.status, responseRequestId))

    return schema.parse(parsedBody)
  } finally {
    abort.dispose()
  }
}

export const versionSchema = z.object({ version: z.string().min(1) })
const transactionPageSchema = cursorPageSchema(transactionSchema)

export const apiClient = {
  getVersion: () => apiRequest({ path: '/api/v1/version', schema: versionSchema }),
  getSession: () => apiRequest({ path: '/api/v1/auth/session', schema: sessionSchema }),
  logout: () => apiRequest({ path: '/api/v1/auth/logout', method: 'POST', schema: z.undefined() }),
  importLocalV1: (input) => apiRequest({
    path: '/api/v1/imports/local-v1',
    method: 'POST',
    body: localV1ImportSchema.parse(input),
    schema: localV1ImportResponseSchema,
  }),

  getDashboard: (date) => apiRequest({
    path: queryPath('/api/v1/dashboard', { date: calendarDateSchema.parse(date) }),
    schema: dashboardSummarySchema,
  }),
  getBudgetPeriod: (date) => apiRequest({
    path: queryPath('/api/v1/dashboard/budget-period', { date: calendarDateSchema.parse(date) }),
    schema: budgetPeriodSummarySchema,
  }),

  listWallets: () => apiRequest({ path: '/api/v1/wallets', schema: z.array(walletSchema) }),
  getWallet: (walletId) => apiRequest({ path: resourcePath('wallets', walletId), schema: walletSchema }),
  createWallet: (input, { idempotencyKey = createIdempotencyKey() } = {}) => apiRequest({
    path: '/api/v1/wallets', method: 'POST', body: createWalletSchema.parse(input), headers: idempotencyHeaders(idempotencyKey), schema: walletSchema,
  }),
  updateWallet: (walletId, input) => {
    const { revision, body } = splitRevision(input, updateWalletSchema)
    return apiRequest({ path: resourcePath('wallets', walletId), method: 'PATCH', body, headers: ifMatchHeaders(revision), schema: walletSchema })
  },
  deleteWallet: (walletId, revision) => apiRequest({ path: resourcePath('wallets', walletId), method: 'DELETE', headers: ifMatchHeaders(revision), schema: z.undefined() }),

  listCategories: ({ kind } = {}) => apiRequest({
    path: queryPath('/api/v1/categories', { kind: kind === undefined ? undefined : transactionKindSchema.parse(kind) }),
    schema: z.array(categorySchema),
  }),
  getCategory: (categoryId) => apiRequest({ path: resourcePath('categories', categoryId), schema: categorySchema }),
  createCategory: (input, { idempotencyKey = createIdempotencyKey() } = {}) => apiRequest({
    path: '/api/v1/categories', method: 'POST', body: createCategorySchema.parse(input), headers: idempotencyHeaders(idempotencyKey), schema: categorySchema,
  }),
  updateCategory: (categoryId, input) => {
    const { revision, body } = splitRevision(input, updateCategorySchema)
    return apiRequest({ path: resourcePath('categories', categoryId), method: 'PATCH', body, headers: ifMatchHeaders(revision), schema: categorySchema })
  },
  updateCategoryBudget: (categoryId, input) => {
    const { revision, body } = splitRevision(input, updateCategoryBudgetSchema)
    return apiRequest({ path: `${resourcePath('categories', categoryId)}/budget`, method: 'PATCH', body, headers: ifMatchHeaders(revision), schema: categorySchema })
  },
  deleteCategory: (categoryId, revision) => apiRequest({ path: resourcePath('categories', categoryId), method: 'DELETE', headers: ifMatchHeaders(revision), schema: z.undefined() }),

  listTransactions: (query = {}) => apiRequest({
    path: queryPath('/api/v1/transactions', transactionListQuerySchema.parse(query)),
    schema: transactionPageSchema,
  }),
  getTransaction: (transactionId) => apiRequest({ path: resourcePath('transactions', transactionId), schema: transactionSchema }),
  createTransaction: (input, { idempotencyKey = createIdempotencyKey() } = {}) => apiRequest({
    path: '/api/v1/transactions', method: 'POST', body: createTransactionSchema.parse(input), headers: idempotencyHeaders(idempotencyKey), schema: transactionSchema,
  }),
  updateTransaction: (transactionId, input) => {
    const { revision, body } = splitRevision(input, updateTransactionSchema)
    return apiRequest({ path: resourcePath('transactions', transactionId), method: 'PATCH', body, headers: ifMatchHeaders(revision), schema: transactionSchema })
  },
  deleteTransaction: (transactionId, revision) => apiRequest({ path: resourcePath('transactions', transactionId), method: 'DELETE', headers: ifMatchHeaders(revision), schema: z.undefined() }),

  listGoals: () => apiRequest({ path: '/api/v1/goals', schema: z.array(goalSchema) }),
  getGoal: (goalId) => apiRequest({ path: resourcePath('goals', goalId), schema: goalSchema }),
  createGoal: (input, { idempotencyKey = createIdempotencyKey() } = {}) => apiRequest({
    path: '/api/v1/goals', method: 'POST', body: createGoalSchema.parse(input), headers: idempotencyHeaders(idempotencyKey), schema: goalSchema,
  }),
  updateGoal: (goalId, input) => {
    const { revision, body } = splitRevision(input, updateGoalSchema)
    return apiRequest({ path: resourcePath('goals', goalId), method: 'PATCH', body, headers: ifMatchHeaders(revision), schema: goalSchema })
  },
  contributeGoal: (goalId, input, { idempotencyKey = createIdempotencyKey() } = {}) => {
    const { revision, body } = splitRevision(input, contributeGoalSchema)
    return apiRequest({
      path: `${resourcePath('goals', goalId)}/contributions`, method: 'POST', body,
      headers: { ...ifMatchHeaders(revision), ...idempotencyHeaders(idempotencyKey) }, schema: goalSchema,
    })
  },
  deleteGoal: (goalId, revision) => apiRequest({ path: resourcePath('goals', goalId), method: 'DELETE', headers: ifMatchHeaders(revision), schema: z.undefined() }),

  listAssets: () => apiRequest({ path: '/api/v1/assets', schema: z.array(assetSchema) }),
  getAsset: (assetId) => apiRequest({ path: resourcePath('assets', assetId), schema: assetSchema }),
  createAsset: (input, { idempotencyKey = createIdempotencyKey() } = {}) => apiRequest({
    path: '/api/v1/assets', method: 'POST', body: createAssetSchema.parse(input), headers: idempotencyHeaders(idempotencyKey), schema: assetSchema,
  }),
  updateAsset: (assetId, input) => {
    const { revision, body } = splitRevision(input, updateAssetSchema)
    return apiRequest({ path: resourcePath('assets', assetId), method: 'PATCH', body, headers: ifMatchHeaders(revision), schema: assetSchema })
  },
  deleteAsset: (assetId, revision) => apiRequest({ path: resourcePath('assets', assetId), method: 'DELETE', headers: ifMatchHeaders(revision), schema: z.undefined() }),
}

import { afterEach, describe, expect, test } from 'bun:test'
import { z } from 'zod'
import { ApiError } from './api-error'
import { apiClient, apiRequest, setCsrfToken } from './client'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
  setCsrfToken(null)
})

describe('apiRequest', () => {
  test('uses same-origin cookies, request IDs, and typed successful responses', async () => {
    let received
    globalThis.fetch = async (path, options) => {
      received = { path, options }
      return new Response(JSON.stringify({ status: 'ok' }), {
        headers: { 'content-type': 'application/json', 'x-request-id': options.headers['x-request-id'] },
      })
    }

    await expect(apiRequest({ path: '/api/health/live', schema: z.object({ status: z.literal('ok') }) })).resolves.toEqual({ status: 'ok' })
    expect(received.path).toBe('/api/health/live')
    expect(received.options.credentials).toBe('include')
    expect(received.options.headers['x-request-id']).toBeString()
  })

  test('turns standard problem details into an ApiError', async () => {
    globalThis.fetch = async () => new Response(JSON.stringify({
      type: 'https://budgdt.local/problems/not-found',
      title: 'Not found',
      status: 404,
      code: 'not-found',
      requestId: 'request-123',
    }), {
      status: 404,
      headers: { 'content-type': 'application/problem+json', 'x-request-id': 'request-123' },
    })

    try {
      await apiRequest({ path: '/api/v1/missing' })
      throw new Error('Expected API request to reject')
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError)
      expect(error.status).toBe(404)
      expect(error.requestId).toBe('request-123')
    }
  })

  test('rejects non-API and malformed success responses', async () => {
    await expect(apiRequest({ path: 'https://untrusted.example/api' })).rejects.toThrow('same-origin')

    globalThis.fetch = async () => new Response(JSON.stringify({ unexpected: true }), { headers: { 'content-type': 'application/json' } })
    await expect(apiRequest({ path: '/api/health/live', schema: z.object({ status: z.literal('ok') }) })).rejects.toThrow()
  })
})

describe('finance client', () => {
  test('sends an encoded dashboard date and parses the shared summary schema', async () => {
    let received
    globalThis.fetch = async (path) => {
      received = path
      return new Response(JSON.stringify({
        period: '2026-08', date: '2026-08-29', day: 29, daysInPeriod: 31,
        dailyIncome: 0, dailyExpense: 0, monthlyIncome: 0, monthlyExpense: 0,
        monthlyBudget: 0, remainingBudget: 0, remainingDays: 2, dailyAllowance: 0,
        spendPercent: 0, daySpendPercent: 0, recentTransactions: [],
      }))
    }

    await expect(apiClient.getDashboard('2026-08-29')).resolves.toMatchObject({ date: '2026-08-29' })
    expect(received).toBe('/api/v1/dashboard?date=2026-08-29')
  })

  test('sends an encoded budget period date and parses the aggregate response', async () => {
    let received
    globalThis.fetch = async (path) => {
      received = path
      return new Response(JSON.stringify({
        period: '2026-08', monthlyBudget: 100_000, spend: 20_000, spendPercent: 20,
        categories: [{ id: 'food', name: 'Makan', emoji: '🍜', color: '#FFE7C2', kind: 'expense', monthlyBudget: 100_000, spend: 20_000, spendPercent: 20, revision: '1' }],
      }))
    }

    await expect(apiClient.getBudgetPeriod('2026-08-29')).resolves.toMatchObject({ period: '2026-08', spend: 20_000 })
    expect(received).toBe('/api/v1/dashboard/budget-period?date=2026-08-29')
  })

  test('sends If-Match and idempotency headers for finance mutations', async () => {
    const requests = []
    setCsrfToken('x'.repeat(32))
    globalThis.fetch = async (path, options) => {
      requests.push({ path, options })
      const transaction = path === '/api/v1/transactions'
        ? { id: 'transaction-1', title: 'Lunch', amount: 20000, kind: 'expense', walletId: 'wallet-1', categoryId: null, date: '2026-08-29', note: '', source: 'manual', revision: '2' }
        : { id: 'wallet-1', name: 'Cash', emoji: '💵', color: '#FFFFFF', type: 'cash', openingBalance: 0, currentBalance: 0, revision: '2' }
      return new Response(JSON.stringify(transaction))
    }

    await apiClient.updateWallet('wallet-1', { name: 'Cash', revision: '1' })
    await apiClient.createWallet({ name: 'Cash', emoji: '💵', color: '#FFFFFF', type: 'cash', openingBalance: 0 }, { idempotencyKey: 'wallet-request-1' })
    await apiClient.createTransaction({ title: 'Lunch', amount: 20000, kind: 'expense', walletId: 'wallet-1', categoryId: null, date: '2026-08-29', note: '', source: 'manual' }, { idempotencyKey: 'transaction-request-1' })

    expect(requests[0].options.headers['if-match']).toBe('"1"')
    expect(requests[1].options.headers['idempotency-key']).toBe('wallet-request-1')
    expect(requests[2].options.headers['idempotency-key']).toBe('transaction-request-1')
  })
})

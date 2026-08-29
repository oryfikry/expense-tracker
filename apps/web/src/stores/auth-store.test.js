import { afterEach, describe, expect, test } from 'bun:test'
import { ApiError } from '../services/api/api-error'
import { apiClient, setCsrfToken } from '../services/api/client'
import { isAuthenticated, useAuthStore } from './auth-store'
import { useFinanceStore } from './finance-store'

const originalGetSession = apiClient.getSession
const originalLogout = apiClient.logout

const resetStore = () => {
  setCsrfToken(null)
  useFinanceStore.getState().resetFinance()
  useAuthStore.setState({ status: 'initializing', user: null, error: null })
}

afterEach(() => {
  apiClient.getSession = originalGetSession
  apiClient.logout = originalLogout
  resetStore()
})

describe('server session auth state', () => {
  test('restores only a verified server session into memory', async () => {
    apiClient.getSession = async () => ({
      user: { id: 'user-1', email: 'person@example.com', displayName: 'Test Person', avatarUrl: null },
      csrfToken: 'a'.repeat(32),
    })

    await useAuthStore.getState().restoreSession()

    expect(useAuthStore.getState()).toMatchObject({
      status: 'authenticated',
      user: { id: 'user-1', email: 'person@example.com' },
    })
    expect(isAuthenticated(useAuthStore.getState())).toBe(true)
  })

  test('treats expired sessions as anonymous without retaining identity', async () => {
    apiClient.getSession = async () => {
      throw new ApiError({ type: 'https://budgdt.local/problems/authentication-required', title: 'Authentication required', status: 401, code: 'authentication-required', requestId: 'test-request' })
    }

    await useAuthStore.getState().restoreSession()

    expect(useAuthStore.getState()).toMatchObject({ status: 'anonymous', user: null, error: null })
  })

  test('clears in-memory identity only after logout succeeds', async () => {
    useAuthStore.setState({ status: 'authenticated', user: { id: 'user-1', email: 'person@example.com' }, error: null })
    apiClient.logout = async () => undefined

    await useAuthStore.getState().signOut()

    expect(useAuthStore.getState()).toMatchObject({ status: 'anonymous', user: null })
    expect(useFinanceStore.getState().wallets).toEqual([])
  })
})

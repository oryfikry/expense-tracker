import { create } from 'zustand'
import { ApiError } from '../services/api/api-error'
import { apiClient, setCsrfToken } from '../services/api/client'
import { useFinanceStore } from './finance-store'

const anonymousState = { status: 'anonymous', user: null, error: null }
let restorePromise = null

const isUnauthenticated = (error) => error instanceof ApiError && [401, 403].includes(error.status)

export const isAuthenticated = (state) => state?.status === 'authenticated' && Boolean(state.user?.id && state.user?.email)

export const useAuthStore = create((set, get) => ({
  status: 'initializing',
  user: null,
  error: null,

  restoreSession: () => {
    if (restorePromise) return restorePromise

    restorePromise = (async () => {
      set({ status: 'initializing', error: null })
      try {
        const session = await apiClient.getSession()
        setCsrfToken(session.csrfToken)
        set({ status: 'authenticated', user: session.user, error: null })
      } catch (error) {
        setCsrfToken(null)
        useFinanceStore.getState().resetFinance()
        if (isUnauthenticated(error)) set(anonymousState)
        else set({ status: 'error', user: null, error })
      } finally {
        restorePromise = null
      }
    })()

    return restorePromise
  },

  beginGoogleSignIn: (returnTo = '/') => {
    const destination = returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/'
    window.location.assign(`/api/v1/auth/google?${new URLSearchParams({ returnTo: destination })}`)
  },

  signOut: async () => {
    if (get().status !== 'authenticated') {
      setCsrfToken(null)
      useFinanceStore.getState().resetFinance()
      set(anonymousState)
      return
    }

    await apiClient.logout()
    setCsrfToken(null)
    useFinanceStore.getState().resetFinance()
    set(anonymousState)
  },
}))

import { create } from 'zustand'
import { apiClient } from '../services/api/client'

const emptyResources = () => ({ wallets: [], categories: [], transactions: [], goals: [], assets: [] })

let dashboardLoad = null

export const useFinanceStore = create((set, get) => ({
  ...emptyResources(),
  dashboard: null,
  dashboardDate: null,
  dashboardStatus: 'idle',
  dashboardError: null,
  resourcesStatus: 'idle',
  resourcesError: null,

  setDashboard: (dashboard) => set({
    dashboard,
    dashboardDate: dashboard?.date ?? null,
    transactions: dashboard?.recentTransactions ?? get().transactions,
    dashboardStatus: dashboard ? 'ready' : 'idle',
    dashboardError: null,
  }),
  setResources: (resources) => set({ ...emptyResources(), ...resources, resourcesStatus: 'ready', resourcesError: null }),
  setDashboardError: (dashboardError) => set({ dashboardStatus: 'error', dashboardError }),
  resetFinance: () => {
    dashboardLoad = null
    set({ ...emptyResources(), dashboard: null, dashboardDate: null, dashboardStatus: 'idle', dashboardError: null, resourcesStatus: 'idle', resourcesError: null })
  },

  loadDashboard: (date) => {
    if (dashboardLoad) return dashboardLoad

    dashboardLoad = (async () => {
      set({ dashboardStatus: 'loading', dashboardError: null, resourcesStatus: 'loading', resourcesError: null })
      try {
        const [dashboard, wallets, categories] = await Promise.all([
          apiClient.getDashboard(date),
          apiClient.listWallets(),
          apiClient.listCategories(),
        ])
        set({
          dashboard,
          dashboardDate: dashboard.date,
          transactions: dashboard.recentTransactions,
          wallets,
          categories,
          dashboardStatus: 'ready',
          dashboardError: null,
          resourcesStatus: 'ready',
          resourcesError: null,
        })
        return dashboard
      } catch (error) {
        set({ dashboardStatus: 'error', dashboardError: error, resourcesStatus: 'error', resourcesError: error })
        throw error
      } finally {
        dashboardLoad = null
      }
    })()

    return dashboardLoad
  },

  // Compatibility alias while remaining strictly in-memory and remote-authoritative.
  resetDemo: () => get().resetFinance(),
}))

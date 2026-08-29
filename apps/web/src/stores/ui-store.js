import { create } from 'zustand'

export const useUiStore = create((set) => ({
  quickAddOpen: false,
  setQuickAddOpen: (quickAddOpen) => set({ quickAddOpen }),
}))

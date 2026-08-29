import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

const id = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
const formatDraftAmount = (amount) => `Rp${amount.toLocaleString('id-ID')}`
const joinItems = (drafts) => drafts.map((draft) => `${draft.title} ${formatDraftAmount(draft.amount)}`).join(drafts.length === 2 ? ' dan ' : ', ')

export const useAdvisorStore = create(
  persist(
    (set, get) => ({
      credits: 246,
      messages: [],
      drafts: [],
      submit: (text, parsedDrafts) => {
        if (get().credits < 1) return false
        const messageId = id('msg')
        const total = parsedDrafts.reduce((sum, item) => sum + item.amount, 0)
        set((state) => ({
          credits: state.credits - 1,
          messages: [...state.messages, { id: messageId, role: 'user', content: text }, { id: id('reply'), role: 'assistant', content: `Oke, aku catat ya: ${joinItems(parsedDrafts)}, total ${formatDraftAmount(total)}, semua dari ${parsedDrafts[0]?.walletId?.toUpperCase() || 'wallet kamu'}. 👍`, draftIds: parsedDrafts.map((item) => item.id) }],
          drafts: [...state.drafts, ...parsedDrafts.map((item) => ({ ...item, messageId }))],
        }))
        return true
      },
      updateDraft: (draftId, input) => set((state) => ({ drafts: state.drafts.map((item) => item.id === draftId ? { ...item, ...input } : item) })),
      setDraftStatus: (draftId, status) => set((state) => ({ drafts: state.drafts.map((item) => item.id === draftId ? { ...item, status } : item) })),
      resetAdvisor: () => set({ credits: 246, messages: [], drafts: [] }),
    }),
    { name: 'saku-advisor-v1', storage: createJSONStorage(() => localStorage) },
  ),
)

export type Revisioned = {
  revision: string
}

export type WalletRecord = {
  id: string
  name: string
  emoji: string
  color: string
  type: string
  openingBalance: number
  currentBalance: number
  revision: string
}

export type CategoryRecord = {
  id: string
  name: string
  emoji: string
  color: string
  kind: 'income' | 'expense'
  monthlyBudget: number | null
  revision: string
}

export type TransactionRecord = {
  id: string
  title: string
  amount: number
  kind: 'income' | 'expense'
  walletId: string
  categoryId: string | null
  walletName?: string
  categoryName?: string
  date: string
  note: string
  source: 'manual' | 'receipt' | 'advisor'
  revision: string
}

export type GoalRecord = {
  id: string
  name: string
  emoji: string
  targetAmount: number
  savedAmount: number
  deadline: string
  color: string
  revision: string
}

export type AssetRecord = {
  id: string
  name: string
  emoji: string
  value: number
  kind: 'liquid' | 'fixed' | 'liability'
  revision: string
}

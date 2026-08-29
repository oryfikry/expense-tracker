import type { SqliteDatabase } from '../../db/client'
import { revisionFor } from '../finance/finance.revision'
import type { TransactionRecord } from '../finance/finance.types'

type TotalsRow = { income: number | null; expense: number | null }
type AmountRow = { total: number | null }
type DateRow = { date: string | null }
type BudgetCategoryRow = {
  id: string
  name: string
  emoji: string
  color: string
  kind: 'expense'
  monthly_budget_minor: number | null
  revision: number
  spend_minor: number | null
}
type TransactionRow = {
  id: string
  title: string
  amount_minor: number
  kind: 'income' | 'expense'
  wallet_id: string
  category_id: string | null
  transaction_date: string
  note: string
  source: 'manual' | 'receipt' | 'advisor'
  revision: number
  wallet_name: string | null
  category_name: string | null
}

const toTransaction = (row: TransactionRow): TransactionRecord => ({
  id: row.id,
  title: row.title,
  amount: row.amount_minor,
  kind: row.kind,
  walletId: row.wallet_id,
  categoryId: row.category_id,
  ...(row.wallet_name ? { walletName: row.wallet_name } : {}),
  ...(row.category_name ? { categoryName: row.category_name } : {}),
  date: row.transaction_date,
  note: row.note,
  source: row.source,
  revision: revisionFor(row.revision),
})

const transactionFields = `id, title, amount_minor, kind, wallet_id, category_id, transaction_date, note, source, revision,
  (SELECT name FROM wallets WHERE user_id = transactions.user_id AND id = transactions.wallet_id AND deleted_at IS NOT NULL) AS wallet_name,
  (SELECT name FROM categories WHERE user_id = transactions.user_id AND id = transactions.category_id AND deleted_at IS NOT NULL) AS category_name`

const totalsFor = (db: SqliteDatabase, userId: string, from: string, to: string): TotalsRow => db.query(`SELECT
  COALESCE(SUM(CASE WHEN kind = 'income' THEN amount_minor END), 0) AS income,
  COALESCE(SUM(CASE WHEN kind = 'expense' THEN amount_minor END), 0) AS expense
  FROM transactions
  WHERE user_id = ? AND deleted_at IS NULL AND transaction_date >= ? AND transaction_date <= ?`).get(userId, from, to) as TotalsRow

export const activeDashboardPeriod = (db: SqliteDatabase, userId: string, referenceDate: string) => {
  const currentPeriod = referenceDate.slice(0, 7)
  const current = db.query(`SELECT MAX(transaction_date) AS date FROM transactions
    WHERE user_id = ? AND deleted_at IS NULL AND transaction_date >= ? AND transaction_date <= ?`).get(
    userId,
    `${currentPeriod}-01`,
    `${currentPeriod}-31`,
  ) as DateRow
  if (current.date) return currentPeriod

  const latest = db.query(`SELECT MAX(transaction_date) AS date FROM transactions
    WHERE user_id = ? AND deleted_at IS NULL`).get(userId) as DateRow
  return latest.date?.slice(0, 7) ?? currentPeriod
}

export const latestActivityDate = (db: SqliteDatabase, userId: string, period: string) => (db.query(`SELECT MAX(transaction_date) AS date
  FROM transactions WHERE user_id = ? AND deleted_at IS NULL AND transaction_date >= ? AND transaction_date <= ?`).get(
  userId,
  `${period}-01`,
  `${period}-31`,
) as DateRow).date

export const dashboardTotals = (db: SqliteDatabase, userId: string, period: string, date: string) => ({
  monthly: totalsFor(db, userId, `${period}-01`, `${period}-31`),
  daily: totalsFor(db, userId, date, date),
  monthlyBudget: (db.query(`SELECT COALESCE(SUM(monthly_budget_minor), 0) AS total FROM categories
    WHERE user_id = ? AND kind = 'expense' AND deleted_at IS NULL AND monthly_budget_minor IS NOT NULL`).get(userId) as AmountRow).total ?? 0,
})

export const budgetPeriodCategories = (db: SqliteDatabase, userId: string, period: string) => (db.query(`SELECT
  categories.id, categories.name, categories.emoji, categories.color, categories.kind,
  categories.monthly_budget_minor, categories.revision,
  COALESCE(SUM(transactions.amount_minor), 0) AS spend_minor
  FROM categories
  LEFT JOIN transactions ON transactions.user_id = categories.user_id
    AND transactions.category_id = categories.id
    AND transactions.kind = 'expense'
    AND transactions.deleted_at IS NULL
    AND transactions.transaction_date >= ?
    AND transactions.transaction_date <= ?
  WHERE categories.user_id = ?
    AND categories.kind = 'expense'
    AND categories.deleted_at IS NULL
  GROUP BY categories.user_id, categories.id
  ORDER BY categories.created_at ASC, categories.name COLLATE NOCASE ASC, categories.id ASC`).all(
  `${period}-01`,
  `${period}-31`,
  userId,
) as BudgetCategoryRow[]).map((row) => ({
  id: row.id,
  name: row.name,
  emoji: row.emoji,
  color: row.color,
  kind: row.kind,
  monthlyBudget: row.monthly_budget_minor,
  revision: revisionFor(row.revision),
  spend: row.spend_minor ?? 0,
}))

export const recentDashboardTransactions = (db: SqliteDatabase, userId: string, limit = 10) => (db.query(`SELECT
  ${transactionFields}
  FROM transactions
  WHERE user_id = ? AND deleted_at IS NULL
  ORDER BY transaction_date DESC, id DESC
  LIMIT ?`).all(userId, limit) as TransactionRow[]).map(toTransaction)

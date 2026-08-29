import { daysInMonth, monthKey, today } from './dates'

export const walletBalance = (wallet, transactions) => wallet.openingBalance + transactions.filter((item) => item.walletId === wallet.id).reduce((total, item) => total + (item.kind === 'income' ? item.amount : -item.amount), 0)
export const totals = (transactions) => transactions.reduce((result, item) => ({ ...result, [item.kind]: result[item.kind] + item.amount }), { income: 0, expense: 0 })

export const activeFinancePeriod = (transactions, referenceDate = today()) => {
  const currentPeriod = monthKey(referenceDate)
  if (transactions.some((item) => monthKey(item.date) === currentPeriod)) return currentPeriod
  return transactions.reduce((latest, item) => (!latest || item.date > latest ? item.date : latest), '')?.slice(0, 7) || currentPeriod
}

export const transactionsForMonth = (transactions, month = activeFinancePeriod(transactions)) => transactions.filter((item) => item.date.startsWith(month))
export const categorySpend = (transactions, categoryId, month = activeFinancePeriod(transactions)) => transactionsForMonth(transactions, month).filter((item) => item.kind === 'expense' && item.categoryId === categoryId).reduce((total, item) => total + item.amount, 0)
export const groupedTransactions = (transactions) => Object.entries(transactions.slice().sort((a, b) => b.date.localeCompare(a.date)).reduce((groups, item) => ({ ...groups, [item.date]: [...(groups[item.date] || []), item] }), {}))
export const netWorth = (wallets, transactions, assets) => wallets.reduce((total, wallet) => total + walletBalance(wallet, transactions), 0) + assets.reduce((total, asset) => total + (asset.kind === 'liability' ? -asset.value : asset.value), 0)

const clampPercent = (value) => Math.min(100, Math.max(0, Math.round(value)))

export const dashboardSummary = (transactions, categories, referenceDate = today()) => {
  const period = activeFinancePeriod(transactions, referenceDate)
  const periodTransactions = transactionsForMonth(transactions, period)
  const latestActivityDate = periodTransactions.reduce((latest, item) => (!latest || item.date > latest ? item.date : latest), '')
  const effectiveDate = latestActivityDate || (monthKey(referenceDate) === period ? referenceDate : `${period}-${padDay(daysInMonth(period))}`)
  const day = Number(effectiveDate.slice(-2))
  const periodTotals = totals(periodTransactions)
  const dailyTotals = totals(periodTransactions.filter((item) => item.date === effectiveDate))
  const monthlyBudget = categories.filter((item) => item.kind === 'expense' && Number.isFinite(item.budget)).reduce((total, item) => total + item.budget, 0)
  const remainingBudget = monthlyBudget - periodTotals.expense
  const remainingDays = Math.max(1, daysInMonth(period) - day + 1)
  const dailyAllowance = Math.max(0, Math.floor(remainingBudget / remainingDays))

  return {
    period,
    date: effectiveDate,
    day,
    daysInPeriod: daysInMonth(period),
    monthlyBudget,
    monthlyExpense: periodTotals.expense,
    remainingBudget,
    remainingDays,
    dailyAllowance,
    dailyIncome: dailyTotals.income,
    dailyExpense: dailyTotals.expense,
    spendPercent: monthlyBudget ? clampPercent((periodTotals.expense / monthlyBudget) * 100) : 0,
    daySpendPercent: dailyAllowance ? clampPercent((dailyTotals.expense / dailyAllowance) * 100) : 0,
  }
}

const padDay = (value) => String(value).padStart(2, '0')

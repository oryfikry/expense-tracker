import type { BudgetPeriodSummary, DashboardSummary } from '@budgdt/shared/contracts'
import type { SqliteDatabase } from '../../db/client'
import { activeDashboardPeriod, budgetPeriodCategories, dashboardTotals, latestActivityDate, recentDashboardTransactions } from './dashboard.repository'

const daysInMonth = (period: string) => {
  const [year, month] = period.split('-').map(Number)
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

const lastDateOfPeriod = (period: string) => `${period}-${String(daysInMonth(period)).padStart(2, '0')}`
const clampPercent = (value: number) => Math.min(100, Math.max(0, Math.round(value)))

export const createDashboardService = (db: SqliteDatabase) => ({
  budgetPeriod(userId: string, referenceDate: string): BudgetPeriodSummary {
    const period = activeDashboardPeriod(db, userId, referenceDate)
    const categories = budgetPeriodCategories(db, userId, period).map((category) => ({
      ...category,
      spendPercent: category.monthlyBudget && category.monthlyBudget > 0
        ? clampPercent((category.spend / category.monthlyBudget) * 100)
        : 0,
    }))
    const budgetedCategories = categories.filter((category) => category.monthlyBudget !== null)
    const monthlyBudget = budgetedCategories.reduce((sum, category) => sum + (category.monthlyBudget ?? 0), 0)
    const spend = budgetedCategories.reduce((sum, category) => sum + category.spend, 0)

    return {
      period,
      categories,
      monthlyBudget,
      spend,
      spendPercent: monthlyBudget ? clampPercent((spend / monthlyBudget) * 100) : 0,
    }
  },

  summary(userId: string, referenceDate: string): DashboardSummary & { day: number; daysInPeriod: number } {
    const period = activeDashboardPeriod(db, userId, referenceDate)
    const activityDate = latestActivityDate(db, userId, period)
    const date = activityDate || (referenceDate.startsWith(period) ? referenceDate : lastDateOfPeriod(period))
    const day = Number(date.slice(-2))
    const daysInPeriod = daysInMonth(period)
    const { monthly, daily, monthlyBudget } = dashboardTotals(db, userId, period, date)
    const monthlyIncome = monthly.income ?? 0
    const monthlyExpense = monthly.expense ?? 0
    const dailyIncome = daily.income ?? 0
    const dailyExpense = daily.expense ?? 0
    const remainingBudget = monthlyBudget - monthlyExpense
    const remainingDays = Math.max(1, daysInPeriod - day + 1)
    const dailyAllowance = Math.max(0, Math.floor(remainingBudget / remainingDays))

    return {
      period,
      date,
      day,
      daysInPeriod,
      dailyIncome,
      dailyExpense,
      monthlyIncome,
      monthlyExpense,
      monthlyBudget,
      remainingBudget,
      remainingDays,
      dailyAllowance,
      spendPercent: monthlyBudget ? clampPercent((monthlyExpense / monthlyBudget) * 100) : 0,
      daySpendPercent: dailyAllowance ? clampPercent((dailyExpense / dailyAllowance) * 100) : 0,
      recentTransactions: recentDashboardTransactions(db, userId),
    }
  },
})

import { describe, expect, test } from 'bun:test'
import { formatMoney, parseMoney } from './money'
import { activeFinancePeriod, categorySpend, dashboardSummary, totals, walletBalance } from './calculations'
import { localDateValue } from './dates'
import { fixtureCategories, fixtureTransactions, fixtureWallets } from '../data/fixtures'
import { parseAdvisorPrompt, parseIndonesianMoney } from '../services/local-advisor-service'

describe('money helpers', () => {
  test('formats and parses whole Indonesian Rupiah', () => {
    expect(formatMoney(25000).replace(/\s/g, '')).toBe('Rp25.000')
    expect(parseMoney('Rp25.000')).toBe(25000)
  })
})

describe('finance calculations', () => {
  test('derives totals, wallet balance, and category spend from the ledger', () => {
    expect(totals(fixtureTransactions)).toEqual({ income: 8500000, expense: 671000 })
    expect(walletBalance(fixtureWallets[0], fixtureTransactions)).toBe(13097000)
    expect(categorySpend(fixtureTransactions, fixtureCategories[0].id)).toBe(73000)
  })

  test('uses the latest ledger month when the current month has no transactions', () => {
    expect(activeFinancePeriod(fixtureTransactions, '2026-08-28')).toBe('2026-07')
    expect(activeFinancePeriod([], '2026-08-28')).toBe('2026-08')
  })

  test('derives the daily and monthly dashboard values from July fixtures', () => {
    expect(dashboardSummary(fixtureTransactions, fixtureCategories, '2026-08-28')).toMatchObject({
      period: '2026-07',
      date: '2026-07-08',
      day: 8,
      dailyIncome: 0,
      dailyExpense: 73000,
      monthlyExpense: 671000,
      monthlyBudget: 4250000,
      remainingBudget: 3579000,
      remainingDays: 24,
      dailyAllowance: 149125,
      spendPercent: 16,
      daySpendPercent: 49,
    })
  })

  test('handles empty and over-budget summaries without invalid progress', () => {
    const noBudget = dashboardSummary([], [], '2026-08-28')
    expect(noBudget).toMatchObject({ monthlyBudget: 0, dailyAllowance: 0, spendPercent: 0, daySpendPercent: 0 })

    const overBudget = dashboardSummary([{ id: 'one', amount: 200, kind: 'expense', date: '2026-08-02' }], [{ id: 'food', kind: 'expense', budget: 100 }], '2026-08-28')
    expect(overBudget).toMatchObject({ remainingBudget: -100, dailyAllowance: 0, spendPercent: 100, daySpendPercent: 0 })
  })
})

describe('local dates', () => {
  test('formats a local calendar date without UTC conversion', () => {
    expect(localDateValue(new Date(2026, 6, 8, 0, 5))).toBe('2026-07-08')
  })
})

describe('local Advisor parser', () => {
  test.each([
    ['20rb', 20000],
    ['20k', 20000],
    ['Rp20.000', 20000],
    ['1,5 juta', 1500000],
  ])('normalizes %s', (value, expected) => {
    expect(parseIndonesianMoney(value)).toBe(expected)
  })

  test('creates two BCA drafts for the design-reference prompt', () => {
    const drafts = parseAdvisorPrompt('Beli mie ayam 20rb dan es teh 5rb pakai bca')
    expect(drafts).toHaveLength(2)
    expect(drafts.map((draft) => draft.amount)).toEqual([20000, 5000])
    expect(drafts.every((draft) => draft.walletId === 'bca')).toBe(true)
    expect(drafts.reduce((total, draft) => total + draft.amount, 0)).toBe(25000)
  })
})

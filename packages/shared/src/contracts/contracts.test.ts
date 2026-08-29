import { describe, expect, test } from 'bun:test'
import { isCalendarDate } from '../domain/dates'
import {
  createCategorySchema,
  createTransactionSchema,
  localV1ImportSchema,
  pageLimitSchema,
  revisionSchema,
  transactionListQuerySchema,
  updateTransactionSchema,
} from './index'

describe('shared finance contracts', () => {
  test('accepts only real calendar dates', () => {
    expect(isCalendarDate('2024-02-29')).toBe(true)
    expect(isCalendarDate('2025-02-29')).toBe(false)
    expect(isCalendarDate('2026-04-31')).toBe(false)
    expect(isCalendarDate('2026-08-29')).toBe(true)
  })

  test('validates transaction wire values as safe whole Rupiah', () => {
    expect(createTransactionSchema.safeParse({
      title: 'Makan siang', amount: 25_000, kind: 'expense', walletId: 'bca', categoryId: 'food', date: '2026-08-29',
    }).success).toBe(true)

    expect(createTransactionSchema.safeParse({
      title: 'Makan siang', amount: 25.5, kind: 'expense', walletId: 'bca', categoryId: 'food', date: '2026-02-30',
    }).success).toBe(false)
  })

  test('rejects budgets for income categories', () => {
    expect(createCategorySchema.safeParse({
      name: 'Gaji', emoji: '💼', color: '#DFF5E5', kind: 'income', monthlyBudget: 1,
    }).success).toBe(false)
  })

  test('limits public transactions to manual source and command bodies to known fields', () => {
    const transaction = {
      title: 'Makan siang', amount: 25_000, kind: 'expense' as const, walletId: 'bca', categoryId: 'food', date: '2026-08-29',
    }
    expect(createTransactionSchema.parse(transaction).source).toBe('manual')
    expect(createTransactionSchema.safeParse({ ...transaction, source: 'receipt' }).success).toBe(false)
    expect(updateTransactionSchema.safeParse({ revision: '1', source: 'advisor' }).success).toBe(false)
    expect(createTransactionSchema.safeParse({ ...transaction, unexpected: true }).success).toBe(false)
  })

  test('uses positive safe-integer revisions', () => {
    expect(revisionSchema.safeParse('1').success).toBe(true)
    expect(revisionSchema.safeParse('9007199254740991').success).toBe(true)
    expect(revisionSchema.safeParse('0').success).toBe(false)
    expect(revisionSchema.safeParse('01').success).toBe(false)
    expect(revisionSchema.safeParse('9007199254740992').success).toBe(false)
  })

  test('bounds list pagination and coherent date ranges', () => {
    expect(pageLimitSchema.parse('100')).toBe(100)
    expect(pageLimitSchema.safeParse(101).success).toBe(false)
    expect(transactionListQuerySchema.safeParse({ from: '2026-08-30', to: '2026-08-29' }).success).toBe(false)
  })

  test('validates legacy imports and their references before upload', () => {
    const result = localV1ImportSchema.safeParse({
      version: 1,
      wallets: [{ id: 'cash', name: 'Tunai', emoji: '💵', color: '#FFF0D7', openingBalance: 0, type: 'Cash' }],
      categories: [{ id: 'food', name: 'Makan', emoji: '🍜', color: '#FFE7C2', kind: 'expense', budget: 100_000 }],
      transactions: [{ id: 't1', title: 'Nasi', amount: 15_000, kind: 'expense', walletId: 'cash', categoryId: 'food', date: '2026-08-29', note: '', source: 'manual' }],
      goals: [],
      assets: [],
    })
    expect(result.success).toBe(true)

    expect(localV1ImportSchema.safeParse({
      version: 1,
      wallets: [], categories: [], goals: [], assets: [],
      transactions: [{ id: 't1', title: 'Nasi', amount: 15_000, kind: 'expense', walletId: 'missing', categoryId: null, date: '2026-08-29', note: '', source: 'manual' }],
    }).success).toBe(false)

    const duplicateWallets = localV1ImportSchema.safeParse({
      version: 1,
      wallets: [
        { id: 'cash', name: 'Tunai', emoji: '💵', color: '#FFF0D7', openingBalance: 0, type: 'Cash' },
        { id: 'cash', name: 'Kas', emoji: '💵', color: '#FFF0D7', openingBalance: 0, type: 'Cash' },
      ],
      categories: [], transactions: [], goals: [], assets: [],
    })
    expect(duplicateWallets.success).toBe(false)
    if (!duplicateWallets.success) {
      expect(duplicateWallets.error.issues).toContainEqual(expect.objectContaining({ path: ['wallets', 1, 'id'] }))
    }
  })
})

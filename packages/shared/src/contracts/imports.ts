import { z } from 'zod'
import {
  assetKindSchema,
  calendarDateSchema,
  colorSchema,
  emojiSchema,
  idSchema,
  nameSchema,
  positiveRupiahSchema,
  rupiahSchema,
  shortNameSchema,
  transactionKindSchema,
  transactionSourceSchema,
} from './finance'

const legacyWalletSchema = z.object({
  id: idSchema,
  name: shortNameSchema,
  emoji: emojiSchema,
  color: colorSchema,
  openingBalance: rupiahSchema,
  type: z.string().trim().min(1).max(60),
}).strict()

const legacyCategorySchema = z.object({
  id: idSchema,
  name: shortNameSchema,
  emoji: emojiSchema,
  color: colorSchema,
  kind: transactionKindSchema,
  budget: rupiahSchema.optional(),
}).strict()

const legacyTransactionSchema = z.object({
  id: idSchema,
  title: nameSchema,
  amount: positiveRupiahSchema,
  kind: transactionKindSchema,
  walletId: idSchema,
  categoryId: idSchema.nullable(),
  date: calendarDateSchema,
  note: z.string().max(2_000),
  source: transactionSourceSchema,
}).strict()

const legacyGoalSchema = z.object({
  id: idSchema,
  name: nameSchema,
  emoji: emojiSchema,
  target: positiveRupiahSchema,
  saved: rupiahSchema,
  deadline: calendarDateSchema,
  color: colorSchema,
}).strict().refine((goal) => goal.saved <= goal.target, {
  path: ['saved'],
  message: 'Nilai tersimpan tidak boleh melebihi target',
})

const legacyAssetSchema = z.object({
  id: idSchema,
  name: nameSchema,
  emoji: emojiSchema,
  value: rupiahSchema,
  kind: assetKindSchema,
}).strict()

export const localV1ImportSchema = z.object({
  version: z.literal(1),
  wallets: z.array(legacyWalletSchema).max(1_000),
  categories: z.array(legacyCategorySchema).max(1_000),
  transactions: z.array(legacyTransactionSchema).max(10_000),
  goals: z.array(legacyGoalSchema).max(1_000),
  assets: z.array(legacyAssetSchema).max(1_000),
}).strict().superRefine((data, context) => {
  const collections = [
    ['wallets', data.wallets],
    ['categories', data.categories],
    ['transactions', data.transactions],
    ['goals', data.goals],
    ['assets', data.assets],
  ] as const

  for (const [name, collection] of collections) {
    const ids = new Set<string>()
    for (const [index, record] of collection.entries()) {
      if (ids.has(record.id)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: [name, index, 'id'], message: 'ID duplikat dalam koleksi impor' })
      }
      ids.add(record.id)
    }
  }

  const walletIds = new Set(data.wallets.map((wallet) => wallet.id))
  const categories = new Map(data.categories.map((category) => [category.id, category]))

  for (const [index, transaction] of data.transactions.entries()) {
    if (!walletIds.has(transaction.walletId)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['transactions', index, 'walletId'], message: 'Dompet transaksi tidak ditemukan dalam data impor' })
    }

    if (transaction.categoryId) {
      const category = categories.get(transaction.categoryId)
      if (!category) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['transactions', index, 'categoryId'], message: 'Kategori transaksi tidak ditemukan dalam data impor' })
      } else if (category.kind !== transaction.kind) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['transactions', index, 'categoryId'], message: 'Jenis kategori harus sama dengan jenis transaksi' })
      }
    }
  }
})

export const localV1ImportResponseSchema = z.object({
  importId: idSchema,
  duplicate: z.boolean(),
  imported: z.object({
    wallets: z.number().int().nonnegative(),
    categories: z.number().int().nonnegative(),
    transactions: z.number().int().nonnegative(),
    goals: z.number().int().nonnegative(),
    assets: z.number().int().nonnegative(),
  }),
})

export type LocalV1Import = z.infer<typeof localV1ImportSchema>
export type LocalV1ImportResponse = z.infer<typeof localV1ImportResponseSchema>

import { z } from 'zod'

export const moneySchema = z.number().int().nonnegative()
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const walletSchema = z.object({
  id: z.string(), name: z.string().min(1), emoji: z.string(), color: z.string(), openingBalance: z.number().int(), type: z.string(),
})
export const categorySchema = z.object({
  id: z.string(), name: z.string(), emoji: z.string(), color: z.string(), kind: z.enum(['expense', 'income']), budget: moneySchema.optional(),
})
export const transactionSchema = z.object({
  id: z.string(), title: z.string().min(1), amount: moneySchema.positive(), kind: z.enum(['expense', 'income']), walletId: z.string(), categoryId: z.string().nullable(), date: dateSchema, note: z.string().default(''), source: z.enum(['manual', 'receipt', 'advisor']).default('manual'),
})
export const goalSchema = z.object({ id: z.string(), name: z.string(), emoji: z.string(), target: moneySchema.positive(), saved: moneySchema, deadline: dateSchema, color: z.string() })
export const assetSchema = z.object({ id: z.string(), name: z.string(), emoji: z.string(), value: moneySchema, kind: z.enum(['liquid', 'fixed', 'liability']) })
export const draftSchema = transactionSchema.extend({ id: z.string(), status: z.enum(['pending', 'confirmed', 'discarded']).default('pending'), messageId: z.string().optional() })
export const persistedFinanceSchema = z.object({ version: z.literal(1), wallets: z.array(walletSchema), categories: z.array(categorySchema), transactions: z.array(transactionSchema), goals: z.array(goalSchema), assets: z.array(assetSchema) })

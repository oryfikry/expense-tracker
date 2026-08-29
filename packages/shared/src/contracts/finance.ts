import { z } from 'zod'
import { isCalendarDate } from '../domain/dates'
import { cursorPageQuerySchema } from './pagination'

export const idSchema = z.string().trim().min(1).max(128)
export const calendarDateSchema = z.string()
  .refine(isCalendarDate, 'Tanggal harus berupa tanggal kalender valid dengan format YYYY-MM-DD')
export const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Periode harus memakai format YYYY-MM')
export const rupiahSchema = z.number().int().safe().nonnegative()
export const positiveRupiahSchema = rupiahSchema.positive()
export const nullableRupiahSchema = rupiahSchema.nullable()
export const signedRupiahSchema = z.number().int().safe()
export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Warna harus memakai format hex #RRGGBB')
export const emojiSchema = z.string().trim().min(1).max(32)
export const nameSchema = z.string().trim().min(1).max(160)
export const shortNameSchema = z.string().trim().min(1).max(120)
export const revisionSchema = z.string()
  .regex(/^[1-9]\d{0,15}$/, 'Revision must be a positive integer.')
  .refine((value) => Number.isSafeInteger(Number(value)), 'Revision must be a safe integer.')

export const transactionKindSchema = z.enum(['income', 'expense'])
export const transactionSourceSchema = z.enum(['manual', 'receipt', 'advisor'])
const publicTransactionSourceSchema = z.literal('manual')
export const assetKindSchema = z.enum(['liquid', 'fixed', 'liability'])

export const walletSchema = z.object({
  id: idSchema,
  name: shortNameSchema,
  emoji: emojiSchema,
  color: colorSchema,
  type: z.string().trim().min(1).max(60),
  openingBalance: rupiahSchema,
  currentBalance: signedRupiahSchema,
  revision: revisionSchema,
}).strict()

export const createWalletSchema = walletSchema.pick({ name: true, emoji: true, color: true, type: true, openingBalance: true }).strict()
export const updateWalletSchema = createWalletSchema.partial().extend({ revision: revisionSchema }).strict()

const categoryFieldsSchema = z.object({
  name: shortNameSchema,
  emoji: emojiSchema,
  color: colorSchema,
  kind: transactionKindSchema,
  monthlyBudget: nullableRupiahSchema,
}).strict()

const validateCategoryBudget = <T extends { kind?: 'income' | 'expense'; monthlyBudget?: number | null }>(category: T, context: z.RefinementCtx) => {
  if (category.kind === 'income' && category.monthlyBudget !== undefined && category.monthlyBudget !== null) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['monthlyBudget'], message: 'Kategori pemasukan tidak dapat memiliki anggaran bulanan' })
  }
}

export const categorySchema = categoryFieldsSchema.extend({
  id: idSchema,
  revision: revisionSchema,
}).strict()

export const createCategorySchema = categoryFieldsSchema.superRefine(validateCategoryBudget)
export const updateCategorySchema = categoryFieldsSchema.partial().extend({ revision: revisionSchema }).strict().superRefine(validateCategoryBudget)
export const updateCategoryBudgetSchema = z.object({
  monthlyBudget: rupiahSchema,
  revision: revisionSchema,
}).strict()

export const transactionSchema = z.object({
  id: idSchema,
  title: nameSchema,
  amount: positiveRupiahSchema,
  kind: transactionKindSchema,
  walletId: idSchema,
  categoryId: idSchema.nullable(),
  walletName: shortNameSchema.optional(),
  categoryName: shortNameSchema.optional(),
  date: calendarDateSchema,
  note: z.string().max(2_000),
  source: transactionSourceSchema,
  revision: revisionSchema,
}).strict()

export const createTransactionSchema = transactionSchema.pick({
  title: true,
  amount: true,
  kind: true,
  walletId: true,
  categoryId: true,
  date: true,
  note: true,
}).extend({
  note: z.string().max(2_000).default(''),
  source: publicTransactionSourceSchema.default('manual'),
}).strict()

export const updateTransactionSchema = createTransactionSchema.partial().extend({
  revision: revisionSchema,
}).strict()

export const transactionListQuerySchema = cursorPageQuerySchema.extend({
  walletId: idSchema.optional(),
  categoryId: idSchema.optional(),
  kind: transactionKindSchema.optional(),
  source: transactionSourceSchema.optional(),
  from: calendarDateSchema.optional(),
  to: calendarDateSchema.optional(),
  query: z.string().trim().min(1).max(160).optional(),
}).superRefine((value, context) => {
  if (value.from && value.to && value.from > value.to) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: 'Tanggal akhir harus sama dengan atau setelah tanggal awal' })
  }
})

const goalFieldsSchema = z.object({
  name: nameSchema,
  emoji: emojiSchema,
  targetAmount: positiveRupiahSchema,
  savedAmount: rupiahSchema,
  deadline: calendarDateSchema,
  color: colorSchema,
}).strict()

const validateGoalAmounts = <T extends { targetAmount?: number; savedAmount?: number }>(goal: T, context: z.RefinementCtx) => {
  if (goal.targetAmount !== undefined && goal.savedAmount !== undefined && goal.savedAmount > goal.targetAmount) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['savedAmount'], message: 'Nilai tersimpan tidak boleh melebihi target' })
  }
}

export const goalSchema = goalFieldsSchema.extend({
  id: idSchema,
  revision: revisionSchema,
}).strict().superRefine(validateGoalAmounts)

export const createGoalSchema = goalFieldsSchema.superRefine(validateGoalAmounts)
export const updateGoalSchema = goalFieldsSchema.partial().extend({ revision: revisionSchema }).strict().superRefine(validateGoalAmounts)
export const contributeGoalSchema = z.object({
  amount: positiveRupiahSchema,
  revision: revisionSchema,
}).strict()

export const assetSchema = z.object({
  id: idSchema,
  name: nameSchema,
  emoji: emojiSchema,
  value: rupiahSchema,
  kind: assetKindSchema,
  revision: revisionSchema,
}).strict()
export const createAssetSchema = assetSchema.pick({ name: true, emoji: true, value: true, kind: true }).strict()
export const updateAssetSchema = createAssetSchema.partial().extend({ revision: revisionSchema }).strict()

export const dashboardSummarySchema = z.object({
  period: periodSchema,
  date: calendarDateSchema,
  day: z.number().int().min(1).max(31),
  daysInPeriod: z.number().int().min(28).max(31),
  dailyIncome: rupiahSchema,
  dailyExpense: rupiahSchema,
  monthlyIncome: rupiahSchema,
  monthlyExpense: rupiahSchema,
  monthlyBudget: rupiahSchema,
  remainingBudget: z.number().int().safe(),
  remainingDays: z.number().int().min(0).max(31),
  dailyAllowance: rupiahSchema,
  spendPercent: z.number().int().min(0).max(100),
  daySpendPercent: z.number().int().min(0).max(100),
  recentTransactions: z.array(transactionSchema).max(20),
}).strict()

export const budgetPeriodCategorySchema = categorySchema.extend({
  kind: z.literal('expense'),
  spend: rupiahSchema,
  spendPercent: z.number().int().min(0).max(100),
}).strict()

export const budgetPeriodSummarySchema = z.object({
  period: periodSchema,
  categories: z.array(budgetPeriodCategorySchema),
  monthlyBudget: rupiahSchema,
  spend: rupiahSchema,
  spendPercent: z.number().int().min(0).max(100),
}).strict()

export type Wallet = z.infer<typeof walletSchema>
export type CreateWalletInput = z.infer<typeof createWalletSchema>
export type UpdateWalletInput = z.infer<typeof updateWalletSchema>
export type Category = z.infer<typeof categorySchema>
export type CreateCategoryInput = z.infer<typeof createCategorySchema>
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>
export type Transaction = z.infer<typeof transactionSchema>
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>
export type TransactionListQuery = z.infer<typeof transactionListQuerySchema>
export type Goal = z.infer<typeof goalSchema>
export type CreateGoalInput = z.infer<typeof createGoalSchema>
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>
export type Asset = z.infer<typeof assetSchema>
export type CreateAssetInput = z.infer<typeof createAssetSchema>
export type UpdateAssetInput = z.infer<typeof updateAssetSchema>
export type DashboardSummary = z.infer<typeof dashboardSummarySchema>
export type BudgetPeriodCategory = z.infer<typeof budgetPeriodCategorySchema>
export type BudgetPeriodSummary = z.infer<typeof budgetPeriodSummarySchema>

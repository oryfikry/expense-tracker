import type { CreateCategoryInput, UpdateCategoryInput } from '@budgdt/shared/contracts'
import type { SqliteDatabase } from '../../db/client'
import { conflict, requireResource } from '../finance/finance.http'
import { matchesRevision } from '../finance/finance.revision'
import { archiveCategory, getCategory, hasActiveCategoryTransactions, insertCategory, listCategories, updateCategory } from './categories.repository'

const expectedRevisionFor = (revision: string) => {
  const value = Number(revision)
  if (!Number.isSafeInteger(value) || value < 1) throw conflict('This category has an invalid revision.')
  return value
}

export const createCategoryService = (db: SqliteDatabase) => ({
  list(userId: string, kind?: 'income' | 'expense') {
    return listCategories(db, userId, kind)
  },

  get(userId: string, categoryId: string) {
    return requireResource(getCategory(db, userId, categoryId))
  },

  create(userId: string, input: CreateCategoryInput) {
    return insertCategory(db, { userId, id: crypto.randomUUID(), ...input, now: new Date().toISOString() })
  },

  update(userId: string, categoryId: string, input: UpdateCategoryInput) {
    const current = this.get(userId, categoryId)
    if (!matchesRevision(input.revision, current.revision)) {
      throw conflict('This category was changed elsewhere. Refresh and try again.')
    }
    if (input.kind && input.kind !== current.kind && hasActiveCategoryTransactions(db, userId, categoryId)) {
      throw conflict('A category with active transactions cannot change type.')
    }
    const candidate = {
      kind: input.kind ?? current.kind,
      monthlyBudget: input.monthlyBudget === undefined ? current.monthlyBudget : input.monthlyBudget,
    }
    if (candidate.kind === 'income' && candidate.monthlyBudget !== null) {
      throw conflict('Income categories cannot have a monthly budget.')
    }
    const { revision: _, ...patch } = input
    return requireResource(updateCategory(db, {
      userId,
      id: categoryId,
      expectedRevision: expectedRevisionFor(input.revision),
      ...patch,
      now: new Date().toISOString(),
    }))
  },

  updateBudget(userId: string, categoryId: string, input: { monthlyBudget: number; revision: string }) {
    const current = this.get(userId, categoryId)
    if (current.kind !== 'expense') throw conflict('Only expense categories can have a monthly budget.')
    if (!matchesRevision(input.revision, current.revision)) {
      throw conflict('This category was changed elsewhere. Refresh and try again.')
    }
    return requireResource(updateCategory(db, {
      userId,
      id: categoryId,
      expectedRevision: expectedRevisionFor(input.revision),
      monthlyBudget: input.monthlyBudget,
      now: new Date().toISOString(),
    }))
  },

  archive(userId: string, categoryId: string, revision: string) {
    const current = this.get(userId, categoryId)
    if (!matchesRevision(revision, current.revision)) {
      throw conflict('This category was changed elsewhere. Refresh and try again.')
    }
    if (!archiveCategory(db, userId, categoryId, expectedRevisionFor(revision), new Date().toISOString())) {
      throw conflict('This category could not be archived.')
    }
  },
})

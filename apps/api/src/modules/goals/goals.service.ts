import type { CreateGoalInput, UpdateGoalInput } from '@budgdt/shared/contracts'
import type { SqliteDatabase } from '../../db/client'
import { conflict, requireResource } from '../finance/finance.http'
import { matchesRevision } from '../finance/finance.revision'
import { archiveGoal, contributeToGoal, getGoal, insertGoal, listGoals, updateGoal } from './goals.repository'

const expectedRevisionFor = (revision: string) => {
  const value = Number(revision)
  if (!Number.isSafeInteger(value) || value < 1) throw conflict('This goal has an invalid revision.')
  return value
}

export const createGoalService = (db: SqliteDatabase) => ({
  list(userId: string) {
    return listGoals(db, userId)
  },

  get(userId: string, goalId: string) {
    return requireResource(getGoal(db, userId, goalId))
  },

  create(userId: string, input: CreateGoalInput) {
    return insertGoal(db, { userId, id: crypto.randomUUID(), ...input, now: new Date().toISOString() })
  },

  update(userId: string, goalId: string, input: UpdateGoalInput) {
    const current = this.get(userId, goalId)
    if (!matchesRevision(input.revision, current.revision)) {
      throw conflict('This goal was changed elsewhere. Refresh and try again.')
    }
    const candidateTarget = input.targetAmount ?? current.targetAmount
    const candidateSaved = input.savedAmount ?? current.savedAmount
    if (candidateSaved > candidateTarget) throw conflict('Saved amount cannot exceed the target amount.')
    const { revision: _, ...patch } = input
    return requireResource(updateGoal(db, {
      userId,
      id: goalId,
      expectedRevision: expectedRevisionFor(input.revision),
      ...patch,
      now: new Date().toISOString(),
    }))
  },

  contribute(userId: string, goalId: string, input: { amount: number; revision: string }) {
    const current = this.get(userId, goalId)
    if (!matchesRevision(input.revision, current.revision)) {
      throw conflict('This goal was changed elsewhere. Refresh and try again.')
    }
    if (input.amount > current.targetAmount - current.savedAmount) {
      throw conflict('A contribution cannot exceed the remaining goal amount.')
    }
    return requireResource(contributeToGoal(db, {
      userId,
      id: goalId,
      expectedRevision: expectedRevisionFor(input.revision),
      amount: input.amount,
      now: new Date().toISOString(),
    }))
  },

  archive(userId: string, goalId: string, revision: string) {
    const current = this.get(userId, goalId)
    if (!matchesRevision(revision, current.revision)) {
      throw conflict('This goal was changed elsewhere. Refresh and try again.')
    }
    if (!archiveGoal(db, userId, goalId, expectedRevisionFor(revision), new Date().toISOString())) {
      throw conflict('This goal could not be archived.')
    }
  },
})

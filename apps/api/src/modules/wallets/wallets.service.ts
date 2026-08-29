import type { CreateWalletInput, UpdateWalletInput } from '@budgdt/shared/contracts'
import type { SqliteDatabase } from '../../db/client'
import { conflict, requireResource } from '../finance/finance.http'
import { matchesRevision } from '../finance/finance.revision'
import { archiveWallet, getWallet, insertWallet, listWallets, updateWallet } from './wallets.repository'

const expectedRevisionFor = (revision: string) => {
  const value = Number(revision)
  if (!Number.isSafeInteger(value) || value < 1) throw conflict('This wallet has an invalid revision.')
  return value
}

export const createWalletService = (db: SqliteDatabase) => ({
  list(userId: string) {
    return listWallets(db, userId)
  },

  get(userId: string, walletId: string) {
    return requireResource(getWallet(db, userId, walletId))
  },

  create(userId: string, input: CreateWalletInput) {
    return insertWallet(db, { userId, id: crypto.randomUUID(), ...input, now: new Date().toISOString() })
  },

  update(userId: string, walletId: string, input: UpdateWalletInput) {
    const current = this.get(userId, walletId)
    if (!matchesRevision(input.revision, current.revision)) {
      throw conflict('This wallet was changed elsewhere. Refresh and try again.')
    }
    const { revision: _, ...patch } = input
    return requireResource(updateWallet(db, {
      userId,
      id: walletId,
      expectedRevision: expectedRevisionFor(input.revision),
      ...patch,
      now: new Date().toISOString(),
    }))
  },

  archive(userId: string, walletId: string, revision: string) {
    const current = this.get(userId, walletId)
    if (!matchesRevision(revision, current.revision)) {
      throw conflict('This wallet was changed elsewhere. Refresh and try again.')
    }
    if (!archiveWallet(db, userId, walletId, expectedRevisionFor(revision), new Date().toISOString())) {
      throw conflict('This wallet could not be archived.')
    }
  },
})

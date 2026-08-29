import type { CreateAssetInput, UpdateAssetInput } from '@budgdt/shared/contracts'
import type { SqliteDatabase } from '../../db/client'
import { conflict, requireResource } from '../finance/finance.http'
import { matchesRevision } from '../finance/finance.revision'
import { archiveAsset, getAsset, insertAsset, listAssets, updateAsset } from './assets.repository'

const expectedRevisionFor = (revision: string) => {
  const value = Number(revision)
  if (!Number.isSafeInteger(value) || value < 1) throw conflict('This asset has an invalid revision.')
  return value
}

export const createAssetService = (db: SqliteDatabase) => ({
  list(userId: string) {
    return listAssets(db, userId)
  },

  get(userId: string, assetId: string) {
    return requireResource(getAsset(db, userId, assetId))
  },

  create(userId: string, input: CreateAssetInput) {
    return insertAsset(db, { userId, id: crypto.randomUUID(), ...input, now: new Date().toISOString() })
  },

  update(userId: string, assetId: string, input: UpdateAssetInput) {
    const current = this.get(userId, assetId)
    if (!matchesRevision(input.revision, current.revision)) throw conflict('This asset was changed elsewhere. Refresh and try again.')
    const { revision: _, ...patch } = input
    return requireResource(updateAsset(db, {
      userId,
      id: assetId,
      expectedRevision: expectedRevisionFor(input.revision),
      ...patch,
      now: new Date().toISOString(),
    }))
  },

  archive(userId: string, assetId: string, revision: string) {
    const current = this.get(userId, assetId)
    if (!matchesRevision(revision, current.revision)) throw conflict('This asset was changed elsewhere. Refresh and try again.')
    if (!archiveAsset(db, userId, assetId, expectedRevisionFor(revision), new Date().toISOString())) {
      throw conflict('This asset could not be archived.')
    }
  },
})

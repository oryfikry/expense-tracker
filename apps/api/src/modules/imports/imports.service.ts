import { createHash } from 'node:crypto'
import type { LocalV1Import, LocalV1ImportResponse } from '@budgdt/shared/contracts'
import type { SqliteDatabase } from '../../db/client'
import { conflict } from '../finance/finance.http'
import {
  getDataImportByFingerprint,
  hasFinanceRows,
  hasLocalV1Import,
  insertDataImport,
  insertLocalV1Records,
} from './imports.repository'

const byLegacyId = <T extends { id: string }>(left: T, right: T) => left.id.localeCompare(right.id)

export const canonicalLocalV1 = (data: LocalV1Import): LocalV1Import => ({
  version: data.version,
  wallets: [...data.wallets].sort(byLegacyId),
  categories: [...data.categories].sort(byLegacyId),
  transactions: [...data.transactions].sort(byLegacyId),
  goals: [...data.goals].sort(byLegacyId),
  assets: [...data.assets].sort(byLegacyId),
})

export const localV1Fingerprint = (data: LocalV1Import) => createHash('sha256')
  .update(JSON.stringify(canonicalLocalV1(data)))
  .digest('hex')

const importedCounts = (data: LocalV1Import) => ({
  wallets: data.wallets.length,
  categories: data.categories.length,
  transactions: data.transactions.length,
  goals: data.goals.length,
  assets: data.assets.length,
})

const zeroCounts = () => ({ wallets: 0, categories: 0, transactions: 0, goals: 0, assets: 0 })

export const createImportService = (db: SqliteDatabase) => ({
  importLocalV1(userId: string, input: LocalV1Import): LocalV1ImportResponse {
    const data = canonicalLocalV1(input)
    const fingerprint = localV1Fingerprint(data)

    db.exec('BEGIN IMMEDIATE')
    try {
      const existing = getDataImportByFingerprint(db, userId, fingerprint)
      if (existing) {
        db.exec('COMMIT')
        return { importId: existing.id, duplicate: true, imported: zeroCounts() }
      }

      if (hasFinanceRows(db, userId) || hasLocalV1Import(db, userId)) {
        throw conflict('A local-v1 import is only allowed for an empty account.')
      }

      const now = new Date().toISOString()
      const importId = crypto.randomUUID()
      insertLocalV1Records(db, { userId, data, now })
      insertDataImport(db, { id: importId, userId, fingerprint, now })
      db.exec('COMMIT')
      return { importId, duplicate: false, imported: importedCounts(data) }
    } catch (error) {
      try { db.exec('ROLLBACK') } catch {}
      throw error
    }
  },
})

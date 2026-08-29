import { createHash } from 'node:crypto'
import type { CreateTransactionInput, Transaction, TransactionListQuery, UpdateTransactionInput } from '@budgdt/shared/contracts'
import type { SqliteDatabase } from '../../db/client'
import { getCategory } from '../categories/categories.repository'
import { conflict, requireResource } from '../finance/finance.http'
import { matchesRevision } from '../finance/finance.revision'
import { getWallet } from '../wallets/wallets.repository'
import {
  archiveTransaction,
  decodeCursor,
  getIdempotencyRecord,
  getTransaction,
  insertIdempotencyRecord,
  insertTransaction,
  listTransactions,
  updateTransaction,
} from './transactions.repository'

const expectedRevisionFor = (revision: string) => {
  const value = Number(revision)
  if (!Number.isSafeInteger(value) || value < 1) throw conflict('This transaction has an invalid revision.')
  return value
}

type TrustedCreateTransactionInput = Omit<CreateTransactionInput, 'source'> & { source?: Transaction['source'] }

const requestHash = (input: TrustedCreateTransactionInput) => createHash('sha256').update(JSON.stringify({
  title: input.title,
  amount: input.amount,
  kind: input.kind,
  walletId: input.walletId,
  categoryId: input.categoryId,
  date: input.date,
  note: input.note,
  source: input.source,
})).digest('hex')

const validateReferences = (db: SqliteDatabase, userId: string, input: Pick<CreateTransactionInput, 'walletId' | 'categoryId' | 'kind'>) => {
  requireResource(getWallet(db, userId, input.walletId))
  if (!input.categoryId) return

  const category = requireResource(getCategory(db, userId, input.categoryId))
  if (category.kind !== input.kind) throw conflict('Transaction category kind must match transaction kind.')
}

export const createTransactionService = (db: SqliteDatabase) => ({
  list(userId: string, query: TransactionListQuery) {
    const cursor = query.cursor ? decodeCursor(query.cursor) : undefined
    if (query.cursor && !cursor) throw conflict('The transaction cursor is invalid.')
    return listTransactions(db, { userId, ...query, cursor: cursor ?? undefined })
  },

  get(userId: string, transactionId: string) {
    return requireResource(getTransaction(db, userId, transactionId))
  },

  create(userId: string, input: TrustedCreateTransactionInput, idempotencyKey: string) {
    const normalizedInput = { ...input, note: input.note ?? '', source: input.source ?? 'manual' }
    const normalizedKey = idempotencyKey.trim()
    if (!normalizedKey || normalizedKey.length > 256) throw conflict('A valid Idempotency-Key is required.')
    const fingerprint = requestHash(normalizedInput)
    const existing = getIdempotencyRecord(db, userId, normalizedKey)
    if (existing) {
      if (existing.request_hash !== fingerprint) throw conflict('This Idempotency-Key was already used for a different request.')
      return { transaction: requireResource(getTransaction(db, userId, existing.transaction_id)), duplicate: true }
    }

    validateReferences(db, userId, normalizedInput)
    const now = new Date().toISOString()
    db.exec('BEGIN IMMEDIATE')
    try {
      const raced = getIdempotencyRecord(db, userId, normalizedKey)
      if (raced) {
        if (raced.request_hash !== fingerprint) throw conflict('This Idempotency-Key was already used for a different request.')
        const transaction = requireResource(getTransaction(db, userId, raced.transaction_id))
        db.exec('COMMIT')
        return { transaction, duplicate: true }
      }

      const transaction = insertTransaction(db, { userId, id: crypto.randomUUID(), ...normalizedInput, now })
      insertIdempotencyRecord(db, { userId, key: normalizedKey, requestHash: fingerprint, transactionId: transaction.id, now })
      db.exec('COMMIT')
      return { transaction, duplicate: false }
    } catch (error) {
      try { db.exec('ROLLBACK') } catch {}
      throw error
    }
  },

  update(userId: string, transactionId: string, input: UpdateTransactionInput) {
    const current = this.get(userId, transactionId)
    if (!matchesRevision(input.revision, current.revision)) {
      throw conflict('This transaction was changed elsewhere. Refresh and try again.')
    }

    const candidate = {
      walletId: input.walletId ?? current.walletId,
      categoryId: input.categoryId === undefined ? current.categoryId : input.categoryId,
      kind: input.kind ?? current.kind,
    }
    validateReferences(db, userId, candidate)
    const { revision: _, ...patch } = input
    return requireResource(updateTransaction(db, {
      userId,
      id: transactionId,
      expectedRevision: expectedRevisionFor(input.revision),
      ...patch,
      now: new Date().toISOString(),
    }))
  },

  archive(userId: string, transactionId: string, revision: string) {
    const current = this.get(userId, transactionId)
    if (!matchesRevision(revision, current.revision)) {
      throw conflict('This transaction was changed elsewhere. Refresh and try again.')
    }
    if (!archiveTransaction(db, userId, transactionId, expectedRevisionFor(revision), new Date().toISOString())) {
      throw conflict('This transaction could not be archived.')
    }
  },
})

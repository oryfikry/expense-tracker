import type { LocalV1Import } from '@budgdt/shared/contracts'
import type { SqliteDatabase } from '../../db/client'

export const localV1Format = 'local-v1'

type DataImportRow = { id: string }

export const getDataImportByFingerprint = (db: SqliteDatabase, userId: string, fingerprint: string) => db.query(`SELECT id
  FROM data_imports WHERE user_id = ? AND format = ? AND source_fingerprint = ?`).get(
  userId,
  localV1Format,
  fingerprint,
) as DataImportRow | null

export const hasLocalV1Import = (db: SqliteDatabase, userId: string) => Boolean(db.query(`SELECT 1
  FROM data_imports WHERE user_id = ? AND format = ? LIMIT 1`).get(userId, localV1Format))

export const hasFinanceRows = (db: SqliteDatabase, userId: string) => {
  const row = db.query(`SELECT EXISTS(
    SELECT 1 FROM wallets WHERE user_id = ?
    UNION ALL SELECT 1 FROM categories WHERE user_id = ?
    UNION ALL SELECT 1 FROM transactions WHERE user_id = ?
    UNION ALL SELECT 1 FROM goals WHERE user_id = ?
    UNION ALL SELECT 1 FROM assets WHERE user_id = ?
  ) AS has_rows`).get(userId, userId, userId, userId, userId) as { has_rows: number } | null
  return Boolean(row?.has_rows)
}

export const insertDataImport = (db: SqliteDatabase, input: { id: string; userId: string; fingerprint: string; now: string }) => {
  db.query(`INSERT INTO data_imports (id, user_id, format, source_fingerprint, created_at)
    VALUES (?, ?, ?, ?, ?)`).run(input.id, input.userId, localV1Format, input.fingerprint, input.now)
}

export const insertLocalV1Records = (db: SqliteDatabase, input: { userId: string; data: LocalV1Import; now: string }) => {
  const insertWallet = db.query(`INSERT INTO wallets (
    user_id, id, name, emoji, color, type, opening_balance_minor, created_at, updated_at, revision
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`)
  const insertCategory = db.query(`INSERT INTO categories (
    user_id, id, name, emoji, color, kind, monthly_budget_minor, created_at, updated_at, revision
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`)
  const insertTransaction = db.query(`INSERT INTO transactions (
    user_id, id, wallet_id, category_id, title, amount_minor, kind, transaction_date, note, source, created_at, updated_at, revision
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`)
  const insertGoal = db.query(`INSERT INTO goals (
    user_id, id, name, emoji, target_amount_minor, saved_amount_minor, deadline, color, created_at, updated_at, revision
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`)
  const insertAsset = db.query(`INSERT INTO assets (
    user_id, id, name, emoji, value_minor, kind, created_at, updated_at, revision
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`)

  for (const wallet of input.data.wallets) {
    insertWallet.run(input.userId, wallet.id, wallet.name, wallet.emoji, wallet.color, wallet.type, wallet.openingBalance, input.now, input.now)
  }
  for (const category of input.data.categories) {
    insertCategory.run(input.userId, category.id, category.name, category.emoji, category.color, category.kind, category.budget ?? null, input.now, input.now)
  }
  for (const transaction of input.data.transactions) {
    insertTransaction.run(
      input.userId,
      transaction.id,
      transaction.walletId,
      transaction.categoryId,
      transaction.title,
      transaction.amount,
      transaction.kind,
      transaction.date,
      transaction.note,
      transaction.source,
      input.now,
      input.now,
    )
  }
  for (const goal of input.data.goals) {
    insertGoal.run(input.userId, goal.id, goal.name, goal.emoji, goal.target, goal.saved, goal.deadline, goal.color, input.now, input.now)
  }
  for (const asset of input.data.assets) {
    insertAsset.run(input.userId, asset.id, asset.name, asset.emoji, asset.value, asset.kind, input.now, input.now)
  }
}

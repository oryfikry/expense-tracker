CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK(length(display_name) BETWEEN 1 AND 160),
  avatar_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
) STRICT;

CREATE TABLE oauth_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK(provider IN ('google')),
  provider_account_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(provider, provider_account_id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) STRICT;

CREATE TABLE sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) STRICT;

CREATE TABLE wallets (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  emoji TEXT NOT NULL DEFAULT '💳',
  color TEXT NOT NULL DEFAULT '#F3F3EF',
  type TEXT NOT NULL CHECK(length(type) BETWEEN 1 AND 60),
  opening_balance_minor INTEGER NOT NULL CHECK(abs(opening_balance_minor) <= 9007199254740991),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY(user_id, id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) STRICT;

CREATE TABLE categories (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  emoji TEXT NOT NULL DEFAULT '✦',
  color TEXT NOT NULL DEFAULT '#F3F3EF',
  kind TEXT NOT NULL CHECK(kind IN ('income', 'expense')),
  monthly_budget_minor INTEGER CHECK(monthly_budget_minor IS NULL OR (monthly_budget_minor BETWEEN 0 AND 9007199254740991)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY(user_id, id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  CHECK(kind = 'expense' OR monthly_budget_minor IS NULL)
) STRICT;

CREATE TABLE transactions (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  wallet_id TEXT NOT NULL,
  category_id TEXT,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 160),
  amount_minor INTEGER NOT NULL CHECK(amount_minor BETWEEN 1 AND 9007199254740991),
  kind TEXT NOT NULL CHECK(kind IN ('income', 'expense')),
  transaction_date TEXT NOT NULL CHECK(transaction_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  note TEXT NOT NULL DEFAULT '' CHECK(length(note) <= 2000),
  source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual', 'receipt', 'advisor')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY(user_id, id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(user_id, wallet_id) REFERENCES wallets(user_id, id),
  FOREIGN KEY(user_id, category_id) REFERENCES categories(user_id, id)
) STRICT;

CREATE TABLE goals (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 160),
  emoji TEXT NOT NULL DEFAULT '🎯',
  target_amount_minor INTEGER NOT NULL CHECK(target_amount_minor BETWEEN 1 AND 9007199254740991),
  saved_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK(saved_amount_minor BETWEEN 0 AND 9007199254740991),
  deadline TEXT NOT NULL CHECK(deadline GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  color TEXT NOT NULL DEFAULT '#C8FF00',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY(user_id, id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  CHECK(saved_amount_minor <= target_amount_minor)
) STRICT;

CREATE TABLE assets (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 160),
  emoji TEXT NOT NULL DEFAULT '✦',
  value_minor INTEGER NOT NULL CHECK(value_minor BETWEEN 0 AND 9007199254740991),
  kind TEXT NOT NULL CHECK(kind IN ('liquid', 'fixed', 'liability')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY(user_id, id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) STRICT;

CREATE TABLE data_imports (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  format TEXT NOT NULL,
  source_fingerprint TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, format, source_fingerprint),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX sessions_by_token_hash ON sessions(token_hash);
CREATE INDEX sessions_by_user_expiry ON sessions(user_id, expires_at);
CREATE INDEX wallets_by_user_created ON wallets(user_id, created_at);
CREATE INDEX categories_by_user_kind ON categories(user_id, kind);
CREATE INDEX transactions_by_user_date ON transactions(user_id, transaction_date DESC, id);
CREATE INDEX transactions_by_user_wallet_date ON transactions(user_id, wallet_id, transaction_date DESC, id);
CREATE INDEX transactions_by_user_category_date ON transactions(user_id, category_id, transaction_date DESC, id);
CREATE INDEX goals_by_user_created ON goals(user_id, created_at);
CREATE INDEX assets_by_user_created ON assets(user_id, created_at);

CREATE TRIGGER transactions_category_kind_insert
BEFORE INSERT ON transactions
WHEN NEW.category_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM categories
    WHERE user_id = NEW.user_id AND id = NEW.category_id AND kind = NEW.kind AND deleted_at IS NULL
  )
BEGIN
  SELECT RAISE(ABORT, 'transaction category kind must match transaction kind');
END;

CREATE TRIGGER transactions_category_kind_update
BEFORE UPDATE OF user_id, category_id, kind ON transactions
WHEN NEW.category_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM categories
    WHERE user_id = NEW.user_id AND id = NEW.category_id AND kind = NEW.kind AND deleted_at IS NULL
  )
BEGIN
  SELECT RAISE(ABORT, 'transaction category kind must match transaction kind');
END;

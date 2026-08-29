ALTER TABLE wallets ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE categories ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE transactions ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE goals ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE assets ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;

CREATE TABLE transaction_idempotency (
  user_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 256),
  request_hash TEXT NOT NULL,
  transaction_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, idempotency_key),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(user_id, transaction_id) REFERENCES transactions(user_id, id)
) STRICT;

CREATE INDEX transaction_idempotency_by_created ON transaction_idempotency(created_at);

CREATE TABLE finance_idempotency (
  user_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK(operation IN (
    'wallet.create',
    'category.create',
    'goal.create',
    'goal.contribution',
    'asset.create'
  )),
  idempotency_key TEXT NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 256),
  request_hash TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  response_body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, operation, idempotency_key),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) STRICT;

CREATE INDEX finance_idempotency_by_created ON finance_idempotency(created_at);

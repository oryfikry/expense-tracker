CREATE TABLE oauth_login_states (
  state_hash TEXT PRIMARY KEY NOT NULL,
  nonce TEXT NOT NULL,
  code_verifier_ciphertext TEXT NOT NULL,
  return_to TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
) STRICT;

CREATE INDEX oauth_login_states_by_expiry ON oauth_login_states(expires_at);

ALTER TABLE sessions ADD COLUMN csrf_token_hash TEXT;

CREATE INDEX sessions_by_expiry ON sessions(expires_at);

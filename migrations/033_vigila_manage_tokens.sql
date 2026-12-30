ALTER TABLE vigila_subscribers
  ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz;

CREATE TABLE IF NOT EXISTS vigila_manage_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscriber_id uuid NOT NULL REFERENCES vigila_subscribers(id) ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  last_used_at timestamptz,
  invalidated_at timestamptz
);

CREATE INDEX IF NOT EXISTS vigila_manage_tokens_subscriber_created_idx
  ON vigila_manage_tokens (subscriber_id, created_at DESC);

CREATE INDEX IF NOT EXISTS vigila_manage_tokens_expires_idx
  ON vigila_manage_tokens (expires_at);

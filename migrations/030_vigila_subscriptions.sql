-- 030_vigila_subscriptions.sql
-- Slice 3 Vigila: suscripciones por correo con doble confirmación (solo vigila-dev, no ejecutar en producción).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS vigila_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_normalized text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vigila_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscriber_id uuid NOT NULL REFERENCES vigila_subscribers(id) ON DELETE CASCADE,
  cn text NOT NULL CHECK (cn ~ '^\d{4,10}$'),
  nregistro text NOT NULL CHECK (nregistro ~ '^\d+$'),
  med_name text NOT NULL,
  presentation_name text NOT NULL,
  lab_name text,
  is_commercialized boolean NOT NULL CHECK (is_commercialized = true),
  status text NOT NULL CHECK (status IN ('pending_confirmation', 'active', 'unsubscribed')),
  consent_at timestamptz NOT NULL,
  consent_text_version text NOT NULL,
  consent_source text NOT NULL DEFAULT 'vigila_web',
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  baseline_status text CHECK (baseline_status IN ('problem_active', 'no_problem_known')),
  baseline_checked_at timestamptz,
  baseline_synced_at timestamptz,
  baseline_stale boolean,
  baseline_source text,
  last_notified_state text,
  last_notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subscriber_id, cn)
);

CREATE TABLE IF NOT EXISTS vigila_action_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES vigila_subscriptions(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('confirm', 'unsubscribe')),
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz,
  used_at timestamptz,
  invalidated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (purpose = 'confirm' AND expires_at IS NOT NULL)
    OR (purpose = 'unsubscribe')
  )
);

CREATE INDEX IF NOT EXISTS idx_vigila_subscriptions_subscriber_status
  ON vigila_subscriptions (subscriber_id, status);

CREATE INDEX IF NOT EXISTS idx_vigila_subscriptions_cn_status
  ON vigila_subscriptions (cn, status);

CREATE INDEX IF NOT EXISTS idx_vigila_action_tokens_subscription_purpose_created
  ON vigila_action_tokens (subscription_id, purpose, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_vigila_action_tokens_hash_purpose
  ON vigila_action_tokens (token_hash, purpose);

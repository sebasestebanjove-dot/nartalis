-- 031_vigila_scan_alerts.sql
-- Vigila 4A: scan runs, CN global state, supply events, alert notification queue.
-- APPLY ONLY in vigila-dev after explicit backup/snapshot. DO NOT apply in production.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE vigila_subscriptions
  ADD COLUMN IF NOT EXISTS baseline_signature text NULL,
  ADD COLUMN IF NOT EXISTS baseline_problem_payload jsonb NULL,
  ADD COLUMN IF NOT EXISTS last_known_status text NULL,
  ADD COLUMN IF NOT EXISTS last_known_signature text NULL,
  ADD COLUMN IF NOT EXISTS last_known_problem_payload jsonb NULL,
  ADD COLUMN IF NOT EXISTS last_known_checked_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS last_known_run_id uuid NULL,
  ADD COLUMN IF NOT EXISTS last_notified_signature text NULL,
  ADD COLUMN IF NOT EXISTS last_notified_run_id uuid NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vigila_subscriptions_last_known_status_check') THEN
    ALTER TABLE vigila_subscriptions
      ADD CONSTRAINT vigila_subscriptions_last_known_status_check
      CHECK (last_known_status IS NULL OR last_known_status IN ('problem_active', 'no_problem_known'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_vigila_subscriptions_active_cn
  ON vigila_subscriptions (cn)
  WHERE status = 'active';

CREATE TABLE IF NOT EXISTS vigila_scan_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_key text NOT NULL,
  slot_local_date date NOT NULL,
  slot_local_time char(5) NOT NULL CHECK (slot_local_time IN ('08:30', '18:30')),
  trigger_type text NOT NULL CHECK (trigger_type IN ('vercel_cron', 'manual_post', 'manual_get')),
  mode text NOT NULL CHECK (mode IN ('simulate', 'scan_no_send', 'scan_and_drain', 'drain_only', 'fixture')),
  status text NOT NULL CHECK (status IN ('running', 'completed', 'failed', 'skipped')),
  is_real_scan boolean NOT NULL DEFAULT false,
  lease_owner text NULL,
  lease_expires_at timestamptz NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz NULL,
  cima_total_filas integer NULL,
  cima_active_rows integer NULL,
  cima_pages integer NULL,
  dataset_hash text NULL,
  error_code text NULL,
  error_detail text NULL,
  result_summary jsonb NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_vigila_scan_runs_running_slot
  ON vigila_scan_runs (slot_key)
  WHERE status = 'running';

CREATE UNIQUE INDEX IF NOT EXISTS uq_vigila_scan_runs_completed_real_slot
  ON vigila_scan_runs (slot_key)
  WHERE status = 'completed' AND is_real_scan = true;

CREATE INDEX IF NOT EXISTS idx_vigila_scan_runs_slot_started
  ON vigila_scan_runs (slot_key, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_vigila_scan_runs_running_lease
  ON vigila_scan_runs (status, lease_expires_at)
  WHERE status = 'running';

CREATE TABLE IF NOT EXISTS vigila_cn_state (
  cn text PRIMARY KEY CHECK (cn ~ '^[0-9]{4,10}$'),
  problem_active boolean NOT NULL DEFAULT false,
  problem_signature text NULL,
  problem_payload jsonb NULL,
  absent_streak integer NOT NULL DEFAULT 0 CHECK (absent_streak >= 0),
  last_seen_active_run_id uuid NULL REFERENCES vigila_scan_runs(id) ON DELETE SET NULL,
  last_seen_active_at timestamptz NULL,
  last_completed_run_id uuid NULL REFERENCES vigila_scan_runs(id) ON DELETE SET NULL,
  last_completed_at timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vigila_cn_state_active
  ON vigila_cn_state (problem_active);

CREATE TABLE IF NOT EXISTS vigila_supply_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES vigila_scan_runs(id) ON DELETE CASCADE,
  slot_key text NOT NULL,
  cn text NOT NULL CHECK (cn ~ '^[0-9]{4,10}$'),
  event_type text NOT NULL CHECK (event_type IN ('problem_appeared', 'problem_changed', 'problem_resolved')),
  old_signature text NULL,
  new_signature text NULL,
  old_payload jsonb NULL,
  new_payload jsonb NULL,
  detected_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_vigila_supply_events_global
  ON vigila_supply_events (run_id, cn, event_type, COALESCE(old_signature, ''), COALESCE(new_signature, ''));

CREATE INDEX IF NOT EXISTS idx_vigila_supply_events_cn_detected
  ON vigila_supply_events (cn, detected_at DESC);

CREATE INDEX IF NOT EXISTS idx_vigila_supply_events_slot
  ON vigila_supply_events (slot_key);

CREATE TABLE IF NOT EXISTS vigila_alert_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES vigila_subscriptions(id) ON DELETE CASCADE,
  event_id uuid NULL REFERENCES vigila_supply_events(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES vigila_scan_runs(id) ON DELETE CASCADE,
  cn text NOT NULL CHECK (cn ~ '^[0-9]{4,10}$'),
  dedupe_key text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('problem_appeared', 'problem_changed', 'problem_resolved', 'baseline_catchup')),
  old_signature text NULL,
  new_signature text NULL,
  payload jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'suppressed')),
  reason text NULL,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts > 0),
  next_attempt_at timestamptz NULL,
  claimed_at timestamptz NULL,
  lease_expires_at timestamptz NULL,
  last_attempt_at timestamptz NULL,
  sent_at timestamptz NULL,
  idempotency_key text NOT NULL,
  unsubscribe_token_id uuid NULL REFERENCES vigila_action_tokens(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_vigila_alert_notifications_sub_dedupe UNIQUE (subscription_id, dedupe_key),
  CONSTRAINT uq_vigila_alert_notifications_idempotency UNIQUE (idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_vigila_alert_notifications_claim
  ON vigila_alert_notifications (status, next_attempt_at, created_at)
  WHERE status IN ('pending', 'failed');

CREATE INDEX IF NOT EXISTS idx_vigila_alert_notifications_sub_created
  ON vigila_alert_notifications (subscription_id, created_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vigila_subscriptions_last_known_run_fk') THEN
    ALTER TABLE vigila_subscriptions
      ADD CONSTRAINT vigila_subscriptions_last_known_run_fk
      FOREIGN KEY (last_known_run_id) REFERENCES vigila_scan_runs(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vigila_subscriptions_last_notified_run_fk') THEN
    ALTER TABLE vigila_subscriptions
      ADD CONSTRAINT vigila_subscriptions_last_notified_run_fk
      FOREIGN KEY (last_notified_run_id) REFERENCES vigila_scan_runs(id) ON DELETE SET NULL;
  END IF;
END $$;

COMMIT;

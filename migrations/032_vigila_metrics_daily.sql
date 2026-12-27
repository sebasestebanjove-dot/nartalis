-- 032_vigila_metrics_daily.sql
-- Dashboard Vigila: contadores agregados diarios (sin PII) + origen en suscripciones.
-- APPLY ONLY in vigila-dev after explicit backup/snapshot. DO NOT apply in production.

BEGIN;

CREATE TABLE IF NOT EXISTS vigila_metrics_daily (
  metric_date date NOT NULL,
  event_name text NOT NULL CHECK (event_name IN (
    'page_view',
    'search_executed',
    'cn_selected',
    'subscribe_pending_started',
    'confirm_success',
    'unsubscribe_success',
    'unsubscribe_all_success',
    'unsubscribe_subscription_total'
  )),
  page text NOT NULL DEFAULT '' CHECK (page IN ('', '/', '/vigila')),
  origin_code text NOT NULL DEFAULT 'directo',
  cn text NOT NULL DEFAULT '',
  total bigint NOT NULL DEFAULT 0 CHECK (total >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vigila_metrics_daily_unique UNIQUE (metric_date, event_name, page, origin_code, cn)
);

CREATE INDEX IF NOT EXISTS idx_vigila_metrics_daily_date_event
  ON vigila_metrics_daily (metric_date, event_name);

CREATE INDEX IF NOT EXISTS idx_vigila_metrics_daily_cn_event_date
  ON vigila_metrics_daily (event_name, cn, metric_date)
  WHERE cn <> '';

ALTER TABLE vigila_subscriptions
  ADD COLUMN IF NOT EXISTS origin_code text NOT NULL DEFAULT 'directo';

COMMIT;

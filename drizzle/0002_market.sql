CREATE TABLE IF NOT EXISTS tse_feed (
  path text PRIMARY KEY,
  requested timestamptz NOT NULL DEFAULT now(),
  received timestamptz,
  payload jsonb
);

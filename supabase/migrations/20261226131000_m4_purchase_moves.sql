-- M4: getting a bought Deep Dive back on another hidden ID (DECISIONS D9). Additive only (AGENTS rule 8).
-- moved_at holds when a payment moved to another ID, so that one order number cannot serve many people. It never says
-- which ID had it before. The table keeps its row level security and its grants (20261222193000).
-- Apply this BEFORE deploying the `api` code that reads the column.
alter table app.deep_dive_purchases
  add column if not exists moved_at timestamp with time zone[] not null default '{}';
create index if not exists deep_dive_purchases_order on app.deep_dive_purchases (order_id) where order_id is not null;

-- One-time payments for a Deep Dive (DECISIONS D9). One row per Google Play purchase. Additive only (AGENTS rule 8).
-- job_id says which Deep Dive the payment was used for. A payment whose job failed counts as unused again.
create table if not exists app.deep_dive_purchases (
  id text primary key,
  user_id text not null references app.users(id) on delete cascade,
  ticker text not null,
  -- SHA-256 of Google's purchase token. The token itself is never stored.
  token_hash text not null unique,
  order_id text,
  is_test boolean not null default false,
  state text not null default 'paid' check (state in ('paid', 'refunded')),
  job_id text references app.jobs(id) on delete set null,
  purchased_at timestamp with time zone not null,
  created_at timestamp with time zone not null default now()
);
create index if not exists deep_dive_purchases_user_ticker on app.deep_dive_purchases (user_id, ticker);
create index if not exists deep_dive_purchases_job on app.deep_dive_purchases (job_id);
alter table app.deep_dive_purchases enable row level security;
revoke all on app.deep_dive_purchases from public, anon, authenticated;
grant select, insert, update, delete on app.deep_dive_purchases to thesis_api;

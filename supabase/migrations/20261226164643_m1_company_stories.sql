-- One short story a week about a company, written by an AI from the company's own reports (docs/rebuild/DECISIONS.md D19).
-- Shared by everybody who has a Deep Dive for the company: public facts, never user data.
-- Additive only (AGENTS rule 8). RLS on, no grants to anon or authenticated.
create table if not exists app.company_stories (
  ticker text not null,
  -- The Sunday the week starts on.
  week date not null,
  company_name text not null,
  -- The fact it told ("kept:2026-09-26") or the report it was read from ("report:<accession>").
  fact_key text not null,
  headline text not null check (char_length(headline) between 1 and 90),
  text text not null check (char_length(text) between 1 and 320),
  figure text check (char_length(figure) between 1 and 14),
  -- [{ "label": "2026", "value": 28, "text": "28¢" }, ...], 2 to 5, or null.
  bars jsonb check (bars is null or jsonb_typeof(bars) = 'array'),
  source jsonb not null check (jsonb_typeof(source) = 'object'),
  model text not null,
  created_at timestamp with time zone not null default now(),
  primary key (ticker, week)
);
alter table app.company_stories enable row level security;
revoke all on app.company_stories from public, anon, authenticated;
grant select, insert, update, delete on app.company_stories to thesis_api;

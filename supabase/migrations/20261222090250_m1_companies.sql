-- Free app without accounts (DECISIONS D8). Additive only (AGENTS rule 8). RLS on, no grants to anon or authenticated.

-- One note per user per company, with or without a Deep Dive. app.report_notes stays for the older app.
create table if not exists app.company_notes (
  user_id text not null references app.users(id) on delete cascade,
  ticker text not null,
  content text not null check (char_length(content) <= 10000),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  primary key (user_id, ticker)
);
alter table app.company_notes enable row level security;
revoke all on app.company_notes from public, anon, authenticated;
grant select, insert, update, delete on app.company_notes to thesis_api;

-- What the SEC says about a company, shared by all users: recent filings and key numbers from its annual and
-- quarterly reports. A cache: every row can be read again from sec.gov.
create table if not exists app.company_sec (
  ticker text primary key,
  cik text not null,
  company_name text not null,
  filings jsonb not null default '[]'::jsonb,
  filings_fetched_at timestamp with time zone not null,
  key_numbers jsonb,
  -- Accession number of the periodic report the key numbers were read after. A newer one means: read them again.
  numbers_accession text,
  numbers_fetched_at timestamp with time zone,
  updated_at timestamp with time zone not null default now()
);
alter table app.company_sec enable row level security;
revoke all on app.company_sec from public, anon, authenticated;
grant select, insert, update, delete on app.company_sec to thesis_api;

-- The filing sweep looks up a company's followers.
create index if not exists idx_watchlists_ticker on app.watchlists (ticker);

-- "Boss trades": the purchases and sales in the Form 4 reports of a company's bosses and board members. A shared cache
-- of public SEC reports, one row per company. Holds the job, never a person's name or address.
-- Additive only (AGENTS rule 8). RLS on, no grants to anon or authenticated.
create table if not exists app.company_insider_reports (
  cik text primary key,
  -- [{ "accession", "filed", "url", "trades": [{ "side", "on", "job", "shares", "price", "planned" }] }], newest first.
  reports jsonb not null check (jsonb_typeof(reports) = 'array'),
  complete boolean not null,
  partial boolean not null default false,
  checked_at timestamp with time zone not null
);
alter table app.company_insider_reports enable row level security;
revoke all on app.company_insider_reports from public, anon, authenticated;
grant select, insert, update, delete on app.company_insider_reports to thesis_api;

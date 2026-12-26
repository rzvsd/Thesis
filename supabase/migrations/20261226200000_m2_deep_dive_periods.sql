-- M2: a Deep Dive on one quarter or one year (DECISIONS D19). Additive only (AGENTS rule 8).
-- period: "2025-FY" or "2026-Q2", the company's own fiscal year. Null: the newest one was asked for.
-- Apply this BEFORE deploying the `api` code that reads the columns.
alter table app.jobs add column if not exists period text;
alter table app.deep_dive_purchases add column if not exists period text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'jobs_period_check' and conrelid = 'app.jobs'::regclass) then
    alter table app.jobs add constraint jobs_period_check check (period ~ '^[0-9]{4}-(FY|Q[1-4])$');
  end if;
  if not exists (
    select 1 from pg_constraint
     where conname = 'deep_dive_purchases_period_check' and conrelid = 'app.deep_dive_purchases'::regclass
  ) then
    alter table app.deep_dive_purchases
      add constraint deep_dive_purchases_period_check check (period ~ '^[0-9]{4}-(FY|Q[1-4])$');
  end if;
end $$;

-- One person can have Apple 2025 and Apple 2024 made at the same time, but each only once. The new index comes first,
-- so there is no moment without one.
create unique index if not exists jobs_one_open_deep_dive_period
  on app.jobs (user_id, ticker, coalesce(period, ''))
  where type = 'deep_dive' and user_id is not null and status in ('queued', 'running');
drop index if exists app.jobs_one_open_deep_dive;

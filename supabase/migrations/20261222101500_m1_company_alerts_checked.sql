-- When the filing sweep last told a company's followers about its filings. Kept apart from filings_fetched_at, which
-- also moves when somebody opens the company's page: that read tells nobody. Additive only (AGENTS rule 8).
alter table app.company_sec add column if not exists alerts_checked_at timestamp with time zone;

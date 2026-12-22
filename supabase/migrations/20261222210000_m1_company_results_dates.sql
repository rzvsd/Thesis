-- When a company published its results: the newest six times, newest first (_lib/sec/results_dates.ts). The Today
-- calendar expects the next results about a year after the same quarter. Null = not read yet. Additive only.
alter table app.company_sec add column if not exists results_dates jsonb;

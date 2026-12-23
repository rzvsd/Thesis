-- Deep Dive run log (owner's audit of test runs, 2026-12-09). One row per runner run: when it ran, which AI engine
-- answered, how long each step and AI call took, and how it ended. Written by the runner through
-- POST /internal/jobs/:id/run-log. Additive only (AGENTS rule 8). RLS on, no grants to anon or authenticated.
create table if not exists app.deep_dive_runs (
  id bigint generated always as identity primary key,
  job_id text not null references app.jobs(id) on delete cascade,
  ticker text,
  outcome text not null check (outcome in ('complete', 'failed')),
  error_message text,
  started_at timestamp with time zone not null,
  finished_at timestamp with time zone not null,
  duration_ms integer not null check (duration_ms >= 0),
  fixture_mode boolean not null,
  provider text,
  model text,
  llm_call_count integer not null default 0,
  llm_failed_call_count integer not null default 0,
  llm_retry_count integer not null default 0,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  estimated_cost_usd numeric(12, 6) not null default 0,
  steps jsonb not null default '[]'::jsonb,
  llm_calls jsonb not null default '[]'::jsonb,
  run_url text,
  created_at timestamp with time zone not null default now()
);
create index if not exists idx_deep_dive_runs_started_at on app.deep_dive_runs (started_at desc);
create index if not exists idx_deep_dive_runs_job_id on app.deep_dive_runs (job_id);
alter table app.deep_dive_runs enable row level security;
revoke all on app.deep_dive_runs from public, anon, authenticated;
grant select, insert, update, delete on app.deep_dive_runs to thesis_api;

-- One line per run for the SQL editor: queue wait (job created -> runner claimed), runner time, engine, outcome.
--   select * from app.deep_dive_run_audit limit 50;
create or replace view app.deep_dive_run_audit
with (security_invoker = true) as
select
  r.started_at,
  r.ticker,
  r.outcome,
  r.provider,
  r.model,
  round(r.duration_ms / 1000.0, 1) as runner_seconds,
  round(extract(epoch from (j.started_at - j.created_at))::numeric, 1) as queue_seconds,
  round(extract(epoch from (coalesce(j.completed_at, r.finished_at) - j.created_at))::numeric, 1) as total_seconds,
  r.llm_call_count as ai_calls,
  r.llm_failed_call_count as ai_failed_calls,
  r.llm_retry_count as ai_retries,
  r.input_tokens,
  r.output_tokens,
  (select count(*) from jsonb_array_elements(r.steps) s where s->>'step' like 'section:%' and s->>'status' = 'complete')
    as sections_complete,
  (select count(*) from jsonb_array_elements(r.steps) s where s->>'step' like 'section:%') as sections_total,
  r.error_message,
  j.user_id is not null as customer_run,
  r.job_id,
  j.report_id,
  r.run_url
from app.deep_dive_runs r
join app.jobs j on j.id = r.job_id
order by r.started_at desc;
revoke all on app.deep_dive_run_audit from public, anon, authenticated;

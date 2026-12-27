// The owner's numbers (DECISIONS D16): how many people use Thesis, what the Deep Dives and the data jobs do, and what
// people wrote to us. Read from tables that exist already, so nothing new is stored about anyone. The private page
// GET/POST /owner shows them, and the watch (watch.ts) looks for problems in them.
import type { Sql } from "../../_shared/db.ts";
import { asRecord } from "../research/rows.ts";
import { wouldPayCodes } from "../research/types.ts";
import { NEW_DEVICES_KEY, newDeviceRules } from "../store/rate_limit.ts";

// Log lines that a job writes about a person without the person doing anything. An ID with only such lines on a day
// did not use the app that day. Three writers: the job's own steps (_lib/jobs/service.ts), what a finished Deep Dive
// sets up (_lib/jobs/effects/), and the runner's reads (_lib/jobs/historical.ts). A new line from one of them belongs
// here; background_events_test.ts fails when a finished Deep Dive writes one that is missing.
export const BACKGROUND_EVENTS = [
  "job.running",
  "job.complete",
  "job.failed",
  "monitor.snapshot_upserted",
  "contrarian.anchor_created",
  "contrarian.anchor_skipped",
  "kill_switch.rules_created",
  "kill_switch.rules_skipped",
  "name_relationships.upserted",
  "historical.coverage_retrieved",
  "historical.filing_sections_retrieved",
  "historical.financials_retrieved",
  "historical.transcripts_retrieved",
];

export const DAYS_SHOWN = 14;
export const MESSAGES_SHOWN = 30;
export const ANSWERS_SHOWN = 10;

export interface DayNumbers {
  day: string;
  newIds: number;
  active: number;
  deepDives: number;
  deepDivesFailed: number;
  messages: number;
}

export interface OwnerMessage {
  id: string;
  at: string;
  // "app" is Settings > Report a problem. The other two hang on a Deep Dive or on the old paid plan.
  kind: string;
  code: string;
  ticker?: string;
  text: string;
  appVersion?: string;
  osVersion?: string;
}

export interface Numbers {
  at: string;
  zone: string;
  ids: { total: number; today: number; days7: number; days30: number };
  // New IDs since midnight UTC, as the daily limit counts them, and that limit.
  newIds: { made: number; cap: number };
  // Hidden IDs whose phone asked the server for something. The app also refreshes in the background, so this is
  // "phones that are alive", a little more than "people who opened the app".
  active: { today: number; days7: number; days30: number };
  // Of the hidden IDs that were new between 35 and 7 days ago: how many were active again a week or more after that,
  // counted in days: a read is written down once a day (_lib/store/audit.ts), with the time of the first.
  cameBack: { back: number; of: number };
  // "Would you pay EUR 9.99?" in the last 30 days: the newest answer of each person, and the words some added.
  wouldPay: { yes: number; maybe: number; no: number; comments: OwnerMessage[] };
  pushDevices: number;
  days: DayNumbers[];
  deepDives: {
    startedToday: number;
    cap: number;
    complete7: number;
    failed7: number;
    failed24h: number;
    medianSeconds7: number | null;
  };
  data: {
    lastPulseAt: string | null;
    fundsUpTo: string | null;
    pricesUpTo: string | null;
    newsNewestAt: string | null;
  };
  alerts7: Record<string, number>;
  dbBytes: number;
  messages: OwnerMessage[];
  alarms24h: Array<{ at: string; key: string }>;
}

export interface NumbersOptions {
  now: Date;
  // The days of the table are days in this zone.
  zone: string;
  // The day the Deep Dive cap counts (DEEP_DIVE_DAILY_CAP), as YYYY-MM-DD in the cap's own zone.
  capDay: string;
  cap: number;
  // The most new IDs in one day (DEVICE_NEW_DAILY).
  newIdsCap: number;
}

type Row = Record<string, unknown>;

const int = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.round(n) : 0;
};

function iso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value) {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? value : new Date(ms).toISOString();
  }
  return null;
}

const text = (value: unknown): string | undefined => typeof value === "string" && value ? value : undefined;

function toMessage(row: Row): OwnerMessage {
  // Older rows hold the details as a JSON string, newer ones as an object. asRecord reads both.
  const details = asRecord(row.metadata) ?? {};
  return {
    id: String(row.id),
    at: iso(row.created_at) ?? "",
    kind: String(row.feedback_type),
    code: String(row.code),
    ticker: text(row.ticker),
    text: typeof row.message === "string" ? row.message : "",
    appVersion: text(details.app_version),
    osVersion: text(details.os_version),
  };
}

export async function readNumbers(sql: Sql, opts: NumbersOptions): Promise<Numbers> {
  const now = opts.now.toISOString();
  const q = async (query: string, params: unknown[]): Promise<Row[]> =>
    (await sql.unsafe(query, params as never[])) as unknown as Row[];
  // "today" is the start of the owner's day. $1 = now, $2 = zone.
  const today = `(date_trunc('day', $1::timestamptz at time zone $2) at time zone $2)`;

  const [people, days, deepDives, data, alerts, messages, alarms, returned, answers, comments] = await Promise
    .all([
      q(
        `select
         (select count(*) from users)::int as ids_total,
         (select count(*) from users where created_at >= ${today})::int as ids_today,
         (select count(*) from users where created_at >= ${today} - interval '6 days')::int as ids_7,
         (select count(*) from users where created_at >= ${today} - interval '29 days')::int as ids_30,
         (select count(distinct user_id) from audit_events
           where user_id is not null and event_type <> all($3::text[]) and created_at >= ${today})::int as active_today,
         (select count(distinct user_id) from audit_events
           where user_id is not null and event_type <> all($3::text[])
             and created_at >= ${today} - interval '6 days')::int as active_7,
         (select count(distinct user_id) from audit_events
           where user_id is not null and event_type <> all($3::text[])
             and created_at >= ${today} - interval '29 days')::int as active_30,
         (select count(*) from user_devices where invalidated_at is null)::int as push_devices,
         coalesce((select count from rate_limits
                    where key = $4 and window_start = date_trunc('day', $1::timestamptz, 'UTC')), 0)::int as new_ids_made,
         pg_database_size(current_database())::bigint as db_bytes`,
        [now, opts.zone, BACKGROUND_EVENTS, `${newDeviceRules().total.bucket}:${NEW_DEVICES_KEY}`],
      ),
      q(
        `with t as (select ${today} - interval '${DAYS_SHOWN - 1} days' as since,
                         ($1::timestamptz at time zone $2)::date as today),
            days as (select (t.today - g)::date as day from t, generate_series(0, ${DAYS_SHOWN - 1}) as g),
            u as (select (created_at at time zone $2)::date as day, count(*)::int as n
                    from users, t where created_at >= t.since group by 1),
            a as (select (created_at at time zone $2)::date as day, count(distinct user_id)::int as n
                    from audit_events, t
                   where created_at >= t.since and user_id is not null and event_type <> all($3::text[]) group by 1),
            j as (select (created_at at time zone $2)::date as day,
                         count(*) filter (where user_id is not null)::int as n,
                         count(*) filter (where status = 'failed')::int as failed
                    from jobs, t where type = 'deep_dive' and created_at >= t.since group by 1),
            f as (select (created_at at time zone $2)::date as day, count(*)::int as n
                    from user_feedback_queue, t
                   where created_at >= t.since and code <> all($4::text[]) group by 1)
       select days.day::text as day, coalesce(u.n, 0) as new_ids, coalesce(a.n, 0) as active,
              coalesce(j.n, 0) as deep_dives, coalesce(j.failed, 0) as deep_dives_failed,
              coalesce(f.n, 0) as messages
         from days
         left join u on u.day = days.day
         left join a on a.day = days.day
         left join j on j.day = days.day
         left join f on f.day = days.day
        order by days.day desc`,
        [now, opts.zone, BACKGROUND_EVENTS, wouldPayCodes],
      ),
      q(
        `select
         coalesce((select dispatch_count from deep_dive_dispatch_daily where usage_date = $2::date), 0)::int
           as started_today,
         (select count(*) from jobs where type = 'deep_dive' and status = 'complete'
             and created_at >= $1::timestamptz - interval '7 days')::int as complete_7,
         (select count(*) from jobs where type = 'deep_dive' and status = 'failed'
             and created_at >= $1::timestamptz - interval '7 days')::int as failed_7,
         (select count(*) from jobs where type = 'deep_dive' and status = 'failed'
             and created_at >= $1::timestamptz - interval '24 hours')::int as failed_24h,
         (select percentile_cont(0.5) within group (order by extract(epoch from (completed_at - created_at)))
            from jobs where type = 'deep_dive' and status = 'complete' and completed_at is not null
             and user_id is not null and created_at >= $1::timestamptz - interval '7 days') as median_seconds`,
        [now, opts.capDay],
      ),
      q(
        `select
         (select max(created_at) from reports where type = 'market_pulse') as last_pulse_at,
         (select max(market_date)::text from fund_closes_daily) as funds_up_to,
         (select max(market_date)::text from market_prices_daily) as prices_up_to,
         (select max(first_seen_at) from news_items) as news_newest_at`,
        [],
      ),
      q(
        `select delivery_state, count(*)::int as n from alert_ledger
        where created_at >= $1::timestamptz - interval '7 days' group by 1`,
        [now],
      ),
      q(
        `select id, created_at, feedback_type, code, ticker, message, metadata
         from user_feedback_queue where code <> all($1::text[]) order by created_at desc limit ${MESSAGES_SHOWN}`,
        [wouldPayCodes],
      ),
      q(
        `select created_at, payload from audit_events
        where event_type = 'ops.alarm_sent' and created_at >= $1::timestamptz - interval '24 hours'
        order by created_at desc limit 20`,
        [now],
      ),
      q(
        `select count(*)::int as n,
              count(*) filter (where exists (
                select 1 from audit_events a
                 where a.user_id = u.id and a.event_type <> all($2::text[])
                   and a.created_at >= (date_trunc('day', u.created_at at time zone $3) + interval '7 days')
                                       at time zone $3))::int as back
         from users u
        where u.created_at >= $1::timestamptz - interval '35 days'
          and u.created_at < $1::timestamptz - interval '7 days'`,
        [now, BACKGROUND_EVENTS, opts.zone],
      ),
      q(
        `select code, count(*)::int as n
         from (select distinct on (user_id) user_id, code from user_feedback_queue
                where code = any($3::text[]) and created_at >= ${today} - interval '29 days'
                order by user_id, created_at desc) as newest
        group by 1`,
        [now, opts.zone, wouldPayCodes],
      ),
      q(
        `select id, created_at, feedback_type, code, ticker, message, metadata from user_feedback_queue
        where code = any($3::text[]) and message <> '' and created_at >= ${today} - interval '29 days'
        order by created_at desc limit ${ANSWERS_SHOWN}`,
        [now, opts.zone, wouldPayCodes],
      ),
    ]);

  const p = people[0] ?? {};
  const d = deepDives[0] ?? {};
  const j = data[0] ?? {};
  const answered = (code: string) => int(answers.find((row) => row.code === code)?.n);
  const median = d.median_seconds === null || d.median_seconds === undefined
    ? null
    : Number(d.median_seconds);
  return {
    at: now,
    zone: opts.zone,
    ids: { total: int(p.ids_total), today: int(p.ids_today), days7: int(p.ids_7), days30: int(p.ids_30) },
    newIds: { made: int(p.new_ids_made), cap: opts.newIdsCap },
    active: { today: int(p.active_today), days7: int(p.active_7), days30: int(p.active_30) },
    cameBack: { back: int(returned[0]?.back), of: int(returned[0]?.n) },
    wouldPay: {
      yes: answered("would_pay_yes"),
      maybe: answered("would_pay_maybe"),
      no: answered("would_pay_no"),
      comments: comments.map(toMessage),
    },
    pushDevices: int(p.push_devices),
    days: days.map((row) => ({
      day: String(row.day),
      newIds: int(row.new_ids),
      active: int(row.active),
      deepDives: int(row.deep_dives),
      deepDivesFailed: int(row.deep_dives_failed),
      messages: int(row.messages),
    })),
    deepDives: {
      startedToday: int(d.started_today),
      cap: opts.cap,
      complete7: int(d.complete_7),
      failed7: int(d.failed_7),
      failed24h: int(d.failed_24h),
      medianSeconds7: median !== null && Number.isFinite(median) ? Math.round(median) : null,
    },
    data: {
      lastPulseAt: iso(j.last_pulse_at),
      fundsUpTo: text(j.funds_up_to) ?? null,
      pricesUpTo: text(j.prices_up_to) ?? null,
      newsNewestAt: iso(j.news_newest_at),
    },
    alerts7: Object.fromEntries(alerts.map((row) => [String(row.delivery_state), int(row.n)])),
    dbBytes: Number(p.db_bytes ?? 0),
    messages: messages.map(toMessage),
    alarms24h: alarms.map((row) => ({
      at: iso(row.created_at) ?? "",
      key: text(asRecord(row.payload)?.key) ?? "",
    })),
  };
}

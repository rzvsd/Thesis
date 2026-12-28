// The watch (DECISIONS D16): looks at the owner's numbers for things that need a person, and sends one alarm for each.
// It runs inside POST /internal/timer, which the Cloudflare Worker calls every 15 minutes in the morning and once an
// hour for the rest of the day. The same list is shown on the private page /owner.
import type { Sql } from "../../_shared/db.ts";
import { logError, logInfo } from "../../_shared/log.ts";
import { instantIn } from "../today/calendar.ts";
import { CALENDAR_UNTIL } from "../today/calendar_data.ts";
import { EARLY_TIME, EARLY_ZONE } from "../jobs/timer.ts";
import { addressMark, alarmUrl, postAlarm, type Problem } from "./alarm.ts";
import type { Numbers } from "./numbers.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// Morning markets is made early (timer.ts) and gets its last update at 06:30 in New York, Monday to Friday.
const PULSE_DUE = "06:30";
const PULSE_LATE_AFTER_MS = 60 * MINUTE;
export const DEEP_DIVE_FAILURES = 3;
// The free database holds 500 MB.
export const DB_LIMIT_BYTES = 500 * 1024 * 1024;
export const DB_WARN_BYTES = 400 * 1024 * 1024;

// Today shows six weeks ahead, so the dates have to be added well before the last one.
export const CALENDAR_WARN_DAYS = 60;

const mb = (bytes: number): number => Math.round(bytes / (1024 * 1024));

// When today's Morning markets has its last update, or undefined on a day without one.
export function pulseDue(now: Date): string | undefined {
  const weekday = now.getUTCDay();
  if (weekday < 1 || weekday > 5) return undefined;
  return instantIn("America/New_York", now.toISOString().slice(0, 10), PULSE_DUE);
}

// `timerFailed`: the jobs that this timer call could not start on GitHub (empty on the page).
export function findProblems(numbers: Numbers, now: Date, timerFailed: string[] = []): Problem[] {
  const day = now.toISOString().slice(0, 10);
  const problems: Problem[] = [];

  if (timerFailed.length > 0) {
    problems.push({
      key: `timer:${day}`,
      title: "Thesis: a morning job could not be started",
      body: `The server could not start ${timerFailed.join(" and ")} on GitHub. ` +
        "The key that lets it do that may have run out (GITHUB_DISPATCH_TOKEN). It is tried again for two hours.",
    });
  }

  const due = pulseDue(now);
  const last = numbers.data.lastPulseAt ? Date.parse(numbers.data.lastPulseAt) : 0;
  const early = due && Date.parse(instantIn(EARLY_ZONE, day, EARLY_TIME));
  const missing = early && last < early;
  if (early && missing && now.getTime() >= early + PULSE_LATE_AFTER_MS && now.getTime() < Date.parse(due)) {
    problems.push({
      key: `pulse_early:${day}`,
      title: "Thesis: Morning markets is late",
      body:
        "Today's Morning markets should be there at 07:00 and is not. The daily job makes it at 06:30 New York " +
        "time. Look at the run of rebuild-news on GitHub.",
    });
  }
  if (due && now.getTime() >= Date.parse(due) + PULSE_LATE_AFTER_MS) {
    if (last < Date.parse(due) - 30 * MINUTE) {
      problems.push({
        key: `pulse:${day}`,
        title: missing ? "Thesis: Morning markets is late" : "Thesis: Morning markets missed its last update",
        body: "Today's Morning markets was due at 06:30 New York time and " +
          (missing ? "is not there. " : "shows the version of early morning. ") +
          "Look at the run of rebuild-daily on GitHub.",
      });
    }
  }

  if (numbers.deepDives.failed24h >= DEEP_DIVE_FAILURES) {
    problems.push({
      key: `deep_dive_failed:${day}`,
      title: `Thesis: ${numbers.deepDives.failed24h} Deep Dives failed in the last day`,
      body:
        "People asked for a Deep Dive and did not get it. Look at the runs of rebuild-deep-dive on GitHub.",
    });
  }

  if (numbers.deepDives.cap > 0 && numbers.deepDives.startedToday >= numbers.deepDives.cap) {
    problems.push({
      key: `deep_dive_cap:${day}`,
      title: "Thesis: today's Deep Dive limit is reached",
      body: `${numbers.deepDives.startedToday} of ${numbers.deepDives.cap} were started today. ` +
        "New ones are refused until tomorrow. The limit is the secret DEEP_DIVE_DAILY_CAP.",
    });
  }

  if (numbers.dbBytes >= DB_WARN_BYTES) {
    problems.push({
      key: `db_size:${day}`,
      title: "Thesis: the database is filling up",
      body: `It holds ${mb(numbers.dbBytes)} MB of the ${mb(DB_LIMIT_BYTES)} MB that the free plan allows.`,
    });
  }

  const { made, cap } = numbers.newIds;
  if (cap > 0 && made >= cap / 2) {
    problems.push({
      key: `new_ids:${day}`,
      title: "Thesis: very many new people today",
      body:
        `${made} new IDs were made since midnight UTC. At ${cap} nobody new can open Thesis until the next midnight. ` +
        "If this is a real crowd, raise the secret DEVICE_NEW_DAILY. If not, somebody may be making them with a script.",
    });
  }

  // The key holds no day: it comes again only when the memory of sent alarms has run out (40 days, see pgWatchDeps).
  if (now.getTime() >= Date.parse(CALENDAR_UNTIL) - CALENDAR_WARN_DAYS * 24 * HOUR) {
    problems.push({
      key: `calendar:${CALENDAR_UNTIL}`,
      title: "Thesis: the calendar needs new dates",
      body:
        `The dates of the economy and the world end on ${CALENDAR_UNTIL}. After that day Today shows none. ` +
        "Ask Claude to add the next ones (calendar_data.ts).",
    });
  }

  const newest = numbers.messages.find((m) => m.kind === "app");
  if (newest && now.getTime() - Date.parse(newest.at) < 24 * HOUR) {
    problems.push({
      key: `message:${newest.id}`,
      title: "Thesis: a new message from a person",
      body: "Someone used Report a problem. Open the numbers page to read it.",
    });
  }
  return problems;
}

export interface WatchDeps {
  now: () => Date;
  numbers: (now: Date) => Promise<Numbers>;
  // The key of this month's test message, or undefined when there is no address to send to.
  testKey: (now: Date) => Promise<string | undefined>;
  // The keys of this list that already had their alarm.
  alreadySent: (keys: string[]) => Promise<Set<string>>;
  markSent: (key: string, at: string) => Promise<void>;
  // False when there is nowhere to send it, or the receiver did not take it. It is tried again at the next call.
  send: (problem: Problem) => Promise<boolean>;
}

export interface WatchResult {
  problems: string[];
  sent: string[];
}

// An alarm path that is silent for months can break without anyone seeing it. So the first look after an address
// is set says that alarms are on, and the first look of each later month says it again. It is not a problem: the
// page does not list it, and `problems` in the result does not hold it.
export function testMessage(key: string): Problem {
  return {
    key,
    title: "Thesis: alarms are on",
    body: "Nothing is wrong. This phone gets a message when something in Thesis needs you, " +
      "and a test like this one at the start of each month.",
  };
}

export async function runWatch(deps: WatchDeps, timerFailed: string[] = []): Promise<WatchResult> {
  const now = deps.now();
  const found = findProblems(await deps.numbers(now), now, timerFailed);
  const result: WatchResult = { problems: found.map((p) => p.key), sent: [] };
  const testKey = await deps.testKey(now);
  const problems = testKey ? [testMessage(testKey), ...found] : found;
  if (problems.length === 0) return result;
  const done = await deps.alreadySent(problems.map((p) => p.key));
  for (const problem of problems) {
    if (done.has(problem.key)) continue;
    if (!(await deps.send(problem))) continue;
    await deps.markSent(problem.key, now.toISOString());
    result.sent.push(problem.key);
    logInfo("Alarm sent", { key: problem.key });
  }
  return result;
}

// The real wiring. `numbers` is passed in so this file does not need to know the settings of the page.
export function pgWatchDeps(sql: () => Sql, numbers: (now: Date) => Promise<Numbers>): WatchDeps {
  return {
    now: () => new Date(),
    numbers,
    async testKey(now) {
      const url = alarmUrl();
      return url ? `test:${await addressMark(url)}:${now.toISOString().slice(0, 7)}` : undefined;
    },
    // 40 days: the key of the test message holds a month, so it must be found for that whole month.
    async alreadySent(keys) {
      const rows = await sql().unsafe(
        `select payload->>'key' as key from audit_events
          where event_type = 'ops.alarm_sent' and created_at >= now() - interval '40 days'
            and payload->>'key' = any($1::text[])`,
        [keys] as never[],
      );
      return new Set(rows.map((row) => String(row.key)));
    },
    async markSent(key, at) {
      const db = sql();
      // sql.json(): the payload must be a JSON object, so that payload->>'key' finds it again.
      await db`insert into audit_events (id, user_id, event_type, payload, created_at)
               values (${crypto.randomUUID()}, null, 'ops.alarm_sent', ${db.json({ key })}, ${at})`;
    },
    async send(problem) {
      const url = alarmUrl();
      return url ? await postAlarm(url, problem) : false;
    },
  };
}

// Never lets a problem of its own stop the timer that calls it.
export async function watchQuietly(deps: WatchDeps, timerFailed: string[]): Promise<WatchResult | undefined> {
  try {
    return await runWatch(deps, timerFailed);
  } catch (error) {
    logError("Watch failed", { reason: error instanceof Error ? error.name : "unknown" });
    return undefined;
  }
}

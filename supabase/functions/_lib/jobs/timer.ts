// Starts the morning jobs, and the Sunday stories, on time. GitHub's own timer starts them hours late (5 to 9 hours in December 2026), so
// the Cloudflare Worker calls POST /internal/timer every 15 minutes in the morning, and this file starts each job
// that is due and has not been started yet. The schedules in the workflow files stay as the reserve: every step of
// these jobs is safe to run twice for one day, and one day has only one Pulse issue, which later runs update.
import { env } from "../../_shared/env.ts";
import { logError, logInfo } from "../../_shared/log.ts";
import { fundPricesOn } from "../store/fund_prices.ts";
import { instantIn } from "../today/calendar.ts";
import { GITHUB_API, githubHeaders } from "./dispatch.ts";

const MINUTE = 60_000;
// A job that could not be started on time is tried again at every call for this long.
const TRY_FOR_MS = 120 * MINUTE;
const GITHUB_TIMEOUT_MS = 10_000;
// Morning markets is ready before 07:00 in the owner's morning (DECISIONS D33).
export const EARLY_ZONE = "Europe/Bucharest";
export const EARLY_TIME = "06:30";

interface TimedJob {
  workflow: string;
  // Sent with the start. A workflow without inputs refuses any.
  inputs?: Record<string, string>;
  // The times of one UTC day, oldest first.
  times(day: string, weekday: number): string[];
}

export const TIMED_JOBS: TimedJob[] = [
  {
    // Fund prices of the last trading day, Tuesday to Saturday. IEX publishes the file between 05:50 and 07:30 UTC,
    // sometimes later. A run that finds the day stored ends in seconds.
    workflow: "rebuild-iex.yml",
    times: (day, weekday) =>
      weekday >= 2 && fundPricesOn()
        ? ["07:45", "09:15", "10:30"].map((time) => `${day}T${time}:00.000Z`)
        : [],
  },
  {
    // The news, and with it the early Pulse (jobs/data/run_news.py). From Tuesday it runs again after the two first
    // reads of the fund prices, and the same issue gets them. Monday has Friday's prices from the start.
    workflow: "rebuild-news.yml",
    times: (day, weekday) =>
      weekday >= 1 && weekday <= 5
        ? [
          instantIn(EARLY_ZONE, day, EARLY_TIME),
          ...(weekday >= 2 && fundPricesOn() ? [`${day}T08:00:00.000Z`, `${day}T09:30:00.000Z`] : []),
        ]
        : [],
  },
  {
    // The last update of the Pulse and the rest of the daily pass: 06:30 in New York, Monday to Friday. Without force, so the
    // workflow's own guard still checks the New York time.
    workflow: "rebuild-daily.yml",
    inputs: { force: "false" },
    times: (day, weekday) =>
      weekday >= 1 && weekday <= 5 ? [instantIn("America/New_York", day, "06:30")] : [],
  },
  {
    // The new company stories, Sundays (DECISIONS.md D19). The week they belong to starts on that day. A second run finds
    // nothing left to write. No schedule on GitHub stands behind this one: a missed Sunday is started by hand.
    workflow: "rebuild-stories.yml",
    inputs: { dry_run: "false" },
    times: (day, weekday) => weekday === 0 ? [`${day}T07:00:00.000Z`] : [],
  },
];

// The newest time at or before `now` at which this job was due, while it is still worth starting.
export function dueTime(job: TimedJob, now: Date): string | undefined {
  const passed = job.times(now.toISOString().slice(0, 10), now.getUTCDay())
    .filter((time) => Date.parse(time) <= now.getTime() && now.getTime() < Date.parse(time) + TRY_FOR_MS);
  return passed.at(-1);
}

export interface TimerOptions {
  now?: Date;
  token?: string;
  repo?: string;
  fetchFn?: typeof fetch;
}

export interface TimerResult {
  started: string[];
  already_started: string[];
  failed: string[];
}

export async function startDueJobs(options: TimerOptions = {}): Promise<TimerResult> {
  const now = options.now ?? new Date();
  const token = options.token ?? env("GITHUB_DISPATCH_TOKEN");
  const repo = options.repo ?? env("DEEP_DIVE_REPO") ?? "rzvsd/thesis";
  const fetchFn = options.fetchFn ?? fetch;
  const result: TimerResult = { started: [], already_started: [], failed: [] };

  for (const job of TIMED_JOBS) {
    const due = dueTime(job, now);
    if (!due) continue;
    const base = `${GITHUB_API}/repos/${repo}/actions/workflows/${job.workflow}`;
    let status = 0;
    try {
      if (!token) throw new Error("GITHUB_DISPATCH_TOKEN is not set");
      // Only runs started by hand or by this timer count. A scheduled run can be a very late one of the day before,
      // or the other season's cron, which does nothing.
      const query = new URLSearchParams({ event: "workflow_dispatch", created: `>=${due}`, per_page: "1" });
      const seen = await fetchFn(`${base}/runs?${query}`, {
        headers: githubHeaders(token),
        signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      });
      status = seen.status;
      if (!seen.ok) {
        await seen.body?.cancel();
        throw new Error("GitHub did not list the runs");
      }
      const runs = (await seen.json() as { total_count?: unknown }).total_count;
      if (typeof runs !== "number") throw new Error("GitHub's list has no count");
      if (runs > 0) {
        result.already_started.push(job.workflow);
        continue;
      }
      const start = await fetchFn(`${base}/dispatches`, {
        method: "POST",
        headers: githubHeaders(token),
        body: JSON.stringify({ ref: "main", ...(job.inputs ? { inputs: job.inputs } : {}) }),
        signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      });
      status = start.status;
      await start.body?.cancel();
      if (!start.ok) throw new Error("GitHub did not start the job");
      result.started.push(job.workflow);
      logInfo("Timer started a job", { workflow: job.workflow, due });
    } catch (error) {
      result.failed.push(job.workflow);
      logError("Timer could not start a job", {
        workflow: job.workflow,
        due,
        http_status: status,
        reason: error instanceof Error ? error.name === "Error" ? error.message : error.name : "unknown",
      });
    }
  }
  return result;
}

// POST /internal/filings/sweep: reads the SEC for every company somebody follows or has checks on. Tells the followers
// about new filings, and the people with checks how those stand after new results (checks/alerts.ts).
// Called by the news job a few times a day (jobs/data/filings_sweep.py). No Deep Dive is needed for these alerts.
// Safe to repeat: the alert id is fixed per user and filing, so nobody is told twice. A filing older than three days,
// or from before the user followed the company, is never alerted.
import { logError, logInfo } from "../../_shared/log.ts";
import { alertChecks } from "../checks/alerts.ts";
import type { CheckStore } from "../checks/store_pg.ts";
import { deliverAlert } from "../evaluators/alerts.ts";
import type { EvaluatorDeps } from "../evaluators/deps.ts";
import { stableId } from "../evaluators/util.ts";
import { type CompanyDeps, readCompany } from "./company.ts";
import { type CompanyFiling, isAlertWorthy } from "./filings.ts";

export interface FollowStore {
  // Companies with followers or checks whose people were last told before `before` (or never), the longest waiting first. Not the
  // time the filings were read: somebody opening the company reads them too, and tells nobody.
  dueTickers(before: string, limit: number): Promise<string[]>;
  markChecked(ticker: string, at: string): Promise<void>;
  followers(ticker: string): Promise<Array<{ userId: string; since: string }>>;
}

export interface SweepDeps extends CompanyDeps {
  follows: FollowStore;
  checks: CheckStore;
  // Gives push, preferences and the inbox.
  alerts: EvaluatorDeps;
  pause: (ms: number) => Promise<void>;
}

export const SWEEP_BATCH = 40;
const REREAD_AFTER_MS = 2 * 3600_000;
const ALERT_WINDOW_MS = 3 * 86_400_000;
const TIME_BUDGET_MS = 30_000;
// Two requests per company at most, so this stays well under the SEC's 10 a second.
const PAUSE_MS = 250;
const MAX_FAILURES_IN_A_ROW = 5;
// The numbers file is megabytes and a call may use about two seconds of processor time. On a busy day, or after an
// update that needs every company's numbers again, the rest waits for the next call.
const MAX_NUMBERS_READ = 8;

export interface SweepResult {
  companies: number;
  unavailable: number;
  alerts: number;
  // Companies were left over (time, batch size or numbers read): call again.
  more: boolean;
}

export async function sweepFilings(d: SweepDeps): Promise<SweepResult> {
  const started = d.now().getTime();
  const tickers = await d.follows.dueTickers(
    new Date(started - REREAD_AFTER_MS).toISOString(),
    SWEEP_BATCH + 1,
  );
  const batch = tickers.slice(0, SWEEP_BATCH);
  const out: SweepResult = { companies: 0, unavailable: 0, alerts: 0, more: tickers.length > SWEEP_BATCH };
  let failuresInARow = 0;
  let numbersRead = 0;
  const reading: CompanyDeps = {
    store: d.store,
    now: d.now,
    sec: {
      submissions: (cik) => d.sec.submissions(cik),
      companyFacts: (cik) => {
        numbersRead += 1;
        return d.sec.companyFacts(cik);
      },
    },
  };
  for (const ticker of batch) {
    if (d.now().getTime() - started > TIME_BUDGET_MS || numbersRead >= MAX_NUMBERS_READ) {
      out.more = true;
      break;
    }
    try {
      const company = await readCompany(reading, ticker, REREAD_AFTER_MS);
      if (company.kind === "unknown" || !company.row || company.stale) {
        out.unavailable += 1;
        failuresInARow = company.kind === "found" && company.stale ? failuresInARow + 1 : 0;
        if (failuresInARow >= MAX_FAILURES_IN_A_ROW) {
          // The SEC is down or refusing us. Asking again at once would not help, so `more` stays false.
          out.more = false;
          break;
        }
        continue;
      }
      failuresInARow = 0;
      out.companies += 1;
      out.alerts += await alertFollowers(d, ticker, company.row.companyName, company.row.filings);
      out.alerts += await alertChecks(d, ticker, company.row.checks);
      await d.follows.markChecked(ticker, d.now().toISOString());
    } catch (err) {
      out.unavailable += 1;
      logError("Filing sweep failed for a company", {
        ticker,
        error: err instanceof Error ? err.message.slice(0, 200) : "unknown",
      });
    }
    await d.pause(PAUSE_MS);
  }
  logInfo("Filing sweep done", { ...out });
  return out;
}

async function alertFollowers(
  d: SweepDeps,
  ticker: string,
  companyName: string,
  filings: CompanyFiling[],
): Promise<number> {
  const since = new Date(d.now().getTime() - ALERT_WINDOW_MS).toISOString();
  const fresh = filings.filter((f) => isAlertWorthy(f) && f.accepted_at >= since);
  if (fresh.length === 0) return 0;
  const followers = await d.follows.followers(ticker);
  let sent = 0;
  for (const filing of fresh) {
    const ids = followers.filter((f) => f.since < filing.accepted_at).map((f) => f.userId);
    if (ids.length === 0) continue;
    // Leaves out users who turned these alerts off.
    const audience = await d.alerts.store.listAudience({ notificationType: "filing_change", userIds: ids });
    for (const { userId, targets } of audience) {
      const data = {
        ticker,
        filing_form: filing.form,
        filing_accession: filing.accession,
        filing_url: filing.url,
        reason_code: "new_filing",
      };
      const result = await deliverAlert(d.alerts, {
        alertId: await stableId(`filing:${userId}:${ticker}:${filing.accession}`),
        userId,
        targets,
        notificationType: "filing_change",
        route: "names",
        title: `${ticker}: ${filing.title}`,
        body: `${companyName} has published something new. Open the company to read it.`,
        reasonCode: "new_filing",
        reasonText: "You get this when a company you follow publishes a report or company news.",
        pushData: { ...data, deep_link: `thesis://name/${ticker}` },
        ledgerData: data,
      });
      if (!result.duplicate) sent += 1;
    }
  }
  return sent;
}

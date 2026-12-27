// POST /internal/filings/sweep: reads the SEC for every company somebody follows or has checks on, in two passes.
// 1. The news: the list of filings of each company (a small file), and the followers hear about new ones.
// 2. The checks: the numbers (a large file) of the companies people have checks on, and those people hear how their checks
//    stand after new results (checks/alerts.ts). The numbers of the other companies are read when somebody opens them.
// Called by the news job a few times a day (jobs/data/filings_sweep.py), again and again until `more` is false; each call
// gets the `checks_after` of the answer before. No Deep Dive is needed for these alerts.
// Safe to repeat: the alert id is fixed per user and filing, so nobody is told twice. A filing older than three days,
// or from before the user followed the company, is never alerted.
import { logError, logInfo } from "../../_shared/log.ts";
import { alertChecks } from "../checks/alerts.ts";
import type { CheckStore } from "../checks/store_pg.ts";
import { deliverAlert, tellAll } from "../evaluators/alerts.ts";
import type { EvaluatorDeps } from "../evaluators/deps.ts";
import { stableId } from "../evaluators/util.ts";
import { plainName } from "../today/company_words.ts";
import { type CompanyDeps, readCompany } from "./company.ts";
import { type CompanyFiling, isAlertWorthy } from "./filings.ts";

export interface FollowStore {
  // Companies with followers or checks whose people were last told before `before` (or never), the longest waiting first. Not the
  // time the filings were read: somebody opening the company reads them too, and tells nobody.
  dueTickers(before: string, limit: number): Promise<string[]>;
  markChecked(ticker: string, at: string): Promise<void>;
  // Companies with checks that come after `after` in the alphabet.
  checkedCompanies(after: string, limit: number): Promise<string[]>;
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
// The job waits 60 seconds for an answer (jobs/data/filings_sweep.py). What takes longer goes on in the next call.
const TIME_BUDGET_MS = 30_000;
// Lists of filings read at the same time, and the pause after them: under the SEC's 10 requests a second, also when
// a company is read under two numbers.
const READ_AT_ONCE = 5;
const PAUSE_MS = 600;
const MAX_FAILURES_IN_A_ROW = 5;
// A company that could not be read goes behind the others, and is due again after this. Not sooner, or one run would come
// back to it again and again.
const RETRY_AFTER_MS = 10 * 60_000;
// A call may use about two seconds of processor time. The numbers file is megabytes, and each person told costs a little.
const MAX_NUMBERS_READ = 8;
const MAX_TOLD = 400;

export interface SweepResult {
  companies: number;
  unavailable: number;
  alerts: number;
  // Something was left over (time, batch size, people told or numbers read): call again.
  more: boolean;
  // For the next call: the news is done, and so are the checks up to this company.
  checks_after?: string;
}

interface Round {
  out: SweepResult;
  // `more`: told, but not counted yet.
  isFull: (more?: number) => boolean;
}

export async function sweepFilings(d: SweepDeps, checksAfter?: string): Promise<SweepResult> {
  const started = d.now().getTime();
  const out: SweepResult = { companies: 0, unavailable: 0, alerts: 0, more: false };
  const isFull = (more = 0) => d.now().getTime() - started > TIME_BUDGET_MS || out.alerts + more >= MAX_TOLD;
  const round: Round = { out, isFull };
  const isNewsDone = checksAfter !== undefined || await sweepNews(d, round, started);
  // After a lot of news the numbers get a call of their own.
  if (isNewsDone && out.companies > MAX_NUMBERS_READ) Object.assign(out, { more: true, checks_after: "" });
  else if (isNewsDone) await sweepChecks(d, round, checksAfter ?? "");
  logInfo("Filing sweep done", { ...out });
  return out;
}

// true: nothing is left, so the checks can follow.
async function sweepNews(d: SweepDeps, { out, isFull }: Round, started: number): Promise<boolean> {
  const tickers = await d.follows.dueTickers(
    new Date(started - REREAD_AFTER_MS).toISOString(),
    SWEEP_BATCH + 1,
  );
  const batch = tickers.slice(0, SWEEP_BATCH);
  // Behind the others the next time.
  const retryLater = (ticker: string) =>
    d.follows.markChecked(ticker, new Date(started - REREAD_AFTER_MS + RETRY_AFTER_MS).toISOString());
  let failuresInARow = 0;
  for (let i = 0; i < batch.length; i += READ_AT_ONCE) {
    if (isFull()) {
      out.more = true;
      return false;
    }
    const read = await Promise.all(
      batch.slice(i, i + READ_AT_ONCE).map(async (ticker) => {
        try {
          const options = { withNumbers: false, onlyFresh: true };
          return { ticker, company: await readCompany(d, ticker, REREAD_AFTER_MS, options) };
        } catch (err) {
          logFailure(ticker, err);
          return { ticker };
        }
      }),
    );
    for (const { ticker, company } of read) {
      if (company?.kind !== "found" || !company.row || company.stale) {
        out.unavailable += 1;
        // "No such file" is an answer: the SEC is there.
        const isDown = company?.kind === "found" && company.stale && !company.noFile;
        failuresInARow = isDown ? failuresInARow + 1 : 0;
        await retryLater(ticker);
        continue;
      }
      failuresInARow = 0;
      try {
        const { companyName, filings } = company.row;
        if (!await alertFollowers(d, ticker, plainName(ticker, companyName), filings, { out, isFull })) {
          // Not marked, so it is the first one of the next call.
          out.more = true;
          return false;
        }
        out.companies += 1;
        await d.follows.markChecked(ticker, d.now().toISOString());
      } catch (err) {
        out.unavailable += 1;
        logFailure(ticker, err);
        await retryLater(ticker);
      }
    }
    // The SEC is down or refusing us. Asking again at once would not help, so `more` stays false.
    if (failuresInARow >= MAX_FAILURES_IN_A_ROW) return false;
    await d.pause(PAUSE_MS);
  }
  out.more = tickers.length > SWEEP_BATCH;
  return !out.more;
}

async function sweepChecks(d: SweepDeps, { out, isFull }: Round, after: string): Promise<void> {
  const tickers = await d.follows.checkedCompanies(after, SWEEP_BATCH + 1);
  const leftOver = (from: string) => Object.assign(out, { more: true, checks_after: from });
  let numbersRead = 0;
  let failuresInARow = 0;
  let done = after;
  const reading: CompanyDeps = {
    ...d,
    sec: {
      submissions: (cik) => d.sec.submissions(cik),
      companyFacts: (cik) => {
        numbersRead += 1;
        return d.sec.companyFacts(cik);
      },
    },
  };
  for (const ticker of tickers.slice(0, SWEEP_BATCH)) {
    if (isFull() || numbersRead >= MAX_NUMBERS_READ) return void leftOver(done);
    const readBefore = numbersRead;
    try {
      const company = await readCompany(reading, ticker, REREAD_AFTER_MS, {
        withChecks: true,
        onlyFresh: true,
      });
      if (company.kind !== "found" || !company.row || company.stale) {
        out.unavailable += 1;
        const isDown = company.kind === "found" && company.stale && !company.noFile;
        failuresInARow = isDown ? failuresInARow + 1 : 0;
        if (failuresInARow >= MAX_FAILURES_IN_A_ROW) return;
      } else {
        failuresInARow = 0;
        out.alerts += await alertChecks(d, ticker, company.row.checks, isFull);
        // Perhaps not everybody was told: this company again.
        if (isFull()) return void leftOver(done);
      }
    } catch (err) {
      out.unavailable += 1;
      logFailure(ticker, err);
    }
    done = ticker;
    if (numbersRead > readBefore) await d.pause(PAUSE_MS);
  }
  if (tickers.length > SWEEP_BATCH) leftOver(done);
}

function logFailure(ticker: string, err: unknown): void {
  logError("Filing sweep failed for a company", {
    ticker,
    error: err instanceof Error ? err.message.slice(0, 200) : "unknown",
  });
}

// false: there was no room for everybody in this call.
async function alertFollowers(
  d: SweepDeps,
  ticker: string,
  companyName: string,
  filings: CompanyFiling[],
  { out, isFull }: Round,
): Promise<boolean> {
  const since = new Date(d.now().getTime() - ALERT_WINDOW_MS).toISOString();
  const fresh = filings.filter((f) => isAlertWorthy(f) && f.accepted_at >= since);
  if (fresh.length === 0) return true;
  const followers = await d.follows.followers(ticker);
  for (const filing of fresh) {
    const ids = followers.filter((f) => f.since < filing.accepted_at).map((f) => f.userId);
    if (ids.length === 0) continue;
    // Leaves out users who turned these alerts off.
    const audience = await d.alerts.store.listAudience({ notificationType: "filing_change", userIds: ids });
    const people = await Promise.all(audience.map(async (member) => ({
      ...member,
      alertId: await stableId(`filing:${member.userId}:${ticker}:${filing.accession}`),
    })));
    const told = await d.alerts.store.existingAlerts(people.map((p) => p.alertId));
    const waiting = people.filter((p) => !told.has(p.alertId));
    const data = {
      ticker,
      filing_form: filing.form,
      filing_accession: filing.accession,
      filing_url: filing.url,
      reason_code: "new_filing",
    };
    const all = await tellAll(waiting, async ({ userId, targets, alertId }) => {
      const result = await deliverAlert(d.alerts, {
        alertId,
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
      if (!result.duplicate) out.alerts += 1;
    }, () => isFull());
    if (!all) return false;
  }
  return true;
}

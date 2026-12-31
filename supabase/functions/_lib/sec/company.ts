// Reads a company from the SEC and keeps the shared copy fresh. Filings are read again after `maxAgeMs`; the numbers
// (a large file) only when a new or corrected annual or quarterly report is out, or once more when the copy is from
// before the sales by quarter, the stress figures, the histories or the check figures were kept, or from before the rules
// for reading the figures last changed.
import { financialKind } from "./financial.ts";
import { freePartFrom } from "../before_buy/free.ts";
import { builderKind } from "../reports/deep_dive_v2/judge.ts";
import { checkFiguresFrom } from "../checks/figures.ts";
import { logInfo } from "../../_shared/log.ts";
import { cik10, type SecClient, SecError } from "./client.ts";
import { carriesNumbers, companyNameFrom, filingsFrom, isPeriodic } from "./filings.ts";
import type { CompanyFiling } from "./filings.ts";
import { numberBefore } from "./fact_pack/successors.ts";
import { historyFrom, quarterHistoryFrom } from "./history.ts";
import { keyNumbersFrom } from "./key_numbers.ts";
import { resultsDatesFrom } from "./results_dates.ts";
import { salesQuartersFrom } from "./sales_quarters.ts";
import type { CompanySecRow, CompanySecStore } from "./store.ts";
import { sicOf, stressFactsFrom } from "./stress_facts.ts";

export interface CompanyDeps {
  store: CompanySecStore;
  sec: SecClient;
  now: () => Date;
  // Waits between two looks at whether somebody else has finished reading a company. Tests pass their own.
  pause?: (ms: number) => Promise<void>;
}

// When the rules in fact_pack/ or key_numbers.ts last changed what a figure is. Set it to a moment after that change is
// live: copies of a company's numbers and Deep Dives from before it can hold wrong or missing figures (cash, equity,
// debt, profit with the part of other owners in it, money spent on plants), so they are made again and not handed out.
// Deep Dives from before then have no numbers by quarter (D21), no check against the printed reports (D22) and no
// "Let us disagree" (D24), and the numbers no unsold goods and unpaid bills. The free lights from before then were judged
// on lines that moved with the year itself, also for banks (D34). Cash, investments and debt from before then are by the
// names in the facts file and not by the printed totals (D38). Debt from before then can lack the part due within a year
// that only a note names (D40). Deep Dives from before then have no average number of shares and do not say which years no
// report gives side by side (D43).
export const FIGURES_FIXED_AT = "2026-12-31T18:50:00Z";

// The numbers of a brand-new report can reach the facts file a little after the report itself.
const NUMBERS_SETTLE_MS = 24 * 3600_000;
// Sometimes weeks after it (PG&E, Exxon in 2026). Then the file is read once a day, for as long as a quarter lasts.
const NUMBERS_LATE_MS = 120 * 24 * 3600_000;

export type CompanyResult =
  | { kind: "unknown" }
  | {
    kind: "found";
    name: string;
    exchange: string;
    row?: CompanySecRow;
    // The SEC could not be read just now: `row` is the older copy, or missing.
    stale: boolean;
    // The SEC answered that it has no file for this company's number.
    noFile?: boolean;
    // It has left the list of companies. The day that was noticed; null: not known.
    unlistedSince?: string | null;
  };

// While somebody else reads a company, a copy up to this old does.
const KEPT_COPY_MS = 24 * 3600_000;
// Without such a copy the others wait for that reader, this long at most.
// An older copy that is complete is handed out sooner. Both stay under the 10 seconds after which the app gives up.
const LOOK_AGAIN_MS = 1000;
const MAX_WAIT_MS = 8_000;
const MAX_WAIT_WITH_COPY_MS = 2_000;

// `withHistory`, `withChecks`, `withBeforeBuy`: a copy from before these were kept is read again now, however new it is. So is one from
// before the figures were corrected.
// `withNumbers: false`: only the filings. When new numbers are due, the copy stays due for the next reader.
// `onlyFresh`: an older copy will not do while somebody else reads the company.
export async function readCompany(
  d: CompanyDeps,
  ticker: string,
  maxAgeMs: number,
  { withHistory = false, withChecks = false, withBeforeBuy = false, withNumbers = true, onlyFresh = false } =
    {},
): Promise<CompanyResult> {
  const known = await d.store.company(ticker);
  if (!known) return { kind: "unknown" };
  let cached = await d.store.get(ticker);
  const found = { kind: "found" as const, name: known.name, exchange: known.exchange };
  const nowMs = d.now().getTime();
  const ageOf = (row: CompanySecRow) => nowMs - Date.parse(row.filingsFetchedAt);
  const isComplete = (row: CompanySecRow) =>
    !!row.resultsDates && (!row.keyNumbers ||
      (!isBeforeFix(row, nowMs) &&
        (!withHistory || (row.history !== undefined && row.quarterHistory !== undefined)) &&
        (!withChecks || row.checks !== undefined) &&
        (!withBeforeBuy || row.beforeBuy !== undefined)));
  if (cached && isComplete(cached) && ageOf(cached) < maxAgeMs) {
    return { ...found, row: cached, stale: false };
  }
  const cik = cik10(known.cik ?? cached?.cik);
  if (!cik) return { ...found, row: cached, stale: false };

  const pause = d.pause ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let waited = 0;; waited += LOOK_AGAIN_MS) {
    const isReader = await d.store.claim?.({ ticker, cik, name: known.name }, cached?.filingsFetchedAt) ??
      true;
    if (isReader) break;
    if (!onlyFresh && cached && isComplete(cached) && ageOf(cached) < KEPT_COPY_MS) {
      return { ...found, row: cached, stale: false };
    }
    // Asked before the copy is read again, so a read that ends in between is not taken for a failed one.
    const isBeingRead = await d.store.beingRead?.(ticker) ?? true;
    const seen = cached?.filingsFetchedAt;
    cached = await d.store.get(ticker);
    const has = cached && isComplete(cached) ? cached : undefined;
    // Read since this caller asked.
    if (has && ageOf(has) < Math.max(maxAgeMs, 1)) return { ...found, row: has, stale: false };
    // The reader failed a moment ago: asking the SEC again, one after the other, would only make everybody wait.
    const hasFailed = !isBeingRead && cached?.filingsFetchedAt === seen;
    const patience = has && !onlyFresh ? MAX_WAIT_WITH_COPY_MS : MAX_WAIT_MS;
    if (hasFailed || waited >= patience) return { ...found, row: cached, stale: true };
    await pause(LOOK_AGAIN_MS);
  }

  try {
    const submissions = await d.sec.submissions(cik);
    const filings = filingsFrom(submissions, cik);
    const fetchedAt = d.now().toISOString();
    const row: CompanySecRow = {
      ticker,
      cik,
      companyName: companyNameFrom(submissions) ?? known.name,
      filings,
      filingsFetchedAt: fetchedAt,
      keyNumbers: cached?.keyNumbers ?? null,
      numbersAccession: cached?.numbersAccession ?? null,
      numbersFetchedAt: cached?.numbersFetchedAt ?? null,
      ...(cached?.quarters ? { quarters: cached.quarters } : {}),
      ...(cached?.stress !== undefined ? { stress: cached.stress } : {}),
      ...(cached?.history !== undefined ? { history: cached.history } : {}),
      ...(cached?.quarterHistory !== undefined ? { quarterHistory: cached.quarterHistory } : {}),
      ...(cached?.checks !== undefined ? { checks: cached.checks } : {}),
      ...(cached?.beforeBuy !== undefined ? { beforeBuy: cached.beforeBuy } : {}),
      resultsDates: resultsDatesFrom(submissions),
    };
    const report = filings.find((f) => carriesNumbers(f.form));
    if (!withNumbers && numbersNeeded(row, report, nowMs)) {
      row.filingsFetchedAt = new Date(nowMs - KEPT_COPY_MS).toISOString();
    } else if (numbersNeeded(row, report, nowMs)) {
      try {
        const facts = await d.sec.companyFacts(cik);
        const numbers = keyNumbersFrom(facts);
        row.keyNumbers = numbers ?? row.keyNumbers;
        // Empty is an answer too: it is not asked for again until the next report.
        row.quarters = numbers ? salesQuartersFrom(facts) : row.quarters ?? [];
        row.stress = numbers ? stressFactsFrom(facts, sicOf(submissions)) : row.stress ?? null;
        row.history = numbers ? historyFrom(facts) : row.history ?? null;
        row.quarterHistory = numbers ? quarterHistoryFrom(facts) : row.quarterHistory ?? null;
        row.checks = numbers ? checkFiguresFrom(facts, row.history) : row.checks ?? null;
        row.beforeBuy = numbers
          ? freePartFrom(facts, financialKind(row.stress?.sic), builderKind(row.stress?.sic))
          : row.beforeBuy ?? null;
        row.numbersAccession = report?.accession ?? null;
        row.numbersFetchedAt = fetchedAt;
      } catch (err) {
        // The filings are still worth keeping. numbersAccession is unchanged, so the next read tries again.
        logInfo("SEC company facts unavailable", {
          ticker,
          status: err instanceof SecError ? err.status : -1,
        });
      }
    }
    await d.store.save(row);
    return { ...found, row, stale: false };
  } catch (err) {
    if (!(err instanceof SecError)) throw err;
    logInfo("SEC filings unavailable", { ticker, status: err.status });
    await d.store.release?.(ticker);
    return { ...found, row: cached, stale: true, ...(err.status === 404 ? { noFile: true } : {}) };
  }
}

// A company that has left the list, from the copy kept here: it was bought, or has a new symbol. The SEC is not asked.
export async function readUnlisted(
  { store, now }: Pick<CompanyDeps, "store" | "now">,
  ticker: string,
): Promise<Extract<CompanyResult, { kind: "found" }> | undefined> {
  const known = await store.unlisted?.(ticker);
  if (!known) return undefined;
  const { name, exchange, since } = known;
  const kept = await store.get(ticker);
  // Figures from before the correction are not handed out, and these are never read again.
  const row: CompanySecRow | undefined = kept && isBeforeFix(kept, now().getTime())
    ? {
      ...kept,
      keyNumbers: null,
      quarters: undefined,
      stress: undefined,
      history: undefined,
      quarterHistory: undefined,
      checks: undefined,
      beforeBuy: undefined,
    }
    : kept;
  return { kind: "found", name, exchange, row, stale: false, unlistedSince: since };
}

// When the company's newest yearly or quarterly report reached the SEC, so an older Deep Dive is not handed out as the
// newest. Reads the filings only, never the large numbers file, and stores nothing. The SEC does not answer in time:
// what the stored copy says. undefined: not known.
export async function newestReportFiledAt(
  d: CompanyDeps,
  ticker: string,
  maxAgeMs = 3600_000,
  timeoutMs = 6_000,
): Promise<string | undefined> {
  const newest = (filings: CompanyFiling[]) => filings.find((f) => isPeriodic(f.form))?.accepted_at;
  const cached = await d.store.get(ticker);
  if (cached && d.now().getTime() - Date.parse(cached.filingsFetchedAt) < maxAgeMs) {
    return newest(cached.filings);
  }
  const cik = cik10((await d.store.company(ticker))?.cik ?? cached?.cik);
  if (!cik) return cached && newest(cached.filings);
  let timer: number | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SecError(0)), timeoutMs);
  });
  try {
    return newest(filingsFrom(await Promise.race([d.sec.submissions(cik), late]), cik));
  } catch (err) {
    if (!(err instanceof SecError)) throw err;
    logInfo("SEC filings unavailable", { ticker, status: err.status });
    return cached && newest(cached.filings);
  } finally {
    clearTimeout(timer);
  }
}

// The numbers were read since the company's newest report. False: a year or a quarter can be missing in this copy.
export function numbersRead(row: CompanySecRow): boolean {
  const report = row.filings.find((f) => carriesNumbers(f.form));
  if (report && report.accession !== row.numbersAccession) return false;
  return !row.keyNumbers || (row.history !== undefined && row.quarterHistory !== undefined);
}

// The company has published a yearly or quarterly report whose numbers are not in the SEC's file yet.
export function numbersBehind(row: Pick<CompanySecRow, "filings" | "checks">): boolean {
  const have = row.checks?.period_end;
  return !!have &&
    row.filings.some((f) =>
      isPeriodic(f.form) && f.period_end !== null &&
      // A period that ends after its report was filed is a slip.
      f.period_end <= f.accepted_at.slice(0, 10) &&
      Date.parse(f.period_end) - Date.parse(have) > 10 * 24 * 3600_000
    );
}

export function isBeforeFix(row: Pick<CompanySecRow, "numbersFetchedAt">, nowMs: number): boolean {
  const fixed = Date.parse(FIGURES_FIXED_AT);
  return nowMs >= fixed && !!row.numbersFetchedAt && Date.parse(row.numbersFetchedAt) < fixed;
}

function numbersNeeded(
  row: CompanySecRow,
  report: { accession: string; accepted_at: string } | undefined,
  nowMs: number,
): boolean {
  if (!row.numbersFetchedAt || isBeforeFix(row, nowMs)) return true;
  const isOlderCopy = !row.quarters || row.stress === undefined || row.history === undefined ||
    row.quarterHistory === undefined || row.checks === undefined || row.beforeBuy === undefined;
  if (row.keyNumbers && isOlderCopy) return true;
  // Read before its older reports were known to stand under another number.
  if (!row.keyNumbers && numberBefore(row.cik)) return true;
  if (!report) return false;
  if (report.accession !== row.numbersAccession) return true;
  const age = nowMs - Date.parse(report.accepted_at);
  if (numbersBehind(row) && age < NUMBERS_LATE_MS) {
    return nowMs - Date.parse(row.numbersFetchedAt) >= NUMBERS_SETTLE_MS;
  }
  // Read within a day of the report: read once more after that day.
  const settled = Date.parse(report.accepted_at) + NUMBERS_SETTLE_MS;
  return Date.parse(row.numbersFetchedAt) < settled && nowMs >= settled;
}

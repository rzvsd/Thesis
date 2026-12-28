// GET /v1/today: everything the Today page shows for one user, in one answer.
import { type CompanyDeps, readCompany } from "../sec/company.ts";
import { type CompanyFiling, isAlertWorthy, isPeriodic } from "../sec/filings.ts";
import type { KeyNumbers } from "../sec/key_numbers.ts";
import { type NextResults, nextResults } from "../sec/results_dates.ts";
import type { CompanySecRow } from "../sec/store.ts";
import { resultsEvents, sharedEvents, type TodayEvent } from "./calendar.ts";
import { CALENDAR_UNTIL } from "./calendar_data.ts";
import { filingWords, type NewsKind, plainName } from "./company_words.ts";
import { type HeldDive, updateOf } from "../what_changed/dives.ts";
import { salesOf, type TodaySales } from "./sales.ts";

const DAY = 86_400_000;
const NEWS_DAYS = 7;
const MAX_NEWS = 5;
export const MAX_COMPANIES = 30;
// The SEC's numbers file is megabytes: one part of the list per call, and the app calls again for the next part.
export const PART_SIZE = 4;

export interface TodayNews {
  kind: NewsKind;
  did: string;
  accepted_at: string;
  url: string;
}

export interface TodayCompany {
  ticker: string;
  name: string;
  // Not read yet: it comes with a later part.
  pending: boolean;
  // The SEC could not be read just now: this is the older copy, or nothing yet.
  stale: boolean;
  news: TodayNews[];
  last_results: string | null;
  // The filing that announced them.
  results_url: string | null;
  next_results: NextResults | null;
  key_numbers: KeyNumbers | null;
  // null: it gives no total sales by quarter.
  sales: TodaySales | null;
  // A report that is newer than the person's last Deep Dive on the company, and how many things changed since
  // (DECISIONS D35). null: there is none. `changes` null: that cannot be said.
  newer_report: { period: string; changes: number | null } | null;
}

export interface TodayAnswer {
  as_of: string;
  calendar_until: string;
  // Companies of a later part are due to be read again: call with ?part= this number. null: all done.
  next_part: number | null;
  companies: TodayCompany[];
  events: TodayEvent[];
}

export interface TodayDeps extends CompanyDeps {
  followed(userId: string): Promise<string[]>;
  maxAgeMs: number;
  // Every Deep Dive the person has.
  heldDives(userId: string): Promise<HeldDive[]>;
}

export async function buildToday(d: TodayDeps, userId: string, part = 0): Promise<TodayAnswer> {
  const now = d.now();
  const [followed, dives] = await Promise.all([d.followed(userId), d.heldDives(userId)]);
  const tickers = followed.slice(0, MAX_COMPANIES);
  const held = await Promise.all(tickers.map((ticker) => d.store.get(ticker)));
  const isDue = (row?: CompanySecRow) =>
    !row?.resultsDates || now.getTime() - Date.parse(row.filingsFetchedAt) >= d.maxAgeMs;
  const partOf = (i: number) => Math.floor(i / PART_SIZE);
  // Parts go by place in the list, so a company the SEC cannot give never keeps the others waiting.
  const later = tickers.map((_, i) => i).filter((i) => partOf(i) > part && isDue(held[i]));
  const nextPart = later.length > 0 ? partOf(later[0]) : null;

  const names = new Map<string, string>();
  const stale = new Set<string>();
  await Promise.all(tickers.map(async (ticker, i) => {
    if (partOf(i) === part && isDue(held[i])) {
      const read = await readCompany(d, ticker, d.maxAgeMs);
      if (read.kind === "found") {
        names.set(ticker, read.name);
        held[i] = read.row ?? held[i];
        if (read.stale) stale.add(ticker);
      }
      return;
    }
    const known = held[i] ? undefined : await d.store.company(ticker);
    if (!held[i]) names.set(ticker, known?.name ?? ticker);
    // An earlier part that is still due could not be read a moment ago. The app keeps only the last answer, so this
    // one says it again. A company without an SEC number is never read, so it is never stale.
    if (partOf(i) < part && isDue(held[i]) && (held[i]?.cik ?? known?.cik)) stale.add(ticker);
  }));

  const since = new Date(now.getTime() - NEWS_DAYS * DAY).toISOString();
  const events = sharedEvents(now);
  const companies = tickers.map((ticker, i): TodayCompany => {
    const row = held[i];
    const name = plainName(ticker, row?.companyName ?? names.get(ticker) ?? ticker);
    if (row) events.push(...resultsEvents(name, row, now));
    const dates = row?.resultsDates ?? [];
    return {
      ticker,
      name,
      pending: partOf(i) > part && !row?.resultsDates,
      stale: stale.has(ticker),
      news: (row?.filings ?? []).filter((f) => isNews(f) && f.accepted_at >= since).slice(0, MAX_NEWS)
        .map((f) => ({ ...filingWords(f), accepted_at: f.accepted_at, url: f.url })),
      last_results: dates[0] ?? null,
      results_url: resultsUrl(row?.filings ?? [], dates[0]),
      next_results: nextResults(ticker, dates, now),
      key_numbers: row ? honestNumbers(row) : null,
      sales: salesOf(row),
      newer_report: row ? newerReport(dives.filter((dive) => dive.ticker === ticker), row) : null,
    };
  });
  events.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return {
    as_of: now.toISOString(),
    calendar_until: CALENDAR_UNTIL,
    next_part: nextPart,
    companies,
    events,
  };
}

function newerReport(dives: HeldDive[], row: CompanySecRow): TodayCompany["newer_report"] {
  const update = dives.length ? updateOf(dives, row) : null;
  // Two that they have already are no news.
  if (!update || update.after.report_id !== null) return null;
  return { period: update.after.period, changes: update.changes?.length ?? null };
}

// A company in the US reports its sales every quarter. When none of them could be its total (a bank tags only its fees),
// the sales of its years are not a total either: a gap is better.
function honestNumbers(row: CompanySecRow): KeyNumbers | null {
  const numbers = row.keyNumbers;
  const reportsInTheUs = row.filings.some((f) => /^(10-[KQ]|8-K)/.test(f.form));
  if (!numbers || row.quarters?.length !== 0 || !reportsInTheUs) return numbers;
  return {
    ...numbers,
    years: numbers.years.map((y) => ({ ...y, revenue: null })),
    quarter: numbers.quarter && { ...numbers.quarter, revenue: null, revenue_year_ago: null },
  };
}

const isNews = (f: CompanyFiling) => isAlertWorthy(f) || f.form === "6-K";

// The announcement and the report can arrive in the same second: the announcement first. A company that announces
// nothing apart from its report has the report here.
function resultsUrl(filings: CompanyFiling[], at: string | undefined): string | null {
  const then = filings.filter((f) => f.accepted_at === at);
  const found = then.find((f) => filingWords(f).kind === "results") ?? then.find((f) => f.form === "8-K") ??
    then.find((f) => isPeriodic(f.form));
  return found?.url ?? null;
}

// GET /v1/today: everything the Today page shows for one user, in one answer.
import { type CompanyDeps, readCompany } from "../sec/company.ts";
import { type CompanyFiling, isAlertWorthy } from "../sec/filings.ts";
import type { KeyNumbers } from "../sec/key_numbers.ts";
import { type NextResults, nextResults } from "../sec/results_dates.ts";
import type { CompanySecRow } from "../sec/store.ts";
import { resultsEvents, sharedEvents, type TodayEvent } from "./calendar.ts";
import { CALENDAR_UNTIL } from "./calendar_data.ts";
import { filingWords, type NewsKind, plainName } from "./company_words.ts";

const DAY = 86_400_000;
const NEWS_DAYS = 7;
const MAX_NEWS = 5;
export const MAX_COMPANIES = 30;
// The SEC's numbers file is megabytes: a few companies per call, and the app calls again for the rest.
export const READS_PER_CALL = 4;

export interface TodayNews {
  kind: NewsKind;
  did: string;
  accepted_at: string;
  url: string;
}

export interface TodayCompany {
  ticker: string;
  name: string;
  // Not read yet: ask again.
  pending: boolean;
  news: TodayNews[];
  last_results: string | null;
  next_results: NextResults | null;
  key_numbers: KeyNumbers | null;
}

export interface TodayAnswer {
  as_of: string;
  calendar_until: string;
  more: boolean;
  companies: TodayCompany[];
  events: TodayEvent[];
}

export interface TodayDeps extends CompanyDeps {
  followed(userId: string): Promise<string[]>;
  maxAgeMs: number;
}

export async function buildToday(d: TodayDeps, userId: string): Promise<TodayAnswer> {
  const now = d.now();
  const tickers = (await d.followed(userId)).slice(0, MAX_COMPANIES);
  const held = await Promise.all(tickers.map((ticker) => d.store.get(ticker)));
  const age = (row?: CompanySecRow) => row ? now.getTime() - Date.parse(row.filingsFetchedAt) : Infinity;
  const due = tickers.map((ticker, i) => ({
    ticker,
    i,
    age: held[i]?.resultsDates ? age(held[i]) : Infinity,
  }))
    .filter((t) => t.age >= d.maxAgeMs)
    .sort((a, b) => b.age - a.age);

  // Known names for companies the SEC could not give, or that wait for the next call.
  const names = new Map<string, string>();
  const waiting = new Set<string>();
  await Promise.all(due.map(async ({ ticker, i }, order) => {
    if (order < READS_PER_CALL) {
      const read = await readCompany(d, ticker, d.maxAgeMs);
      if (read.kind === "unknown") return;
      names.set(ticker, read.name);
      held[i] = read.row ?? held[i];
      return;
    }
    if (held[i]?.resultsDates) return;
    waiting.add(ticker);
    if (!held[i]) names.set(ticker, (await d.store.company(ticker))?.name ?? ticker);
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
      pending: waiting.has(ticker),
      news: (row?.filings ?? []).filter((f) => isNews(f) && f.accepted_at >= since).slice(0, MAX_NEWS)
        .map((f) => ({ ...filingWords(f), accepted_at: f.accepted_at, url: f.url })),
      last_results: dates[0] ?? null,
      next_results: nextResults(ticker, dates, now),
      key_numbers: row?.keyNumbers ?? null,
    };
  });
  events.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return {
    as_of: now.toISOString(),
    calendar_until: CALENDAR_UNTIL,
    more: waiting.size > 0,
    companies,
    events,
  };
}

const isNews = (f: CompanyFiling) => isAlertWorthy(f) || f.form === "6-K";

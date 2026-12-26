// "Boss trades" of a company for the last twelve months. Reads the reports the shared copy does not have yet, a few per
// call: the app asks again while `reading` is true. The SEC allows ten requests a second for everything Thesis does.
import { env } from "../../_shared/env.ts";
import { logInfo } from "../../_shared/log.ts";
import { cik10, type SecClient, SecError, secUserAgent } from "./client.ts";
import {
  type InsiderFiling,
  insiderFilings,
  type InsiderTrade,
  insiderTrades,
  readablePage,
} from "./insider_form.ts";
import type { InsiderStore } from "./insider_store.ts";

export interface InsiderReport extends InsiderFiling {
  // Empty when the report holds no purchase or sale: kept, so it is not read again.
  trades: InsiderTrade[];
}

export interface InsiderDeps {
  store: InsiderStore;
  company(ticker: string): Promise<{ name: string; cik?: string } | undefined>;
  submissions: SecClient["submissions"];
  // The text of a report on sec.gov; null: it is not there.
  report(url: string): Promise<string | null>;
  now(): Date;
  pause(ms: number): Promise<void>;
}

export interface InsiderGroup {
  job: string;
  side: "bought" | "sold";
  // Days with a trade, counted per report.
  times: number;
  shares: number;
  // Dollars; null when a trade gave no price.
  value: number | null;
  planned_times: number;
  last_on: string;
  url: string;
}

export interface InsiderSummary {
  from: string;
  bought_times: number;
  sold_times: number;
  groups: InsiderGroup[];
}

export interface InsiderAnswer extends InsiderSummary {
  // More reports are waiting: ask again.
  reading: boolean;
  // Only the newest reports are counted: the company has more than Thesis reads.
  partial: boolean;
  sec_unavailable: boolean;
}

export const MAX_REPORTS = 240;
export const REPORTS_PER_CALL = 24;
const AT_ONCE = 4;
// Four requests, then this pause: at most about seven a second.
const PAUSE_MS = 600;
const REFRESH_MS = 6 * 3600_000;
const TIME_BUDGET_MS = 15_000;
const REPORT_TIMEOUT_MS = 8_000;
// A price this many times above or below the company's usual one is a mistake in the report.
const ODD_PRICE = 20;

// One switch takes the section out everywhere: the api secret BOSS_TRADES=off. It is also off while SEC_USER_AGENT
// has no contact address: sec.gov then refuses the reports.
export function insiderTradesOn(): boolean {
  return env("BOSS_TRADES")?.trim().toLowerCase() !== "off" &&
    /\S+@\S+\.\S+/.test(env("SEC_USER_AGENT") ?? "");
}

export async function fetchReport(
  url: string,
  fetchFn: (url: string, init: RequestInit) => Promise<Response> = (u, init) => fetch(u, init),
): Promise<string | null> {
  try {
    const res = await fetchFn(url, {
      headers: { "user-agent": secUserAgent() },
      signal: AbortSignal.timeout(REPORT_TIMEOUT_MS),
    });
    if (res.ok) return await res.text();
    await res.body?.cancel();
    if (res.status === 404) return null;
    throw new SecError(res.status);
  } catch (err) {
    throw err instanceof SecError ? err : new SecError(0);
  }
}

const day = (date: Date) => date.toISOString().slice(0, 10);

export function yearBefore(now: Date): string {
  const from = new Date(now);
  from.setUTCFullYear(from.getUTCFullYear() - 1);
  return day(from);
}

// undefined: not a company Thesis knows.
export async function readInsiders(d: InsiderDeps, ticker: string): Promise<InsiderAnswer | undefined> {
  const known = await d.company(ticker);
  if (!known) return undefined;
  const now = d.now();
  const from = yearBefore(now);
  const cik = cik10(known.cik);
  const answer = (reports: InsiderReport[], more: Partial<InsiderAnswer> = {}): InsiderAnswer => ({
    ...summarize(reports, from, day(now)),
    reading: false,
    partial: false,
    sec_unavailable: false,
    ...more,
  });
  if (!cik) return answer([]);

  const cached = await d.store.get(cik);
  const kept = (cached?.reports ?? []).filter((r) => r.filed >= from);
  if (cached?.complete && now.getTime() - Date.parse(cached.checkedAt) < REFRESH_MS) {
    return answer(kept, { partial: cached.partial });
  }

  let listed: InsiderFiling[];
  try {
    listed = insiderFilings(await d.submissions(cik), cik, from);
  } catch (err) {
    if (!(err instanceof SecError)) throw err;
    logInfo("SEC filings unavailable", { ticker, status: err.status });
    return answer(kept, { partial: cached?.partial ?? false, sec_unavailable: true });
  }
  const partial = listed.length > MAX_REPORTS;
  const wanted = listed.slice(0, MAX_REPORTS);
  const have = new Set(kept.map((r) => r.accession));
  const missing = wanted.filter((f) => !have.has(f.accession));
  const { read, failed } = await readReports(d, cik, missing.slice(0, REPORTS_PER_CALL));

  const reports = [...kept, ...read].sort((a, b) => b.filed.localeCompare(a.filed));
  const complete = read.length === missing.length;
  await d.store.save({ cik, reports, complete, partial, checkedAt: now.toISOString() });
  if (failed !== undefined) logInfo("SEC reports unavailable", { ticker, status: failed });
  // After a failure the app does not ask again at once: the SEC is down or refusing.
  return answer(reports, {
    reading: !complete && failed === undefined,
    partial,
    sec_unavailable: failed !== undefined,
  });
}

// What was read before the first failure or the end of the time stays read.
async function readReports(
  d: InsiderDeps,
  cik: string,
  filings: InsiderFiling[],
): Promise<{ read: InsiderReport[]; failed?: number }> {
  const read: InsiderReport[] = [];
  const started = d.now().getTime();
  for (let i = 0; i < filings.length; i += AT_ONCE) {
    if (i > 0) await d.pause(PAUSE_MS);
    if (d.now().getTime() - started > TIME_BUDGET_MS) break;
    const results = await Promise.allSettled(
      filings.slice(i, i + AT_ONCE).map(async (filing) => {
        const xml = await d.report(filing.url);
        return { ...filing, trades: xml === null ? [] : insiderTrades(xml, cik) };
      }),
    );
    let failed: number | undefined;
    for (const result of results) {
      if (result.status === "fulfilled") read.push(result.value);
      else if (result.reason instanceof SecError) failed = result.reason.status;
      else throw result.reason;
    }
    if (failed !== undefined) return { read, failed };
  }
  return { read };
}

function median(values: number[]): number | undefined {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

// By job: purchases first, then the largest amounts. Trades from before `from` (reported late) are left out.
export function summarize(reports: InsiderReport[], from: string, today: string): InsiderSummary {
  const rows = reports.flatMap((report) =>
    report.trades.filter((t) => t.on >= from && t.on <= today).map((trade) => ({ report, trade }))
  );
  const usual = median(rows.flatMap(({ trade }) => trade.price ?? []));
  const priceOf = ({ price }: InsiderTrade) =>
    price === null || usual === undefined || price > usual * ODD_PRICE || price < usual / ODD_PRICE
      ? null
      : price;

  const groups = new Map<string, InsiderGroup & { days: Set<string>; plannedDays: Set<string> }>();
  for (const { report, trade } of rows) {
    const key = `${trade.side} ${trade.job}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        job: trade.job,
        side: trade.side,
        times: 0,
        shares: 0,
        value: 0,
        planned_times: 0,
        last_on: "",
        url: "",
        days: new Set(),
        plannedDays: new Set(),
      };
      groups.set(key, group);
    }
    const price = priceOf(trade);
    const time = `${report.accession} ${trade.on}`;
    group.days.add(time);
    if (trade.planned) group.plannedDays.add(time);
    group.shares += trade.shares;
    group.value = group.value === null || price === null ? null : group.value + trade.shares * price;
    if (trade.on > group.last_on) {
      group.last_on = trade.on;
      group.url = readablePage(report.url);
    }
  }
  const done = [...groups.values()].map(({ days, plannedDays, ...group }): InsiderGroup => ({
    ...group,
    times: days.size,
    planned_times: plannedDays.size,
    shares: Math.round(group.shares),
    value: group.value === null ? null : Math.round(group.value),
  })).sort((a, b) =>
    a.side.localeCompare(b.side) || (b.value ?? 0) - (a.value ?? 0) || b.shares - a.shares ||
    a.job.localeCompare(b.job)
  );
  const times = (side: InsiderGroup["side"]) =>
    done.filter((g) => g.side === side).reduce((sum, g) => sum + g.times, 0);
  return { from, bought_times: times("bought"), sold_times: times("sold"), groups: done };
}

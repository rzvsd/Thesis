// When a company publishes its results, from the filings it already made. No free official source lists future dates,
// so the next one is expected 52 weeks after the same quarter last year, and always marked as expected.

const DAY = 86_400_000;
const MAX_DATES = 6;
// A yearly report can follow the results by weeks (banks: up to seven).
const REPORT_LAG_DAYS = 75;
// Two results of one company are about 91 days apart.
const MIN_GAP_DAYS = 60;
const MAX_GAP_DAYS = 130;
const YEAR_DAYS = 364;
const QUARTER_DAYS = 91;

// The days a company has announced itself, for the few large ones checked by hand.
const CONFIRMED: Record<string, string[]> = {
  JPM: ["2027-01-14"],
};

interface Recent {
  form?: unknown[];
  items?: unknown[];
  acceptanceDateTime?: unknown[];
}

// Newest first, ISO times. A results announcement is an 8-K with item 2.02; the last one before a quarterly or yearly
// report is that report's (some companies also use 2.02 for early sales figures).
export function resultsDatesFrom(submissions: unknown): string[] {
  const recent = (submissions as { filings?: { recent?: Recent } } | null)?.filings?.recent;
  if (!recent || !Array.isArray(recent.form)) return [];
  const announcements: number[] = [];
  const reports: number[] = [];
  recent.form.forEach((form, i) => {
    const at = Date.parse(String(recent.acceptanceDateTime?.[i] ?? ""));
    if (!Number.isFinite(at)) return;
    if (form === "10-Q" || form === "10-K") reports.push(at);
    if (form === "8-K" && String(recent.items?.[i] ?? "").split(",").some((x) => x.trim() === "2.02")) {
      announcements.push(at);
    }
  });
  announcements.sort((a, b) => a - b);
  reports.sort((a, b) => a - b);

  const out: number[] = [];
  reports.forEach((report, i) => {
    const from = Math.max(report - REPORT_LAG_DAYS * DAY, reports[i - 1] ?? 0);
    const own = announcements.filter((a) => a > from && a <= report + DAY);
    out.push(own.length > 0 ? own[own.length - 1] : report);
  });
  // Results are out, their report is not yet.
  const last = out[out.length - 1] ?? 0;
  const newer = announcements.filter((a) => a > last + MIN_GAP_DAYS * DAY);
  if (newer.length > 0) out.push(newer[newer.length - 1]);
  return out.reverse().slice(0, MAX_DATES).map((ms) => new Date(ms).toISOString());
}

export interface NextResults {
  date: string; // YYYY-MM-DD in New York
  confirmed: boolean;
}

export function newYorkDay(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(at);
}

// null: not known, for example a foreign company, or a date that has just passed without results.
export function nextResults(ticker: string, dates: string[], now: Date): NextResults | null {
  const today = newYorkDay(now);
  const newest = dates[0] ? Date.parse(dates[0]) : undefined;
  const newestDay = newest === undefined ? "" : newYorkDay(new Date(newest));
  const announced = (CONFIRMED[ticker] ?? []).find((day) => day >= today && day > newestDay);
  if (announced) return { date: announced, confirmed: true };
  if (newest === undefined) return null;
  const yearLater = dates.map((d) => Date.parse(d) + YEAR_DAYS * DAY)
    .filter((ms) => ms > newest + MIN_GAP_DAYS * DAY && ms < newest + MAX_GAP_DAYS * DAY)
    .sort((a, b) => a - b)[0];
  const date = newYorkDay(new Date(yearLater ?? newest + QUARTER_DAYS * DAY));
  return date >= today ? { date, confirmed: false } : null;
}

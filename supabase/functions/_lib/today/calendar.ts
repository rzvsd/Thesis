// Builds the events of the Today page: the shared calendar plus the results of the companies a user follows.
import type { CompanySecRow } from "../sec/store.ts";
import { newYorkDay, nextResults } from "../sec/results_dates.ts";
import { CALENDAR, type CalendarRow, type EventKind } from "./calendar_data.ts";

const DAY = 86_400_000;
// The app shows this week and the five after it.
const BACK_DAYS = 7;
const AHEAD_DAYS = 45;
const RESULTS_WEIGHT = 0.95;

export interface TodayEvent {
  id: string;
  kind: EventKind | "company";
  start: string;
  end: string | null;
  at: string | null; // the exact moment, when there is one
  short: string;
  title: string;
  text: string;
  confirmed: boolean;
  ticker: string | null;
  figures: CalendarRow["figures"] | null;
  points: CalendarRow["points"] | null;
  weight: number; // 0 to 1: how much it matters
  tag: string | null; // its short name on the picture; null: too small to name there
}

// "2027-01-13" 08:30 in New York as an instant.
export function instantIn(zone: string, date: string, time: string): string {
  const guess = Date.parse(`${date}T${time}:00Z`);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(guess));
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  const wall = Date.parse(
    `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}:00Z`,
  );
  return new Date(guess - (wall - guess)).toISOString();
}

export function calendarWindow(now: Date): { from: string; to: string } {
  return {
    from: newYorkDay(new Date(now.getTime() - BACK_DAYS * DAY)),
    to: newYorkDay(new Date(now.getTime() + AHEAD_DAYS * DAY)),
  };
}

export function sharedEvents(now: Date): TodayEvent[] {
  const { from, to } = calendarWindow(now);
  // The Fed meets for two days and decides at a set time on the second: only that day is on the page.
  const days = (r: CalendarRow) =>
    r.time && r.end ? { start: r.end, end: null } : { start: r.date, end: r.end ?? null };
  return CALENDAR.map((r) => ({ ...r, ...days(r) })).filter((r) =>
    (r.end ?? r.start) >= from && r.start <= to
  ).map((
    r,
  ) => ({
    id: r.id,
    kind: r.kind,
    start: r.start,
    end: r.end,
    at: r.time ? instantIn(r.zone ?? "America/New_York", r.start, r.time) : null,
    short: r.short,
    title: r.title,
    text: r.text,
    confirmed: true,
    ticker: null,
    figures: r.figures ?? null,
    points: r.points ?? null,
    weight: r.weight,
    tag: r.tag ?? null,
  }));
}

// The newest results when they are inside the window, and the next ones.
export function resultsEvents(name: string, row: CompanySecRow, now: Date): TodayEvent[] {
  const { from, to } = calendarWindow(now);
  const dates = row.resultsDates ?? [];
  const base = {
    kind: "company" as const,
    end: null,
    short: `${name} results`,
    title: `${name} results`,
    ticker: row.ticker,
    figures: null,
    points: null,
    weight: RESULTS_WEIGHT,
    tag: name,
  };
  const out: TodayEvent[] = [];
  if (dates[0] && newYorkDay(new Date(dates[0])) >= from) {
    const start = newYorkDay(new Date(dates[0]));
    out.push({
      ...base,
      id: `results:${row.ticker}:${start}`,
      start,
      at: dates[0],
      confirmed: true,
      text: `${name} published its results.`,
    });
  }
  const next = nextResults(row.ticker, dates, now);
  if (next && next.date <= to) {
    out.push({
      ...base,
      // No date in the id: an expected date can move, and a reminder moves with it.
      id: `results:${row.ticker}`,
      start: next.date,
      at: null,
      confirmed: next.confirmed,
      text: next.confirmed
        ? `${name} tells how much it sold and earned in the last three months. The company has confirmed the date.`
        : `${name} tells how much it sold and earned in the last three months. The company has not confirmed the date: we expect it around this day because of last year.`,
    });
  }
  return out;
}

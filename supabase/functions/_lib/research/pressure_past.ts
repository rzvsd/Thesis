// The days of Market pressure in one line: the built-in past (pressure_history.ts) and after its last day the stored
// rows. The built-in days are scored by the same engine as today's, so a chart over years compares like with like.
import { type FearGreedSnapshot, pressureDaySnapshot, toAppMacroStress } from "./macro_stress.ts";
import type { PressureDay } from "./pressure.ts";

/** A built-in day, scored only when it is asked for, or a stored row. */
export type Day = { market_date: string; built?: PressureDay; stored?: FearGreedSnapshot };

export const dayOf = (day: Day): FearGreedSnapshot => day.stored ?? pressureDaySnapshot(day.built!);

/** Oldest first. A stored row counts only after the last built-in day: earlier ones came from the first engine. */
export function pastDays(past: PressureDay[], stored: FearGreedSnapshot[]): Day[] {
  const end = past.at(-1)?.date ?? "";
  return [
    ...past.map((built) => ({ market_date: built.date, built })),
    ...stored.filter((row) => row.market_date > end).map((row) => ({
      market_date: row.market_date,
      stored: row,
    })),
  ];
}

const DAY_MS = 86_400_000;
const DAILY_UP_TO = 90;
const WEEKLY_UP_TO = 400;

const week = (date: string) => Math.floor((Date.parse(date) / DAY_MS + 3) / 7);

/**
 * What the chart gets for a number of days: every day up to 90, one a week for a year, one a month for longer. The
 * long ones leave out the sentences of each day: 240 months with them would be more than a megabyte.
 */
export function pressureSeries(days: Day[], count: number) {
  if (count <= DAILY_UP_TO) return days.slice(-count).map((day) => toAppMacroStress(dayOf(day)));
  const newest = days.at(-1);
  if (!newest) return [];
  const from = new Date(Date.parse(newest.market_date) - count * DAY_MS).toISOString().slice(0, 10);
  const step = (day: Day) => count <= WEEKLY_UP_TO ? week(day.market_date) : day.market_date.slice(0, 7);
  const inside = days.filter((day) => day.market_date >= from);
  return inside
    .filter((day, i) => i === inside.length - 1 || step(day) !== step(inside[i + 1]))
    .map((day) => {
      const { id, market_date, as_of, calculated_at, score, label, sub_scores } = toAppMacroStress(
        dayOf(day),
      );
      return {
        id,
        market_date,
        as_of,
        calculated_at,
        score,
        label,
        sub_scores: sub_scores.map((
          { input_name, provider, available, weight, normalized_score, raw_value },
        ) => ({
          input_name,
          provider,
          available,
          weight,
          normalized_score,
          raw_value,
        })),
      };
    });
}

interface PastPoint {
  market_date: string;
  score: number;
}

// The built-in days never change, so each is scored once.
const scored = new WeakMap<PressureDay, number>();

function scoreOf(day: Day): number | null {
  const known = day.built && scored.get(day.built);
  if (known !== undefined) return known;
  const score = toAppMacroStress(dayOf(day)).score;
  if (day.built && score !== null) scored.set(day.built, score);
  return score;
}

/** Where the newest of the days stands among the ones before it; undefined without a past or without a score that day. */
export function pastOf(days: Day[]) {
  const today = days.at(-1);
  const now = today ? scoreOf(today) : null;
  const points = days.slice(0, -1).flatMap((day): PastPoint[] => {
    const score = scoreOf(day);
    return score === null ? [] : [{ market_date: day.market_date, score }];
  });
  if (!today || now === null || points.length === 0) return undefined;
  // One day a week, so the years with every day do not count five times.
  const weeks = points.filter((p, i) =>
    i === points.length - 1 || week(p.market_date) !== week(points[i + 1].market_date)
  );
  const yearAgo = `${Number(today.market_date.slice(0, 4)) - 1}${today.market_date.slice(4)}`;
  const best = (better: (a: number, b: number) => boolean) =>
    points.reduce((found, point) => better(point.score, found.score) ? point : found);
  return {
    since: points[0].market_date,
    higher_than: Math.round(weeks.filter((point) => point.score < now).length / weeks.length * 100),
    year_ago: points.filter((point) => point.market_date <= yearAgo).at(-1),
    highest: best((a, b) => a > b),
    lowest: best((a, b) => a < b),
  };
}

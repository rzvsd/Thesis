// A check: a line the person sets for a company. What is a valid one, and whether it holds.
import type { CheckFigures, Metric, MetricFigure } from "./metrics.ts";
import { METRICS, notReported, unitOf } from "./metrics.ts";

export interface Check {
  id: string;
  metric: Metric;
  direction: "above" | "below";
  // Percent, or millions of the company's currency.
  limit: number;
}
export type Status = "holds" | "broken" | "not_reported";
export type CheckResult = Check & { status: Status } & Omit<MetricFigure, "metric">;

export const MAX_CHECKS = 5;
const MAX_LIMIT = { percent: 1000, money: 10_000_000_000 };

// The checks of a request, or what is wrong with them. An id the person already has on this company stays; any other
// one is replaced, so nobody picks ids.
export function parseChecks(
  raw: unknown,
  saved: Check[],
  newId: () => string = () => crypto.randomUUID(),
): Check[] | string {
  if (!Array.isArray(raw)) return "checks must be a list.";
  if (raw.length > MAX_CHECKS) return `At most ${MAX_CHECKS} checks per company.`;
  const free = new Set(saved.map((check) => check.id));
  const seen = new Set<string>();
  const out: Check[] = [];
  for (const item of raw) {
    const { id, metric, direction, limit } = (item ?? {}) as Partial<Record<keyof Check, unknown>>;
    if (!METRICS.includes(metric as Metric)) return `metric must be one of ${METRICS.join(", ")}.`;
    if (direction !== "above" && direction !== "below") return "direction must be above or below.";
    const max = MAX_LIMIT[unitOf(metric as Metric)];
    if (typeof limit !== "number" || !Number.isFinite(limit) || Math.abs(limit) > max) {
      return `limit must be a number from -${max} to ${max}.`;
    }
    if (seen.has(`${metric} ${direction}`)) return "The same check is in the list twice.";
    seen.add(`${metric} ${direction}`);
    const kept = typeof id === "string" && free.delete(id);
    out.push({ id: kept ? id : newId(), metric: metric as Metric, direction, limit });
  }
  return out;
}

// Exactly on the limit holds both ways ("stays at or above"). Compared as the person sees the number, rounded.
export function evaluate(checks: Check[], figures: CheckFigures | null | undefined): CheckResult[] {
  return checks.map(({ id, metric, direction, limit }) => {
    const { metric: _, ...now } = figures?.metrics.find((m) => m.metric === metric) ?? notReported(metric);
    const status = now.value === null
      ? "not_reported"
      : holds(direction, limit, now.value)
      ? "holds"
      : "broken";
    return { id, metric, direction, limit, status, ...now };
  });
}

export const holds = (direction: Check["direction"], limit: number, value: number): boolean =>
  direction === "above" ? value >= limit : value <= limit;

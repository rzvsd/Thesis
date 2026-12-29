// Copy of apps/dexter-worker/src/fact-pack/currency.ts, kept the same by its tests/fact-pack/copy.test.ts. Change that file, then copy it here.
// Which currency a company is read in.
import type { XbrlFact } from "./companyfacts.ts";

export const DAY_MS = 86_400_000;

export function days(start: string, end: string): number {
  return (Date.parse(end) - Date.parse(start)) / DAY_MS;
}

/** The money unit of the latest annual period: the one most anchor facts of that period use, so a filer that
 *  switched currency is read in the one it reports in now. A tie there (a filer that also tags a convenience
 *  translation of the current year, often in USD) goes to the unit the latest reports use for their comparative
 *  years too, then to the unit with the most facts overall, then to USD. */
export function pickCurrency(facts: Array<{ unit: string; fact: XbrlFact }>): string {
  let latest = "";
  for (const { fact } of facts) if (fact.end > latest) latest = fact.end;
  const inLatest = new Map<string, number>();
  const latestReports = new Set<string>();
  for (const { unit, fact } of facts) {
    if (days(fact.end, latest) >= 20) continue;
    inLatest.set(unit, (inLatest.get(unit) ?? 0) + 1);
    latestReports.add(fact.accn);
  }
  const inReports = new Map<string, number>();
  const overall = new Map<string, number>();
  for (const { unit, fact } of facts) {
    overall.set(unit, (overall.get(unit) ?? 0) + 1);
    if (latestReports.has(fact.accn)) inReports.set(unit, (inReports.get(unit) ?? 0) + 1);
  }
  const score = (unit: string) => [inLatest.get(unit) ?? 0, inReports.get(unit) ?? 0, overall.get(unit) ?? 0];
  let best = "USD";
  for (const unit of inLatest.keys()) {
    const a = score(unit);
    const b = score(best);
    const k = a.findIndex((value, n) => value !== b[n]);
    if (k >= 0 && a[k]! > b[k]!) best = unit;
  }
  return best;
}

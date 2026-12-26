// The company's results a Deep Dive is about: "2025-FY" for a year, "2026-Q2" for a quarter, both in the company's own
// fiscal years. A report's fingerprint (TICKER|SCHEMA|PERIOD, _lib/jobs/service.ts) holds it.

const PERIOD_RE = /^(\d{4})-(FY|Q[1-4])$/;

export function parsePeriod(value: unknown): string | undefined {
  const text = typeof value === "string" ? value.trim().toUpperCase() : "";
  return PERIOD_RE.test(text) ? text : undefined;
}

// Undefined for a report without a fingerprint (test data) or whose period was not known.
export function periodOfFingerprint(fingerprint: string | undefined): string | undefined {
  return parsePeriod(fingerprint?.split("|")[2]);
}

// When a period ended, to put periods of one company in order. A year ends with its fourth quarter.
function rank(period: unknown): number | undefined {
  const label = parsePeriod(period);
  if (!label) return undefined;
  const part = label.slice(5);
  return Number(label.slice(0, 4)) * 4 + (part === "FY" ? 4 : Number(part[1]));
}

// Below 0: `a` ended before `b`. 0: at the same time (2025-FY and 2025-Q4). Undefined when either is not known.
export function comparePeriods(a: unknown, b: unknown): number | undefined {
  const [first, second] = [rank(a), rank(b)];
  return first === undefined || second === undefined ? undefined : first - second;
}

// "2025" or "Q2 2026", for a sentence.
export function periodName(period: string): string {
  const [year, part] = period.split("-");
  return part === "FY" ? year : `${part} ${year}`;
}

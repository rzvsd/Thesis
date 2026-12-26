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

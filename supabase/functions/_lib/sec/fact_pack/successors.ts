// Copy of apps/dexter-worker/src/fact-pack/successors.ts, kept the same by its tests/fact-pack/copy.test.ts. Change that file, then copy it here.
// Companies that put a new holding company on top of themselves and file under its number (CIK) at the SEC since then.
// The new file starts empty: every report from before stands under the old number. Both files are read as one.
// How to see a new case: a large company without yearly numbers, with an 8-K12B in its list of filings.
import type { CompanyFactsJson } from "./companyfacts.ts";

/** The new number, and the one before it. */
const BEFORE: Record<string, string> = {
  "0002115436": "0000034088", // Exxon Mobil, 1 July 2026
  "0002134688": "0000096021", // Sysco, 15 December 2026
};

export const numberBefore = (cik10: string): string | undefined => BEFORE[cik10];

/** The number whose folder at the SEC holds this report: a company's own reports begin with its number. */
export function filerOf(cik10: string, accession: string): string {
  const before = numberBefore(cik10);
  return before && accession.startsWith(`${before}-`) ? before : cik10;
}

interface Submissions {
  filings?: { recent?: Record<string, unknown[]>; files?: unknown[] };
}

/** One list of filings, newest first. Its extra column `cik` says under which number each of them stands. */
export function joinSubmissions<T extends object>(newer: T, older: T, cik10: string): T {
  const recentOf = (json: T) => (json as Submissions).filings?.recent ?? {};
  const [now, then] = [recentOf(newer), recentOf(older)];
  const thenNames = then.accessionNumber ?? [];
  const rows = [
    // The first report after the change is filed for both.
    ...(now.accessionNumber ?? []).flatMap((
      name,
      k,
    ) => (thenNames.includes(name) ? [] : [{ of: now, k, cik: cik10 }])),
    ...thenNames.map((_, k) => ({ of: then, k, cik: numberBefore(cik10) })),
  ];
  const filed = (row: (typeof rows)[number]) => String(row.of.filingDate?.[row.k] ?? "");
  rows.sort((a, b) => filed(b).localeCompare(filed(a)));
  const columns = [...new Set([...Object.keys(now), ...Object.keys(then)])];
  const recent: Record<string, unknown[]> = Object.fromEntries(
    columns.map((name) => [name, rows.map((row) => row.of[name]?.[row.k])]),
  );
  recent.cik = rows.map((row) => row.cik);
  // A young file can lack the industry and the like.
  const known = Object.fromEntries(
    Object.entries(newer).filter(([, value]) => value !== "" && value != null),
  );
  return { ...older, ...known, filings: { recent, files: (older as Submissions).filings?.files ?? [] } } as T;
}

/** All the numbers of both files. */
export function joinFacts(
  newer: CompanyFactsJson | null,
  older: CompanyFactsJson | null,
): CompanyFactsJson | null {
  if (!newer || !older) return newer ?? older;
  const facts: CompanyFactsJson["facts"] = { ...older.facts };
  for (const [taxonomy, concepts] of Object.entries(newer.facts ?? {})) {
    const joined = { ...facts[taxonomy] };
    for (const [name, concept] of Object.entries(concepts)) {
      const units = { ...joined[name]?.units };
      for (const [unit, list] of Object.entries(concept.units)) {
        const known = new Set((units[unit] ?? []).map((fact) => `${fact.accn} ${fact.start} ${fact.end}`));
        const added = list.filter((fact) => !known.has(`${fact.accn} ${fact.start} ${fact.end}`));
        units[unit] = [...(units[unit] ?? []), ...added];
      }
      joined[name] = { ...concept, units };
    }
    facts[taxonomy] = joined;
  }
  return { ...older, ...newer, facts };
}

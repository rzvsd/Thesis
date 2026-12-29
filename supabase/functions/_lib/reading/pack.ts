// Reads the yearly reports behind a Deep Dive (DECISIONS D39): the newest one, and those three and six years before it.
// Each tells about three years, so together they cover up to nine. The caller brings the pages, the words of a page and
// the AI. Never throws.
import type { AnnualFacts, LatestFiling, QuarterFacts } from "../reports/deep_dive_v2/fact_pack.ts";
import { type Business, readBusiness } from "./business.ts";
import type { Review } from "./review.ts";
import { type Ask, type OneTime, readEvents, type Reading } from "./events.ts";

export interface PackReading {
  /** The reports that were read, the newest first. */
  reports: Array<{ accession: string; period_end: string; url: string }>;
  /** The fiscal years these reports tell about, oldest first. In any other year nobody looked for one-time events. */
  years: number[];
  /** Oldest year first. */
  events: OneTime[];
  /** The newest quarterly report, when the Deep Dive rests on one. Its events are of that quarter and of the same one a
   *  year before. Absent when it could not be read. */
  quarter?: { report: { accession: string; period_end: string; url: string }; events: OneTime[] };
  /** What the last reader found against the finished conclusions. Absent when that could not be read to its end. */
  review?: Review;
  /** Null when nothing sure was found about what the company sells. */
  business: Business | null;
}

export interface Reader {
  /** The yearly report as text; undefined or an error when it cannot be opened. */
  textOf: (accession: string) => Promise<{ text: string; url: string } | undefined>;
  ask: Ask;
  onDropped?: (dropped: Reading["dropped"]) => void;
}

/** An event counts from this part of the cash the business usually brings in. */
const MATTERS = 0.05;
const YEARS_IN_A_REPORT = 3;
const REPORTS = 3;

/** The smallest amount that matters to a company with these years. */
export function floorOf(rows: AnnualFacts[]): number {
  const cash = rows.map((row) => Math.abs(row.operating_cash_flow ?? row.net_income ?? 0)).sort((a, b) =>
    a - b
  );
  return Math.max((cash[Math.floor(cash.length / 2)] ?? 0) * MATTERS, 1e6);
}

/** What a reading needs of a fact pack. */
export interface ReadablePack {
  ticker: string;
  entity_name?: string;
  annual: AnnualFacts[];
  quarters?: QuarterFacts[];
  latest_filing?: LatestFiling | null;
}

/** "Duke Energy Corp (DUK)": a report can be of several companies at once, and the reader has to know which one is meant. */
export const nameOf = ({ ticker, entity_name }: ReadablePack): string =>
  entity_name ? `${entity_name} (${ticker})` : ticker;

/** The quarterly report that the Deep Dive rests on: it tells about its quarter and the same one a year before. */
async function readQuarter(
  pack: ReadablePack,
  { textOf, ask, onDropped }: Reader,
): Promise<PackReading["quarter"]> {
  const report = pack.latest_filing;
  const now = pack.quarters?.find((one) => one.label === report?.period_label);
  if (!report || !now || now.fiscal_quarter === 4) return undefined;
  const before = pack.quarters!.find((one) =>
    one.fiscal_year === now.fiscal_year - 1 && one.fiscal_quarter === now.fiscal_quarter
  );
  const page = await textOf(report.accession);
  if (!page) return undefined;
  const quarters = [before, now].flatMap((one) =>
    one ? [{ end: one.period_end, name: one.fiscal_year }] : []
  );
  const reading = await readEvents(
    nameOf(pack),
    page.text,
    quarters,
    Math.max(floorOf(pack.annual.slice(-YEARS_IN_A_REPORT)) / 4, 1e6),
    ask,
    "quarter",
  );
  if (!reading) return undefined;
  onDropped?.(reading.dropped);
  return {
    report: { accession: report.accession, period_end: now.period_end, url: page.url },
    events: reading.events,
  };
}

/** Null when the newest report could not be read to its end: a half reading would look like a company without events. */
export async function readPack(
  pack: ReadablePack,
  reader: Reader,
): Promise<PackReading | null> {
  const { annual } = pack, name = nameOf(pack), { textOf, ask, onDropped } = reader;
  const newest = annual.at(-1);
  const wanted = Array.from(
    { length: REPORTS },
    (_, i) => newest && newest.fiscal_year - i * YEARS_IN_A_REPORT,
  )
    .flatMap((year) => annual.find((row) => row.fiscal_year === year && row.accession) ?? []);
  if (!newest || wanted[0] !== newest) return null;
  const quarterly = readQuarter(pack, reader).catch(() => undefined);
  const read = await Promise.all(wanted.map(async (row) => {
    const rows = annual.filter((one) =>
      one.fiscal_year <= row.fiscal_year && one.fiscal_year > row.fiscal_year - YEARS_IN_A_REPORT
    );
    try {
      const page = await textOf(row.accession!);
      if (!page) return null;
      const years = rows.map((one) => ({ end: one.period_end, name: one.fiscal_year }));
      const [reading, business] = await Promise.all([
        readEvents(name, page.text, years, floorOf(rows), ask),
        row === newest ? readBusiness(name, page.text, ask) : null,
      ]);
      if (!reading) return null;
      onDropped?.(reading.dropped);
      return { row, rows, url: page.url, events: reading.events, business };
    } catch {
      return null;
    }
  }));
  const [first] = read;
  if (!first) return null;
  const done = read.flatMap((one) => one ?? []);
  const quarter = await quarterly;
  return {
    reports: done.map(({ row, url }) => ({ accession: row.accession!, period_end: row.period_end, url })),
    years: done.flatMap(({ rows }) => rows.map((row) => row.fiscal_year)).sort((a, b) => a - b),
    events: done.flatMap(({ events }) => events).sort((a, b) =>
      a.year_end < b.year_end ? -1 : a.year_end > b.year_end ? 1 : b.amount - a.amount
    ),
    ...(quarter ? { quarter } : {}),
    business: first.business,
  };
}

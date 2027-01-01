// Reads the reports behind a Deep Dive (DECISIONS D39, D41): the newest yearly one, for the one-time events of its three
// years, for what the company sells and for its own reasons why the figures moved; and the newest quarterly one, for its
// reasons. The caller brings the pages, the words of a page and the AI. Never throws.
import type { AnnualFacts, LatestFiling, QuarterFacts } from "../reports/deep_dive_v2/fact_pack.ts";
import { type Business, readBusiness } from "./business.ts";
import type { Review } from "./review.ts";
import { type Ask, type OneTime, readEvents, type Reading } from "./events.ts";
import { movedIn, readReasons, type Reason } from "./reasons.ts";

export interface PackReading {
  /** The reports that were read, the newest first. */
  reports: Array<{ accession: string; period_end: string; url: string }>;
  /** The fiscal years these reports tell about, oldest first. In any other year nobody looked for one-time events. */
  years: number[];
  /** Oldest year first. */
  events: OneTime[];
  /** The newest quarterly report, when the Deep Dive rests on one. Absent when it could not be read. Its events are the
   *  one-time events of that quarter and of the same one a year before (`year_end` is the quarter's last day); absent
   *  when nobody could read them to the end. */
  quarter?: { report: { accession: string; period_end: string; url: string }; events?: OneTime[] };
  /** Sentences of these reports that say why a figure moved. A figure without one stands without a reason. */
  reasons: Reason[];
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

/** The quarterly report that the Deep Dive rests on: why its figures moved against the same quarter a year before. */
async function readQuarter(
  pack: ReadablePack,
  { textOf, ask, onDropped }: Reader,
): Promise<{ quarter: PackReading["quarter"]; reasons: Reason[] } | undefined> {
  const report = pack.latest_filing;
  const now = pack.quarters?.find((one) => one.label === report?.period_label);
  if (!report || !now || now.fiscal_quarter === 4) return undefined;
  const given = pack.quarters!.find((one) =>
    one.fiscal_year === now.fiscal_year - 1 && one.fiscal_quarter === now.fiscal_quarter
  );
  // Only what the quarter's own report puts beside the year before is asked about (linked.ts).
  const apart = Array.isArray(now.unlinked) ? now.unlinked : [];
  const before = given && apart.length > 0
    ? Object.fromEntries(Object.entries(given).filter(([name]) => !apart.includes(name))) as typeof given
    : given;
  const page = await textOf(report.accession);
  if (!page) return undefined;
  // A quarter's jump often has one cause that the yearly report cannot name yet (Ingersoll Rand's settlement, 2026).
  const periods = [given, now].flatMap((one) => one ? [{ end: one.period_end, name: one.fiscal_year }] : []);
  const floor = Math.max(floorOf(pack.annual.slice(-YEARS_IN_A_REPORT)) / 4, 1e6);
  const [reasons, reading] = await Promise.all([
    readReasons(nameOf(pack), page.text, movedIn(now, before), ask, "quarter"),
    readEvents(nameOf(pack), page.text, periods, floor, ask, "quarter").catch(() => null),
  ]);
  if (reading) onDropped?.(reading.dropped);
  return {
    quarter: {
      report: { accession: report.accession, period_end: now.period_end, url: page.url },
      ...(reading ? { events: reading.events } : {}),
    },
    reasons: reasons ?? [],
  };
}

/** Null when the newest report could not be read to its end: a half reading would look like a company without events.
 *  Reasons that could not be read are left out: the page then says what moved, and not why. */
export async function readPack(
  pack: ReadablePack,
  reader: Reader,
): Promise<PackReading | null> {
  const { annual } = pack, name = nameOf(pack), { textOf, ask, onDropped } = reader;
  const newest = annual.at(-1);
  if (!newest?.accession) return null;
  const rows = annual.filter((one) => one.fiscal_year > newest.fiscal_year - YEARS_IN_A_REPORT);
  const before = rows.find((one) => one.fiscal_year === newest.fiscal_year - 1);
  const quarterly = readQuarter(pack, reader).catch(() => undefined);
  try {
    const page = await textOf(newest.accession);
    if (!page) return null;
    const years = rows.map((one) => ({ end: one.period_end, name: one.fiscal_year }));
    const [reading, business, reasons] = await Promise.all([
      readEvents(name, page.text, years, floorOf(rows), ask),
      readBusiness(name, page.text, ask),
      readReasons(name, page.text, movedIn(newest, before), ask, "year", newest),
    ]);
    if (!reading) return null;
    onDropped?.(reading.dropped);
    const quarter = await quarterly;
    return {
      reports: [{ accession: newest.accession, period_end: newest.period_end, url: page.url }],
      years: rows.map((one) => one.fiscal_year),
      events: [...reading.events].sort((a, b) =>
        a.year_end < b.year_end ? -1 : a.year_end > b.year_end ? 1 : b.amount - a.amount
      ),
      ...(quarter?.quarter ? { quarter: quarter.quarter } : {}),
      reasons: [...reasons ?? [], ...quarter?.reasons ?? []],
      business,
    };
  } catch {
    return null;
  }
}

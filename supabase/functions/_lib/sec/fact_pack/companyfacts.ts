// Copy of apps/dexter-worker/src/fact-pack/companyfacts.ts, kept the same by its tests/fact-pack/copy.test.ts. Change that file, then copy it here.
// Maps SEC XBRL company facts to AnnualFacts rows (one per fiscal year, oldest first, at most 11).
//
// Real shape of https://data.sec.gov/api/xbrl/companyfacts/CIK##########.json:
//   { cik: 320193, entityName: "Apple Inc.", facts: {
//       "dei":     { EntityCommonStockSharesOutstanding: { label, description, units: { shares: [Fact...] } } },
//       "us-gaap": { Revenues: { label, description, units: { USD: [Fact...] } },
//                    EarningsPerShareDiluted: { units: { "USD/shares": [Fact...] } }, ... },
//       "ifrs-full": { Revenue: { units: { EUR: [Fact...] } }, ... } } }
//   Fact = { start?: "2023-10-01", end: "2024-09-28", val: 391035000000, accn: "0000320193-24-000123",
//            fy: 2024, fp: "FY", form: "10-K", filed: "2024-11-01", frame?: "CY2024" }
//   Duration facts have start and end; instant facts (balance sheet, cover page) have only end.
//   fy and fp belong to the FILING (its DocumentFiscalYearFocus/Period), not to the period of the value: the
//   FY2024 10-K also carries FY2023 and FY2022 values with fy 2024. Only non-dimensional facts are included.
//
// Rules (they fix the legacy loader, which keyed values by the filing's fy and so mixed years):
// - A fiscal year is found by its period: annual forms (10-K, 20-F, 40-F and their /A), duration 350-380 days,
//   end = that year's period end. Balance sheet values are instants at the period end.
// - Each filing gives one value per field and period: the fact of the highest-priority concept that filing
//   tagged. Filings are compared with each other, not concepts, so a later 10-K that re-tagged a year under
//   another concept (Revenues -> RevenueFromContractWithCustomer... after an ASC 606 restatement) still wins.
// - Money values: the latest filed value wins, so a 10-K/A or a later 10-K that restated a year replaces the
//   first figure. Each change is recorded in `restatements`. filing_date/form/accession stay the annual report
//   that first reported the year.
// - Per-share values and share counts come from the annual report that first reported the year, or from an
//   amendment of it (a /A filed before the next year's report); never from a later year's report, because that
//   may show them split-adjusted. Stock splits are then found from evidence in the filings (splits.ts: later
//   filings that restate earlier EPS or share counts by a clean split ratio, or the split ratio tag), and the
//   rows before each split are rescaled to the latest year's basis. Those rows keep the reported values in
//   `as_reported`, and the splits are listed, so a split never reads as a business change.
// - One currency: the currency of the latest annual period (on a tie, such as a convenience translation of the
//   current year, the one the latest reports also use for comparatives). Older years reported only in another
//   currency are left out (a series never mixes currencies) and listed in `droppedCurrencies`.
// - The fiscal year of a period comes from the fy of the annual report whose current period it is, else from
//   the nearest such report by counting years, else the calendar year of the period end. An fy whose offset
//   from the calendar year of the period end disagrees with the offset most years use is a mis-tag and is not
//   trusted, and fiscal years always go up.
import { DAY_MS, days, pickCurrency } from "./currency.ts";
import { pickDebt } from "./debt.ts";
import {
  BEFORE_TAX,
  type FieldName,
  type FieldSpec,
  g,
  i,
  IFRS_FIELDS,
  near,
  OTHER_PLANT_FIELD,
  sharesOf,
  type UnitKind,
  US_GAAP_FIELDS,
  US_GAAP_REVENUE,
  wholeCosts,
} from "./fields.ts";
import { type Given, linkYears, ON_A_DAY } from "./linked.ts";
import { adjustForSplits, type SplitRow } from "./splits.ts";
import { BALANCE_DAY, type BalanceDay, tiedDay } from "./tied.ts";
import type { AnnualFacts, StockSplit } from "../../reports/deep_dive_v2/fact_pack.ts";

export { days } from "./currency.ts";
export { US_GAAP_FIELDS, US_GAAP_REVENUE, wholeCosts } from "./fields.ts";

export interface XbrlFact {
  start?: string;
  end: string;
  val: number;
  accn: string;
  fy?: number | null;
  fp?: string | null;
  form: string;
  filed: string;
  frame?: string;
}

export interface XbrlConcept {
  label?: string | null;
  description?: string | null;
  units: Record<string, XbrlFact[]>;
}

export interface CompanyFactsJson {
  cik: number | string;
  entityName: string;
  facts: Record<string, Record<string, XbrlConcept>>;
}

const ANNUAL_FORM = /^(10-K|20-F|40-F)(\/A)?$/;
const BALANCE_FORM = /^(10-K|10-Q|20-F|40-F)(\/A)?$/;
const MAX_YEARS = 11;
/** Unsold goods and unpaid bills are only set against the year before, and the printed reports show no older ones. */
const STOCK_YEARS = 3;

export type Taxonomy = "us-gaap" | "ifrs-full";

export interface Restatement {
  fiscal_year: number;
  field: string;
  concept: string;
  /** Set when the first report used another concept than the one the value now comes from. */
  first_concept?: string;
  first_value: number;
  value: number;
  accession: string;
  form: string;
  filed: string;
}

export interface AnnualMapping {
  taxonomy: Taxonomy | null;
  currency: string;
  annual: AnnualFacts[];
  restatements: Restatement[];
  /** Fields the taxonomy mapping does not cover at all (IFRS). */
  unmapped: string[];
  /** Stock splits found within the rows; earlier rows' per-share values and share counts are adjusted. */
  splits: StockSplit[];
  /** Other currencies of older annual periods that were left out because the filer now reports in `currency`. */
  droppedCurrencies: string[];
}

function isAnnualDuration(fact: XbrlFact): boolean {
  if (!fact.start) return false;
  const length = days(fact.start, fact.end);
  return length >= 350 && length <= 380;
}

function validFact(fact: unknown): fact is XbrlFact {
  if (typeof fact !== "object" || fact === null) return false;
  const f = fact as Partial<XbrlFact>;
  return (
    typeof f.end === "string" &&
    typeof f.val === "number" &&
    Number.isFinite(f.val) &&
    typeof f.accn === "string" &&
    typeof f.form === "string" &&
    typeof f.filed === "string"
  );
}

/** First filed wins; on a tie an original form beats an amendment. */
function byFiledAsc(a: XbrlFact, b: XbrlFact): number {
  if (a.filed !== b.filed) return a.filed < b.filed ? -1 : 1;
  return Number(a.form.endsWith("/A")) - Number(b.form.endsWith("/A"));
}

export class FactIndex {
  /** forms: the reports annualFacts reads. The default is annual reports; section-sources also reads 10-Qs. */
  constructor(
    readonly json: CompanyFactsJson,
    private readonly forms: RegExp = ANNUAL_FORM,
  ) {}

  concept(qualified: string): XbrlConcept | undefined {
    const [taxonomy, name] = qualified.split(":");
    const concept = this.json.facts?.[taxonomy ?? ""]?.[name ?? ""];
    return concept && typeof concept === "object" && concept.units ? concept : undefined;
  }

  /** Facts of a concept in one unit from annual forms (or from the forms given to the constructor). */
  annualFacts(qualified: string, unit: string): XbrlFact[] {
    const facts = this.concept(qualified)?.units?.[unit];
    if (!Array.isArray(facts)) return [];
    return facts.filter((fact) => validFact(fact) && this.forms.test(fact.form.trim().toUpperCase()));
  }

  /** Looks up what the report of this fact gives for the same period under another name. With `anyReport`, the newest
   *  other report that gives it counts when this one does not. */
  beside(fact: XbrlFact, currency: string, anyReport = false): (name: string) => number | undefined {
    return (name) => {
      const units = this.concept(name.includes(":") ? name : g(name))?.units;
      const facts = units?.[currency] ?? units?.[`${currency}/shares`] ?? units?.shares;
      if (!Array.isArray(facts)) return undefined;
      const same = facts.filter((f) => validFact(f) && f.end === fact.end && f.start === fact.start);
      const own = same.find((f) => f.accn === fact.accn);
      return (own ?? (anyReport ? same.sort(byFiledAsc).at(-1) : undefined))?.val;
    };
  }

  /** Does a report give this concept, in any unit, for a day less than a year from this one? */
  isReported(qualified: string, day: string): boolean {
    return Object.values(this.concept(qualified)?.units ?? {})
      .flat()
      .some(
        (fact) =>
          validFact(fact) &&
          this.forms.test(fact.form.trim().toUpperCase()) &&
          Math.abs(days(fact.end, day)) < 370,
      );
  }

  /** fy/fp the filing with this accession carries in its facts (its DocumentFiscalYearFocus/Period). */
  fiscalInfoForAccession(accession: string): { fy: number; fp: string } | null {
    for (const taxonomy of Object.values(this.json.facts ?? {})) {
      for (const concept of Object.values(taxonomy ?? {})) {
        for (const facts of Object.values(concept?.units ?? {})) {
          if (!Array.isArray(facts)) continue;
          for (const fact of facts) {
            if (fact?.accn === accession && typeof fact.fy === "number" && typeof fact.fp === "string") {
              return { fy: fact.fy, fp: fact.fp.toUpperCase() };
            }
          }
        }
      }
    }
    return null;
  }
}

/** The taxonomy whose annual revenue or profit facts reach the latest year end (a filer that moved from US GAAP
 *  to IFRS, or back, is read in the one it uses now); us-gaap on a tie. */
function pickTaxonomy(index: FactIndex): Taxonomy | null {
  const latestEnd = (concepts: string[]) => {
    let latest = "";
    for (const concept of concepts) {
      for (const unit of Object.keys(index.concept(concept)?.units ?? {})) {
        for (const fact of index.annualFacts(concept, unit)) {
          if (isAnnualDuration(fact) && fact.end > latest) latest = fact.end;
        }
      }
    }
    return latest;
  };
  const gaap = latestEnd([...US_GAAP_REVENUE, g("NetIncomeLoss"), g("ProfitLoss")]);
  const ifrs = latestEnd([i("Revenue"), i("ProfitLoss")]);
  if (!gaap && !ifrs) return null;
  return ifrs > gaap ? "ifrs-full" : "us-gaap";
}

/** Annual duration facts of the anchor concepts in every money unit. */
function anchorFacts(index: FactIndex, concepts: string[]): Array<{ unit: string; fact: XbrlFact }> {
  const out: Array<{ unit: string; fact: XbrlFact }> = [];
  for (const concept of concepts) {
    for (const unit of Object.keys(index.concept(concept)?.units ?? {})) {
      if (!/^[A-Z]{3}$/.test(unit)) continue;
      for (const fact of index.annualFacts(concept, unit)) {
        if (isAnnualDuration(fact)) out.push({ unit, fact });
      }
    }
  }
  return out;
}

function unitFor(kind: UnitKind, currency: string): string {
  if (kind === "money") return currency;
  if (kind === "per_share") return `${currency}/shares`;
  return "shares";
}

interface PeriodYear {
  end: string;
  fiscalYear: number;
  /** The annual report that first reported this period. */
  original: XbrlFact;
  /** When the next period's annual report was filed (amendments filed before it belong to this year's report). */
  nextFiled?: string;
}

/** The calendar year a fiscal year belongs to by its last day. A year that ends in the first days of January is still
 *  the year before: Cheesecake Factory's 2022 ended on 3 January 2023. */
function yearOf(end: string): number {
  return new Date(Date.parse(end) - 10 * DAY_MS).getUTCFullYear();
}

/** Fiscal year ends from annual duration facts of the anchor concepts, with the fiscal year of each. */
function fiscalYears(index: FactIndex, anchors: string[], currency: string): PeriodYear[] {
  const facts = anchors.flatMap((concept) => index.annualFacts(concept, currency)).filter(isAnnualDuration);
  if (facts.length === 0) return [];

  // The current period of each annual report is the latest annual end it carries.
  const currentEnd = new Map<string, string>();
  for (const fact of facts) {
    const seen = currentEnd.get(fact.accn);
    if (!seen || fact.end > seen) currentEnd.set(fact.accn, fact.end);
  }

  const byEnd = new Map<string, XbrlFact[]>();
  for (const fact of facts) {
    const list = byEnd.get(fact.end) ?? [];
    list.push(fact);
    byEnd.set(fact.end, list);
  }

  const periods: Array<{ end: string; original: XbrlFact; anchorFy?: number }> = [];
  for (const [end, list] of byEnd) {
    const sorted = [...list].sort(byFiledAsc);
    // The report whose current period this is, first filed. Older years only seen as comparatives fall back
    // to the first filing that showed them.
    const own = sorted.filter((fact) => currentEnd.get(fact.accn) === end);
    const original = own[0] ?? sorted[0]!;
    const year = yearOf(end);
    const fy = own[0]?.fy;
    // No company names its year after the next one, but some reports do (Tecnoglass: 2026 for the year 2025).
    const plausible = typeof fy === "number" && fy >= year - 1 && fy <= Number(end.slice(0, 4));
    periods.push({ end, original, anchorFy: plausible ? fy : undefined });
  }
  periods.sort((a, b) => (a.end < b.end ? -1 : 1));

  // Two ends within six weeks are the same year reported two ways (a slip, or the accounts of a company that was bought:
  // RBC Bearings, 2022); keep the one with an anchor.
  const merged: typeof periods = [];
  for (const period of periods) {
    const last = merged[merged.length - 1];
    if (last && days(last.end, period.end) < 42) {
      if (last.anchorFy === undefined && period.anchorFy !== undefined) merged[merged.length - 1] = period;
      continue;
    }
    merged.push(period);
  }

  // A filer now and then tags DocumentFiscalYearFocus one year off (the 10-K for the year ending 2025-12-31 with
  // fy 2024). Anchors whose offset from the calendar year of their end disagrees with the offset most anchored
  // years use are dropped; those years then count from the nearest good anchor. On a tie nothing is dropped.
  const offsetCounts = new Map<number, number>();
  for (const period of merged) {
    if (period.anchorFy === undefined) continue;
    const offset = period.anchorFy - yearOf(period.end);
    offsetCounts.set(offset, (offsetCounts.get(offset) ?? 0) + 1);
  }
  let usualOffset: number | undefined;
  let usualCount = 0;
  let tie = false;
  for (const [offset, count] of offsetCounts) {
    if (count > usualCount) {
      usualOffset = offset;
      usualCount = count;
      tie = false;
    } else if (count === usualCount) {
      tie = true;
    }
  }
  if (usualOffset !== undefined && !tie) {
    for (const period of merged) {
      if (period.anchorFy !== undefined && period.anchorFy - yearOf(period.end) !== usualOffset) {
        period.anchorFy = undefined;
      }
    }
  }

  const anchored = merged.filter((period) => period.anchorFy !== undefined);
  // Twelve months that end between two fiscal year ends are not a fiscal year (JBT once gave the twelve months to each
  // March). Counted as one, they pushed the label of every later year up.
  const years = merged.filter((period) =>
    period.anchorFy !== undefined || !anchored.some((year) => Math.abs(days(year.end, period.end)) < 300)
  );
  const rows: PeriodYear[] = years.map((period) => {
    if (period.anchorFy !== undefined) {
      return { end: period.end, fiscalYear: period.anchorFy, original: period.original };
    }
    let fiscalYear = yearOf(period.end);
    let nearest: (typeof anchored)[number] | undefined;
    for (const candidate of anchored) {
      if (!nearest || Math.abs(days(candidate.end, period.end)) < Math.abs(days(nearest.end, period.end))) {
        nearest = candidate;
      }
    }
    if (nearest) fiscalYear = nearest.anchorFy! + Math.round(days(nearest.end, period.end) / 365.25);
    return { end: period.end, fiscalYear, original: period.original };
  });

  // Fiscal years always go up: two rows with one fiscal year would make two snapshots with one period. The newer one
  // takes the next year when that is free, else the older one gives way. Moving all the later ones up instead gave
  // every year since a wrong name (Take-Two, Tecnoglass and Mirion, after one odd year long ago).
  const between = (a: PeriodYear, b: PeriodYear) => Math.max(1, Math.round(days(a.end, b.end) / 365.25));
  for (let k = 1; k < rows.length; k += 1) {
    const [prev, row] = [rows[k - 1]!, rows[k]!];
    const free = prev.fiscalYear + between(prev, row);
    const isFree = free <= Number(row.end.slice(0, 4)) && free < (rows[k + 1]?.fiscalYear ?? Infinity);
    if (row.fiscalYear <= prev.fiscalYear && isFree) row.fiscalYear = free;
  }
  for (let k = rows.length - 1; k > 0; k -= 1) {
    const [prev, row] = [rows[k - 1]!, rows[k]!];
    if (prev.fiscalYear >= row.fiscalYear) prev.fiscalYear = row.fiscalYear - between(prev, row);
    prev.nextFiled = row.original.filed;
  }
  return rows;
}

/** The same months with sales this far apart are two ways of counting, not a correction. */
export const RECOUNT = 0.05;
export const isRecount = (x: number, y: number) =>
  Math.abs(x - y) > Math.max(Math.abs(x), Math.abs(y)) * RECOUNT;

/** The period a value is wanted for. `original` is needed only for per-share values and share counts. */
type PickPeriod = Pick<PeriodYear, "end"> & Partial<PeriodYear>;

interface Picked {
  value: number;
  concept: string;
  accession: string;
  /** Filing date of the fact the value comes from. */
  filed: string;
  restatement?: Omit<Restatement, "fiscal_year" | "field">;
}

/** What each filing gives for the period: the fact of the highest-priority concept it tagged. */
function perReport(
  index: FactIndex,
  spec: FieldSpec,
  period: PickPeriod,
  currency: string,
  isLoose = false,
): Map<string, { fact: XbrlFact; concept: string }> {
  const unit = unitFor(spec.unit, currency);
  const perFiling = new Map<string, { fact: XbrlFact; concept: string; rank: number }>();
  spec.concepts.forEach((concept, rank) => {
    for (const fact of index.annualFacts(concept, unit)) {
      const matches = spec.kind === "duration"
        ? fact.end === period.end && isAnnualDuration(fact)
        : fact.end === period.end && !fact.start;
      if (!matches) continue;
      const name = concept.slice(concept.indexOf(":") + 1);
      const beside = index.beside(fact, currency);
      if (!isLoose && spec.fits && !spec.fits(fact.val, name, beside)) continue;
      const seen = perFiling.get(fact.accn);
      if (!seen || rank < seen.rank || (rank === seen.rank && byFiledAsc(fact, seen.fact) < 0)) {
        // The software beside the equipment counts from any report on the year: a later one can leave its line out.
        const wide = spec.field === "capex" ? index.beside(fact, currency, true) : beside;
        const less = spec.less?.(fact.val, name, wide) ?? 0;
        perFiling.set(fact.accn, { fact: less ? { ...fact, val: fact.val - less } : fact, concept, rank });
      }
    }
  });
  return perFiling;
}

/** NatWest and Barclays gave some profits per share in pence under the name for pounds: another report says it right. */
function inPounds<T extends { fact: XbrlFact }>(pick: T, picks: T[]): T {
  return picks.find((other) => other.fact.val !== 0 && near(other.fact.val * 100, pick.fact.val)) ?? pick;
}

/** Does the report give the very same amount for another year too? Burlington's report on 2024 repeats the profit of 2022
 *  for 2021, where three reports before it say another one: a slip of the pen, not a correction. */
function isRepeated(
  index: FactIndex,
  spec: FieldSpec,
  pick: { fact: XbrlFact; concept: string },
  currency: string,
): boolean {
  if (spec.kind !== "duration" || spec.unit !== "money") return false;
  const same = index.annualFacts(pick.concept, unitFor(spec.unit, currency))
    .filter((fact) => fact.accn === pick.fact.accn && isAnnualDuration(fact));
  const own = same.find((fact) => fact.end === pick.fact.end)?.val;
  return !!own && same.some((fact) => fact.val === own && Math.abs(days(fact.end, pick.fact.end)) > 300);
}

/** One value for one period. The latest filing wins for money, and the annual report of the year (or its amendment)
 *  for per-share values and share counts. A change from the first filed value is returned as a restatement. */
function pickValue(
  index: FactIndex,
  spec: FieldSpec,
  period: PickPeriod,
  currency: string,
): Picked | undefined {
  let picks = [...perReport(index, spec, period, currency).values()].sort((a, b) =>
    byFiledAsc(a.fact, b.fact)
  );
  if (picks.length === 0) return undefined;
  const last = spec.lastResort;
  if (last) {
    const better = picks.filter((pick) => pick.concept !== last.concept);
    picks = better.length > 0 ? better : picks.map(({ fact, ...pick }) => {
      const less = last.less?.(fact.val, index.beside(fact, currency, true)) ?? 0;
      return { ...pick, fact: { ...fact, val: fact.val - less } };
    });
  }
  // Another name for the profit per share can mean a part of it, or stand in a report on other shares: it counts only
  // where no report gives the first one (Liberty Global, 2019).
  const named = spec.unit === "per_share" ? picks.filter((pick) => pick.concept === spec.concepts[0]) : [];
  if (named.length > 0) picks = named;
  const first = picks[0]!;
  let chosen = picks[picks.length - 1]!;
  if (chosen.fact.val !== first.fact.val && isRepeated(index, spec, chosen, currency)) {
    chosen = picks.filter((pick) => pick.fact.val !== 0 && !isRepeated(index, spec, pick, currency)).at(-1) ??
      chosen;
  }
  const original = period.original;
  if (spec.unit !== "money" && original) {
    // The year's own report and amendments of it; a later year's report may be split-adjusted.
    const sameReport = picks.filter(
      (pick) =>
        pick.fact.accn === original.accn ||
        (pick.fact.form.trim().toUpperCase().endsWith("/A") &&
          pick.fact.filed >= original.filed &&
          (period.nextFiled === undefined || pick.fact.filed < period.nextFiled)),
    );
    chosen = sameReport[sameReport.length - 1] ?? first;
    if (spec.unit === "per_share") chosen = inPounds(chosen, picks);
  }
  const sign = (value: number) => (spec.positive ? Math.abs(value) : value);
  const picked: Picked = {
    value: sign(chosen.fact.val),
    concept: chosen.concept,
    accession: chosen.fact.accn,
    filed: chosen.fact.filed,
  };
  if (chosen.fact.val !== first.fact.val) {
    picked.restatement = {
      concept: chosen.concept,
      ...(first.concept !== chosen.concept ? { first_concept: first.concept } : {}),
      first_value: sign(first.fact.val),
      value: sign(chosen.fact.val),
      accession: chosen.fact.accn,
      form: chosen.fact.form,
      filed: chosen.fact.filed,
    };
  }
  return picked;
}

/** Per-share values come from the year's own report. But a later report that counts the year's profit anew also gives the
 *  profit per share that goes with it: General Electric's -0.05 for 2022 became 0.05. Only on the same shares: Sirius XM's
 *  report after its merger has a tenth of them, and then neither goes with the rest of the row ("none"). */
function perShareAnew(
  index: FactIndex,
  spec: FieldSpec,
  period: PickPeriod,
  currency: string,
  profit: Picked | undefined,
): { fact: XbrlFact; concept: string } | "none" | undefined {
  const change = profit?.restatement;
  if (!change || change.first_concept || near(change.first_value, change.value)) return undefined;
  const picks = perReport(index, spec, period, currency);
  const [own, pick] = [picks.get(period.original?.accn ?? ""), picks.get(change.accession)];
  if (!own || !pick) return undefined;
  const [before, after] = [own, pick].map(({ fact }) => sharesOf(index.beside(fact, currency)));
  if (isSameShares(before, after) || isSplit(before, after)) return inPounds(pick, [...picks.values()]);
  return before && after && !near(own.fact.val, pick.fact.val) ? "none" : undefined;
}

/** Two reports count the same shares for a period: no split or merger lies between them. */
export const isSameShares = (a: number | undefined, b: number | undefined) =>
  !!a && !!b && Math.abs(a / b - 1) <= 0.1;

const USUAL_SPLITS = [1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 50];
/** The later report counts the same shares after a split (CrowdStrike, 2026), not those of another company. */
export const isSplit = (a: number | undefined, b: number | undefined) =>
  !!a && !!b && USUAL_SPLITS.some((ratio) => Math.abs(Math.max(a / b, b / a) / ratio - 1) <= 0.02);

/** A part of the debt on a day. The newest report counts, unless it uses the name for a part only: Prologis gave 18
 *  billion for 2021, and two reports later 0.2 under the same name. */
function pickInstant(
  index: FactIndex,
  concepts: string[],
  period: PickPeriod,
  currency: string,
  own?: string,
) {
  const spec: FieldSpec = { field: "debt_total", kind: "instant", unit: "money", concepts };
  const picked = pickValue(index, spec, period, currency);
  const first = own ? perReport(index, spec, period, currency).get(own) : undefined;
  if (!picked || !first || picked.value * 2 >= first.fact.val) return picked;
  return {
    value: first.fact.val,
    concept: first.concept,
    accession: first.fact.accn,
    filed: first.fact.filed,
  };
}

/** A balance sheet amount on one day: the first of the concepts that a report gives for it. */
export function balanceAt(
  index: FactIndex,
  concepts: string[],
  end: string,
  currency: string,
  { fits, lastResort }: Pick<FieldSpec, "fits" | "lastResort"> = {},
): number | undefined {
  const spec: FieldSpec = { field: "cash", kind: "instant", unit: "money", concepts, fits, lastResort };
  return pickValue(index, spec, { end }, currency)?.value;
}

export function debtAt(index: FactIndex, end: string, currency: string): number | undefined {
  return pickDebt((names) => pickInstant(index, names, { end }, currency))?.value;
}

/** Cash, investments and debt of a day, set against the totals of the report that first printed it (tied.ts). */
function tiedAt(
  index: FactIndex,
  withQuarters: FactIndex,
  given: BalanceDay,
  end: string,
  accession: string,
  currency: string,
): BalanceDay {
  // Intercontinental Exchange names its own cash only in its 10-Qs. The total holds what belongs to its customers.
  const plain = given.cash?.concept === g("CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents")
    ? pickValue(withQuarters, US_GAAP_FIELDS.find((spec) => spec.field === "cash")!, { end }, currency)
    : undefined;
  const own = index.beside({ end, val: 0, accn: accession, form: "", filed: "" }, currency);
  return tiedDay({ ...given, ...(plain ? { cash: plain } : {}) }, own);
}

/** The same for the last day of a quarter, which only the quarter's own report prints. */
export function quarterEnd(index: FactIndex, end: string, accession: string, currency: string): BalanceDay {
  const given: BalanceDay = {};
  for (const spec of US_GAAP_FIELDS) {
    if (spec.field !== "cash" && spec.field !== "short_term_investments") continue;
    given[spec.field] = pickValue(index, spec, { end }, currency);
  }
  given.debt_total = pickDebt((names) => pickInstant(index, names, { end }, currency, accession));
  return tiedAt(index, index, given, end, accession, currency);
}

/** Does the count on the cover, taken weeks after the last day, hold shares that were given out since? Skyworks took over
 *  Qorvo three days after its year ended: 234.9 million on the cover, 149.1 on the last day and 151 on average. The count
 *  of the last day is used only when it is the one near the average: it can also be of one class, or of shares bought back. */
export function isCountedLate(
  cover: number | undefined,
  sheet: number | undefined,
  average: number | undefined,
): boolean {
  if (!cover || !sheet || !average || Math.abs(cover / sheet - 1) <= 0.05) return false;
  // Many times as many: the company went public in between, and its preferred shares became common ones.
  if (cover > sheet * 4) return false;
  const away = (count: number) => Math.abs(Math.log(count / average));
  return away(sheet) < Math.log(1.15) && away(sheet) < away(cover);
}

/** Shares outstanding: the cover page count of the annual report (a 10-K dates it after the period end, a 20-F
 *  at the period end), else the balance sheet count at the period end. As first reported. */
function pickSharesOutstanding(index: FactIndex, period: PeriodYear, average?: number) {
  const cover = index
    .annualFacts("dei:EntityCommonStockSharesOutstanding", "shares")
    .filter((fact) => fact.end >= period.end && days(period.end, fact.end) <= 200)
    .sort(byFiledAsc);
  const own = cover.find((fact) => fact.accn === period.original.accn) ?? cover[0];
  const lastDay = index
    .annualFacts(g("CommonStockSharesOutstanding"), "shares")
    .find((fact) => fact.accn === own?.accn && fact.end === period.end && !fact.start);
  if (own && lastDay && isCountedLate(own.val, lastDay.val, average)) {
    return {
      value: lastDay.val,
      concept: g("CommonStockSharesOutstanding"),
      filed: lastDay.filed,
      cover: own,
    };
  }
  if (own) return { value: own.val, concept: "dei:EntityCommonStockSharesOutstanding", filed: own.filed };
  const sheet = pickValue(
    index,
    {
      field: "shares_outstanding",
      kind: "instant",
      unit: "shares",
      concepts: [g("CommonStockSharesOutstanding")],
    },
    period,
    "USD",
  );
  return sheet ? { value: sheet.value, concept: sheet.concept, filed: sheet.filed } : undefined;
}

export function mapAnnualFacts(json: CompanyFactsJson): AnnualMapping {
  const index = new FactIndex(json);
  const taxonomy = pickTaxonomy(index);
  if (!taxonomy) {
    return {
      taxonomy: null,
      currency: "USD",
      annual: [],
      restatements: [],
      unmapped: [],
      splits: [],
      droppedCurrencies: [],
    };
  }

  const specs = taxonomy === "us-gaap" ? US_GAAP_FIELDS : IFRS_FIELDS;
  const anchorFields = new Set<FieldName>([
    "revenue",
    "net_income",
    "operating_income",
    "operating_cash_flow",
  ]);
  const anchors = specs.filter((spec) => anchorFields.has(spec.field)).flatMap((spec) => spec.concepts);
  const money = anchorFacts(index, anchors);
  const currency = pickCurrency(money);
  const allPeriods = fiscalYears(index, anchors, currency);
  const periods = allPeriods.slice(-MAX_YEARS);
  const droppedCurrencies = otherCurrencyYears(money, currency, allPeriods, periods);

  // Quarterly reports print the last year end's balance sheet again, sometimes with a tag the annual report lacked.
  const withQuarters = new FactIndex(json, BALANCE_FORM);

  const restatements: Restatement[] = [];
  const splitRows: SplitRow[] = [];
  const salesFrom = new Map<AnnualFacts, string>();
  const covers = new Map<number, XbrlFact>();
  const annual = periods.map((period, at) => {
    const row: AnnualFacts = {
      fiscal_year: period.fiscalYear,
      period_end: period.end,
      filing_date: period.original.filed,
      form: period.original.form,
      accession: period.original.accn,
    };
    const concepts: Record<string, string> = {};
    const filed: SplitRow["filed"] = {};
    let profit: Picked | undefined;
    for (const spec of specs) {
      const isStock = spec.field === "inventory" || spec.field === "receivables";
      if (isStock && at < periods.length - STOCK_YEARS) continue;
      const picked = pickValue(index, spec, period, currency) ??
        (spec.field === "short_term_investments"
          ? pickValue(withQuarters, spec, period, currency)
          : spec.field === "capex" && taxonomy === "us-gaap"
          ? pickValue(index, OTHER_PLANT_FIELD, period, currency)
          : undefined);
      if (!picked) continue;
      row[spec.field] = picked.value;
      concepts[spec.field] = picked.concept;
      if (spec.field === "revenue") salesFrom.set(row, picked.accession);
      if (spec.field === "net_income") profit = picked;
      if (spec.field === "eps_diluted" || spec.field === "shares_diluted") filed[spec.field] = picked.filed;
      if (picked.restatement) {
        restatements.push({ fiscal_year: period.fiscalYear, field: spec.field, ...picked.restatement });
      }
    }
    const anew = perShareAnew(
      index,
      specs.find((spec) => spec.field === "eps_diluted")!,
      period,
      currency,
      profit,
    );
    if (anew === "none") {
      delete row.eps_diluted;
      delete concepts.eps_diluted;
      delete filed.eps_diluted;
    } else if (anew && row.eps_diluted !== undefined && anew.fact.val !== row.eps_diluted) {
      restatements.push({
        fiscal_year: period.fiscalYear,
        field: "eps_diluted",
        concept: anew.concept,
        first_value: row.eps_diluted,
        value: anew.fact.val,
        accession: anew.fact.accn,
        form: anew.fact.form,
        filed: anew.fact.filed,
      });
      row.eps_diluted = anew.fact.val;
      concepts.eps_diluted = anew.concept;
      filed.eps_diluted = anew.fact.filed;
    }

    if (taxonomy === "us-gaap") {
      if (row.pretax_income === undefined) {
        // Oracle and McDonald's name only the profit made at home and abroad. Used when profit and tax confirm the sum.
        const [home, abroad] = ["Domestic", "Foreign"].map((where) =>
          pickValue(
            index,
            {
              field: "pretax_income",
              kind: "duration",
              unit: "money",
              concepts: [g(`${BEFORE_TAX}${where}`)],
            },
            period,
            currency,
          )
        );
        const after = (row.net_income ?? NaN) + (row.income_tax ?? NaN);
        if (home && abroad && near(home.value + abroad.value, after)) {
          row.pretax_income = home.value + abroad.value;
          concepts.pretax_income = `${home.concept} + ${abroad.concept}`;
        }
      }
      if (row.gross_profit === undefined && row.revenue !== undefined) {
        const cost = pickValue(
          index,
          {
            field: "gross_profit",
            kind: "duration",
            unit: "money",
            concepts: wholeCosts((name) => index.isReported(name, period.end)),
          },
          period,
          currency,
        );
        if (cost) {
          row.gross_profit = row.revenue - cost.value;
          concepts.gross_profit = `${concepts.revenue} - ${cost.concept}`;
          if (cost.restatement) {
            restatements.push({ fiscal_year: period.fiscalYear, field: "gross_profit", ...cost.restatement });
          }
        }
      }
      // More profit than sales: one of the two is not what its name says.
      if (row.revenue !== undefined && row.revenue >= 0 && (row.gross_profit ?? 0) > row.revenue * 1.005) {
        row.gross_profit = undefined;
        delete concepts.gross_profit;
      }
      const debt = pickDebt((names) => pickInstant(index, names, period, currency, period.original.accn));
      if (debt) {
        row.debt_total = debt.value;
        concepts.debt_total = debt.concept;
        for (const change of debt.restatements) {
          restatements.push({ fiscal_year: period.fiscalYear, field: "debt_total", ...change });
        }
      }
    }

    if (taxonomy === "us-gaap") {
      const given: BalanceDay = {};
      for (const field of BALANCE_DAY) {
        if (row[field] !== undefined) given[field] = { value: row[field], concept: concepts[field]! };
      }
      const day = tiedAt(index, withQuarters, given, period.end, period.original.accn, currency);
      for (const field of BALANCE_DAY) {
        delete row[field];
        delete concepts[field];
        const amount = day[field];
        if (!amount) continue;
        row[field] = amount.value;
        concepts[field] = amount.concept;
      }
    }

    const shares = pickSharesOutstanding(index, period, row.shares_diluted);
    if (shares) {
      row.shares_outstanding = shares.value;
      if ("cover" in shares && shares.cover) covers.set(at, shares.cover);
      concepts.shares_outstanding = shares.concept;
      filed.shares_outstanding = shares.filed;
    }
    if (row.operating_cash_flow !== undefined && row.capex !== undefined) {
      row.free_cash_flow = row.operating_cash_flow - row.capex;
      concepts.free_cash_flow = "operating_cash_flow - capex";
    }
    row.concepts = concepts;
    splitRows.push({ row, originalFiled: period.original.filed, filed });
    return row;
  });
  // Year after year, and not up to the newest: there the cover counts something more, such as shares promised to staff
  // (Piper Sandler), and no takeover. Those years stay on the count of the others.
  for (const [at, cover] of covers) {
    let [from, to] = [at, at];
    while (covers.has(from - 1)) from -= 1;
    while (covers.has(to + 1)) to += 1;
    if (to - from < 2 || to === annual.length - 1) continue;
    const { row, filed } = splitRows[at]!;
    row.shares_outstanding = cover.val;
    row.concepts!.shares_outstanding = "dei:EntityCommonStockSharesOutstanding";
    filed.shares_outstanding = cover.filed;
  }
  // Abbott and Pfizer print the cost of what they sold without the write-off of bought patents, which stands on a line of
  // its own. Sales less that cost is more than the gross profit they tell (56% against 52.6%), so none is worked out.
  const valueOf = (name: string, row: AnnualFacts) => {
    const spec: FieldSpec = { field: "gross_profit", kind: "duration", unit: "money", concepts: [g(name)] };
    return [...perReport(index, spec, { end: row.period_end }, currency).values()].at(-1)?.fact.val ?? 0;
  };
  const isApart = annual.some((row) => {
    const { revenue = 0, operating_income: left } = row;
    if (!row.concepts?.gross_profit?.includes(" - ") || revenue <= 0) return false;
    const apart = valueOf("AmortizationOfIntangibleAssets", row);
    if (apart <= revenue * 0.02) return false;
    // Where it is inside the cost of what was sold, the lines together come to more than all the costs there are.
    const lines = revenue - row.gross_profit! + apart + valueOf("ResearchAndDevelopmentExpense", row) +
      valueOf("SellingGeneralAndAdministrativeExpense", row);
    return left === undefined || lines <= (revenue - left) * 1.003;
  });
  for (const row of isApart ? annual : []) {
    if (!row.concepts?.gross_profit?.includes(" - ")) continue;
    delete row.gross_profit;
    delete row.concepts.gross_profit;
  }
  const splits = adjustForSplits(index, splitRows, taxonomy, currency);

  // A year's sales come from the newest report that gives them. When that report gives the next year another amount than
  // the newest report on the next year does, the company has counted its sales anew between the two.
  const sales = specs.find((spec) => spec.field === "revenue")!;
  let recounts = 0;
  for (let k = annual.length - 2; k >= 0; k--) {
    const [row, next] = [annual[k]!, annual[k + 1]!];
    const then = perReport(index, sales, { end: next.period_end }, currency).get(salesFrom.get(row) ?? "")
      ?.fact.val;
    if (then !== undefined && next.revenue !== undefined && isRecount(then, next.revenue)) recounts += 1;
    if (recounts > 0) row.recounted_since = recounts;
  }

  const unmapped = taxonomy === "ifrs-full"
    ? ["debt_total", "short_term_investments", "buybacks", "stock_comp", "shares_diluted"]
    : [];
  // Last of all: two years are compared only where one report gives both (linked.ts).
  linkYears(annual, (field, end, concept) => {
    const given: Given = new Map();
    if (field === "debt_total" && (!concept || concept === field)) {
      // The debt, added up anew from each report that prints the balance sheet of the day.
      const sheets = perReport(index, specs.find((one) => one.field === "total_assets")!, { end }, currency);
      for (const [report, sheet] of sheets) {
        const debt = pickDebt((names) => {
          const lines: FieldSpec = { field, kind: "instant", unit: "money", concepts: names };
          const pick = perReport(index, lines, { end }, currency).get(report);
          return pick && { value: pick.fact.val, concept: pick.concept };
        });
        if (debt) given.set(report, { value: debt.value, filed: sheet.fact.filed, concept: field });
      }
      return given;
    }
    if (concept && ON_A_DAY.includes(field)) {
      // A day's amount is a line of the balance sheet or a sum of lines. A line that a report leaves out was empty.
      const names = concept.split(" + ");
      if (names.some((name) => !name.includes(":"))) return given;
      for (const name of names) {
        const line: FieldSpec = { field, kind: "instant", unit: "money", concepts: [name] };
        for (const [report, { fact }] of perReport(index, line, { end }, currency, true)) {
          const sum = (given.get(report)?.value ?? 0) + fact.val;
          given.set(report, { value: sum, filed: fact.filed, concept });
        }
      }
      return given;
    }
    const spec = specs.find((one) => one.field === field);
    if (!spec) return given;
    // Spending on equipment under its other name, where a report has only that one, as for the rows above.
    const ways = field === "capex" && taxonomy === "us-gaap" ? [spec, OTHER_PLANT_FIELD] : [spec];
    for (const way of ways) {
      if (concept && !way.concepts.includes(concept)) continue;
      const named = concept ? { ...way, concepts: [concept] } : way;
      const picks = [...perReport(index, named, { end }, currency, !!concept)];
      for (const [report, pick] of picks) {
        if (given.has(report)) continue;
        // An amount that the report gives for another year too, where another report says otherwise, is a slip of the pen.
        const isSlip = isRepeated(index, named, pick, currency) &&
          picks.some(([, other]) => other.fact.val !== pick.fact.val);
        if (isSlip) continue;
        const { fact } = pick;
        given.set(report, {
          value: way.positive ? Math.abs(fact.val) : fact.val,
          filed: fact.filed,
          concept: pick.concept,
        });
      }
    }
    return given;
  });
  return { taxonomy, currency, annual, restatements, unmapped, splits, droppedCurrencies };
}

/** Currencies of annual periods that no row in `currency` covers, counting only periods the rows would reach
 *  (when the history is already cut at MAX_YEARS, older periods would not show anyway). */
function otherCurrencyYears(
  facts: Array<{ unit: string; fact: XbrlFact }>,
  currency: string,
  allPeriods: PeriodYear[],
  periods: PeriodYear[],
): string[] {
  const oldest = allPeriods.length > periods.length ? periods[0]?.end : undefined;
  const out = new Set<string>();
  for (const { unit, fact } of facts) {
    if (unit === currency || (oldest !== undefined && fact.end < oldest)) continue;
    if (allPeriods.some((period) => Math.abs(days(period.end, fact.end)) < 20)) continue;
    out.add(unit);
  }
  return [...out].sort();
}

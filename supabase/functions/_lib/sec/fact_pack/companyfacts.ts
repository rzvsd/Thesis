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
import { adjustForSplits, type SplitRow } from "./splits.ts";
import type { AnnualFacts, StockSplit } from "../../reports/deep_dive_v2/fact_pack.ts";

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

type FieldName = Exclude<
  keyof AnnualFacts,
  "fiscal_year" | "period_end" | "filing_date" | "form" | "accession" | "concepts" | "free_cash_flow"
>;
type Kind = "duration" | "instant";
type UnitKind = "money" | "per_share" | "shares";

export interface FieldSpec {
  field: FieldName;
  kind: Kind;
  unit: UnitKind;
  /** Qualified concept names in priority order. */
  concepts: string[];
  /** Cash payments: always stored as positive numbers. */
  positive?: boolean;
}

const g = (name: string) => `us-gaap:${name}`;
const i = (name: string) => `ifrs-full:${name}`;

export const US_GAAP_REVENUE = [
  "Revenues",
  "RevenueFromContractWithCustomerExcludingAssessedTax",
  "RevenueFromContractWithCustomerIncludingAssessedTax",
  "SalesRevenueNet",
  "SalesRevenueGoodsNet",
].map(g);

export const US_GAAP_COST_OF_REVENUE = ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfGoodsSold"].map(
  g,
);

export const US_GAAP_FIELDS: FieldSpec[] = [
  { field: "revenue", kind: "duration", unit: "money", concepts: US_GAAP_REVENUE },
  { field: "gross_profit", kind: "duration", unit: "money", concepts: [g("GrossProfit")] },
  { field: "operating_income", kind: "duration", unit: "money", concepts: [g("OperatingIncomeLoss")] },
  {
    field: "pretax_income",
    kind: "duration",
    unit: "money",
    concepts: [
      g("IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest"),
      g("IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments"),
    ],
  },
  { field: "income_tax", kind: "duration", unit: "money", concepts: [g("IncomeTaxExpenseBenefit")] },
  { field: "net_income", kind: "duration", unit: "money", concepts: [g("NetIncomeLoss"), g("ProfitLoss")] },
  { field: "eps_diluted", kind: "duration", unit: "per_share", concepts: [g("EarningsPerShareDiluted")] },
  {
    field: "operating_cash_flow",
    kind: "duration",
    unit: "money",
    concepts: [
      g("NetCashProvidedByUsedInOperatingActivities"),
      g("NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"),
    ],
  },
  // Never CapitalExpendituresIncurredButNotYetPaid: that is a non-cash note, not the cash spent.
  {
    field: "capex",
    kind: "duration",
    unit: "money",
    concepts: [g("PaymentsToAcquirePropertyPlantAndEquipment"), g("PaymentsToAcquireProductiveAssets")],
    positive: true,
  },
  {
    field: "buybacks",
    kind: "duration",
    unit: "money",
    concepts: [g("PaymentsForRepurchaseOfCommonStock")],
    positive: true,
  },
  {
    field: "dividends",
    kind: "duration",
    unit: "money",
    concepts: [g("PaymentsOfDividends"), g("PaymentsOfDividendsCommonStock")],
    positive: true,
  },
  {
    field: "stock_comp",
    kind: "duration",
    unit: "money",
    concepts: [g("ShareBasedCompensation"), g("AllocatedShareBasedCompensationExpense")],
  },
  {
    field: "cash",
    kind: "instant",
    unit: "money",
    concepts: [
      g("CashAndCashEquivalentsAtCarryingValue"),
      g("CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"),
    ],
  },
  {
    field: "short_term_investments",
    kind: "instant",
    unit: "money",
    concepts: [
      g("MarketableSecuritiesCurrent"),
      g("ShortTermInvestments"),
      g("AvailableForSaleSecuritiesDebtSecuritiesCurrent"),
      // Last: it leaves out shares of other companies, which NVIDIA now shows on a line of their own.
      g("DebtSecuritiesCurrent"),
    ],
  },
  {
    field: "shares_diluted",
    kind: "duration",
    unit: "shares",
    concepts: [g("WeightedAverageNumberOfDilutedSharesOutstanding")],
  },
  {
    field: "equity",
    kind: "instant",
    unit: "money",
    concepts: [
      g("StockholdersEquity"),
      g("StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"),
    ],
  },
  { field: "total_assets", kind: "instant", unit: "money", concepts: [g("Assets")] },
];

// IFRS filers (20-F with the ifrs-full taxonomy). Only the plain equivalents are mapped. Debt, short-term
// investments and the gross-profit fallback are left out on purpose (IFRS names and scopes differ too much to
// add up safely), so a pack from these facts lists "ifrs_mapping" in missing.
const IFRS_FIELDS: FieldSpec[] = [
  { field: "revenue", kind: "duration", unit: "money", concepts: [i("Revenue")] },
  { field: "gross_profit", kind: "duration", unit: "money", concepts: [i("GrossProfit")] },
  {
    field: "operating_income",
    kind: "duration",
    unit: "money",
    concepts: [i("ProfitLossFromOperatingActivities")],
  },
  { field: "pretax_income", kind: "duration", unit: "money", concepts: [i("ProfitLossBeforeTax")] },
  {
    field: "income_tax",
    kind: "duration",
    unit: "money",
    concepts: [i("IncomeTaxExpenseContinuingOperations")],
  },
  {
    field: "net_income",
    kind: "duration",
    unit: "money",
    concepts: [i("ProfitLossAttributableToOwnersOfParent"), i("ProfitLoss")],
  },
  { field: "eps_diluted", kind: "duration", unit: "per_share", concepts: [i("DilutedEarningsLossPerShare")] },
  {
    field: "operating_cash_flow",
    kind: "duration",
    unit: "money",
    concepts: [i("CashFlowsFromUsedInOperatingActivities")],
  },
  {
    field: "capex",
    kind: "duration",
    unit: "money",
    concepts: [
      i("PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"),
      i("PurchaseOfPropertyPlantAndEquipment"),
    ],
    positive: true,
  },
  {
    field: "dividends",
    kind: "duration",
    unit: "money",
    concepts: [i("DividendsPaidClassifiedAsFinancingActivities"), i("DividendsPaid")],
    positive: true,
  },
  { field: "cash", kind: "instant", unit: "money", concepts: [i("CashAndCashEquivalents")] },
  {
    field: "equity",
    kind: "instant",
    unit: "money",
    concepts: [i("EquityAttributableToOwnersOfParent"), i("Equity")],
  },
  { field: "total_assets", kind: "instant", unit: "money", concepts: [i("Assets")] },
];

const ANNUAL_FORM = /^(10-K|20-F|40-F)(\/A)?$/;
const BALANCE_FORM = /^(10-K|10-Q|20-F|40-F)(\/A)?$/;
const DAY_MS = 86_400_000;
const MAX_YEARS = 11;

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

export function days(start: string, end: string): number {
  return (Date.parse(end) - Date.parse(start)) / DAY_MS;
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

/** The money unit of the latest annual period: the one most anchor facts of that period use, so a filer that
 *  switched currency is read in the one it reports in now. A tie there (a filer that also tags a convenience
 *  translation of the current year, often in USD) goes to the unit the latest reports use for their comparative
 *  years too, then to the unit with the most facts overall, then to USD. */
function pickCurrency(facts: Array<{ unit: string; fact: XbrlFact }>): string {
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
    const year = Number.parseInt(end.slice(0, 4), 10);
    const fy = own[0]?.fy;
    const plausible = typeof fy === "number" && Math.abs(fy - year) <= 1;
    periods.push({ end, original, anchorFy: plausible ? fy : undefined });
  }
  periods.sort((a, b) => (a.end < b.end ? -1 : 1));

  // Two ends within 20 days are the same year reported two ways (a data slip); keep the one with an anchor.
  const merged: typeof periods = [];
  for (const period of periods) {
    const last = merged[merged.length - 1];
    if (last && days(last.end, period.end) < 20) {
      if (last.anchorFy === undefined && period.anchorFy !== undefined) merged[merged.length - 1] = period;
      continue;
    }
    merged.push(period);
  }

  // A filer now and then tags DocumentFiscalYearFocus one year off (the 10-K for the year ending 2025-12-31 with
  // fy 2024). Anchors whose offset from the calendar year of their end disagrees with the offset most anchored
  // years use are dropped; those years then count from the nearest good anchor. On a tie nothing is dropped.
  const yearOf = (end: string) => Number.parseInt(end.slice(0, 4), 10);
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
  const rows: PeriodYear[] = merged.map((period) => {
    if (period.anchorFy !== undefined) {
      return { end: period.end, fiscalYear: period.anchorFy, original: period.original };
    }
    let fiscalYear = Number.parseInt(period.end.slice(0, 4), 10);
    let nearest: (typeof anchored)[number] | undefined;
    for (const candidate of anchored) {
      if (!nearest || Math.abs(days(candidate.end, period.end)) < Math.abs(days(nearest.end, period.end))) {
        nearest = candidate;
      }
    }
    if (nearest) fiscalYear = nearest.anchorFy! + Math.round(days(nearest.end, period.end) / 365.25);
    return { end: period.end, fiscalYear, original: period.original };
  });

  // Fiscal years always go up: two rows with one fiscal year would make two snapshots with one period.
  for (let k = 1; k < rows.length; k += 1) {
    const prev = rows[k - 1]!;
    const row = rows[k]!;
    if (row.fiscalYear <= prev.fiscalYear) {
      row.fiscalYear = prev.fiscalYear + Math.max(1, Math.round(days(prev.end, row.end) / 365.25));
    }
    prev.nextFiled = row.original.filed;
  }
  return rows;
}

/** The period a value is wanted for. `original` is needed only for per-share values and share counts. */
type PickPeriod = Pick<PeriodYear, "end"> & Partial<PeriodYear>;

interface Picked {
  value: number;
  concept: string;
  /** Filing date of the fact the value comes from. */
  filed: string;
  restatement?: Omit<Restatement, "fiscal_year" | "field">;
}

/** One value for one period. Each filing gives the fact of the highest-priority concept it tagged for the period;
 *  then the latest filing wins for money, and the annual report of the year (or its amendment) for per-share
 *  values and share counts. A change from the first filed value is returned as a restatement. */
function pickValue(
  index: FactIndex,
  spec: FieldSpec,
  period: PickPeriod,
  currency: string,
): Picked | undefined {
  const unit = unitFor(spec.unit, currency);
  const perFiling = new Map<string, { fact: XbrlFact; concept: string; rank: number }>();
  spec.concepts.forEach((concept, rank) => {
    for (const fact of index.annualFacts(concept, unit)) {
      const matches = spec.kind === "duration"
        ? fact.end === period.end && isAnnualDuration(fact)
        : fact.end === period.end && !fact.start;
      if (!matches) continue;
      const seen = perFiling.get(fact.accn);
      if (!seen || rank < seen.rank || (rank === seen.rank && byFiledAsc(fact, seen.fact) < 0)) {
        perFiling.set(fact.accn, { fact, concept, rank });
      }
    }
  });
  const picks = [...perFiling.values()].sort((a, b) => byFiledAsc(a.fact, b.fact));
  if (picks.length === 0) return undefined;
  const first = picks[0]!;
  let chosen = picks[picks.length - 1]!;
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
  }
  const sign = (value: number) => (spec.positive ? Math.abs(value) : value);
  const picked: Picked = { value: sign(chosen.fact.val), concept: chosen.concept, filed: chosen.fact.filed };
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

function pickInstant(index: FactIndex, concept: string | string[], period: PickPeriod, currency: string) {
  return pickValue(
    index,
    { field: "debt_total", kind: "instant", unit: "money", concepts: [concept].flat() },
    period,
    currency,
  );
}

/** A balance sheet amount on one day: the first of the concepts that a report gives for it. */
export function balanceAt(
  index: FactIndex,
  concepts: string[],
  end: string,
  currency: string,
): number | undefined {
  return pickValue(index, { field: "cash", kind: "instant", unit: "money", concepts }, { end }, currency)
    ?.value;
}

export function debtAt(index: FactIndex, end: string, currency: string): number | undefined {
  return pickDebt(index, { end }, currency)?.value;
}

/** The part of long-term debt due after a year, and the part due within one. */
const LONG_TERM_DEBT = [
  "LongTermDebtNoncurrent",
  "LongTermDebtAndCapitalLeaseObligations",
  "LongTermNotesAndLoans",
  "LongTermNotesPayable",
].map(g);
const LONG_TERM_DEBT_DUE = ["LongTermDebtCurrent", "LongTermDebtAndCapitalLeaseObligationsCurrent"].map(g);

/** Debt: LongTermDebt (it includes the current portion), else noncurrent + current portion (LongTermDebtCurrent,
 *  else DebtCurrent). Plus short-term debt when tagged, except next to DebtCurrent, which already includes it:
 *  ShortTermBorrowings, else CommercialPaper (many filers tag ShortTermBorrowings as the total that holds their
 *  commercial paper, so the two are never added).
 *  Some filers use other names for the long-term part (Coca-Cola, Oracle). When none is found, the combined total is
 *  used, else the debt is unknown: short-term debt alone made Coca-Cola's 44 billion look like 1. */
function pickDebt(index: FactIndex, period: PickPeriod, currency: string) {
  const parts: Picked[] = [];
  const total = pickInstant(index, g("LongTermDebt"), period, currency);
  let currentIsDebtCurrent = false;
  if (total) {
    parts.push(total);
  } else {
    const noncurrent = pickInstant(index, LONG_TERM_DEBT, period, currency);
    if (!noncurrent) {
      const combined = pickInstant(index, g("DebtLongtermAndShorttermCombinedAmount"), period, currency);
      return combined &&
        {
          value: combined.value,
          concept: combined.concept,
          restatements: combined.restatement ? [combined.restatement] : [],
        };
    }
    parts.push(noncurrent);
    const current = pickInstant(index, LONG_TERM_DEBT_DUE, period, currency);
    if (current) {
      parts.push(current);
    } else {
      const debtCurrent = pickInstant(index, g("DebtCurrent"), period, currency);
      if (debtCurrent) {
        parts.push(debtCurrent);
        currentIsDebtCurrent = true;
      }
    }
  }
  if (!currentIsDebtCurrent) {
    const shortTerm = pickInstant(index, g("ShortTermBorrowings"), period, currency) ??
      pickInstant(index, g("CommercialPaper"), period, currency);
    if (shortTerm) parts.push(shortTerm);
  }
  if (parts.length === 0) return undefined;
  return {
    value: parts.reduce((sum, part) => sum + part.value, 0),
    concept: parts.map((part) => part.concept).join(" + "),
    restatements: parts.flatMap((part) => (part.restatement ? [part.restatement] : [])),
  };
}

/** Shares outstanding: the cover page count of the annual report (a 10-K dates it after the period end, a 20-F
 *  at the period end), else the balance sheet count at the period end. As first reported. */
function pickSharesOutstanding(index: FactIndex, period: PeriodYear) {
  const cover = index
    .annualFacts("dei:EntityCommonStockSharesOutstanding", "shares")
    .filter((fact) => fact.end >= period.end && days(period.end, fact.end) <= 200)
    .sort(byFiledAsc);
  const own = cover.find((fact) => fact.accn === period.original.accn) ?? cover[0];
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
  const annual = periods.map((period) => {
    const row: AnnualFacts = {
      fiscal_year: period.fiscalYear,
      period_end: period.end,
      filing_date: period.original.filed,
      form: period.original.form,
      accession: period.original.accn,
    };
    const concepts: Record<string, string> = {};
    const filed: SplitRow["filed"] = {};
    for (const spec of specs) {
      const picked = pickValue(index, spec, period, currency) ??
        (spec.field === "short_term_investments"
          ? pickValue(withQuarters, spec, period, currency)
          : undefined);
      if (!picked) continue;
      row[spec.field] = picked.value;
      concepts[spec.field] = picked.concept;
      if (spec.field === "eps_diluted" || spec.field === "shares_diluted") filed[spec.field] = picked.filed;
      if (picked.restatement) {
        restatements.push({ fiscal_year: period.fiscalYear, field: spec.field, ...picked.restatement });
      }
    }

    if (taxonomy === "us-gaap") {
      if (row.gross_profit === undefined && row.revenue !== undefined) {
        const cost = pickValue(
          index,
          { field: "gross_profit", kind: "duration", unit: "money", concepts: US_GAAP_COST_OF_REVENUE },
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
      const debt = pickDebt(index, period, currency);
      if (debt) {
        row.debt_total = debt.value;
        concepts.debt_total = debt.concept;
        for (const change of debt.restatements) {
          restatements.push({ fiscal_year: period.fiscalYear, field: "debt_total", ...change });
        }
      }
    }

    const shares = pickSharesOutstanding(index, period);
    if (shares) {
      row.shares_outstanding = shares.value;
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
  const splits = adjustForSplits(index, splitRows, taxonomy, currency);

  const unmapped = taxonomy === "ifrs-full"
    ? ["debt_total", "short_term_investments", "buybacks", "stock_comp", "shares_diluted"]
    : [];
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

// Key numbers of a company from the SEC company facts file: up to five fiscal years and the newest quarter.
// The Deep Dive's fact pack (apps/dexter-worker/src/fact-pack) reads the same file in far more detail. This keeps
// to the few numbers the free company page shows, with the same rules where they meet:
// - a value belongs to its period (start and end dates), never to the year of the filing that repeats it;
// - per filing the first concept in the list wins, and between filings the latest filed value wins;
// - one currency, the one of the newest year; a number the company did not tag is null, never a guess;
// - earnings per share only for years the newest annual report shows, so a stock split never looks like a change.

export interface YearNumbers {
  fiscal_year: number;
  period_end: string;
  revenue: number | null;
  net_income: number | null;
  operating_income: number | null;
  operating_cash_flow: number | null;
  free_cash_flow: number | null;
  cash: number | null;
  total_assets: number | null;
  equity: number | null;
  eps_diluted: number | null;
}

export interface QuarterNumbers {
  period_end: string;
  revenue: number | null;
  revenue_year_ago: number | null;
  net_income: number | null;
  net_income_year_ago: number | null;
}

export interface KeyNumbers {
  currency: string;
  years: YearNumbers[]; // oldest first
  quarter: QuarterNumbers | null; // null when the newest report is an annual one
}

export interface Fact {
  start?: string;
  end: string;
  val: number;
  accn: string;
  fy?: number | null;
  form: string;
  filed: string;
}

const MAX_YEARS = 5;
const DAY = 86_400_000;
const ANNUAL = /^(10-K|20-F|40-F)(\/A)?$/;
const QUARTERLY = /^10-Q(\/A)?$/;

const GAAP = {
  revenue: [
    "Revenues",
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "SalesRevenueNet",
    "SalesRevenueGoodsNet",
  ],
  net_income: ["NetIncomeLoss", "ProfitLoss"],
  operating_income: ["OperatingIncomeLoss"],
  operating_cash_flow: [
    "NetCashProvidedByUsedInOperatingActivities",
    "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
  ],
  capex: ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"],
  cash: [
    "CashAndCashEquivalentsAtCarryingValue",
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
  ],
  total_assets: ["Assets"],
  equity: ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"],
  eps_diluted: ["EarningsPerShareDiluted"],
};
type Field = keyof typeof GAAP;

const IFRS: Record<Field, string[]> = {
  revenue: ["Revenue"],
  net_income: ["ProfitLossAttributableToOwnersOfParent", "ProfitLoss"],
  operating_income: ["ProfitLossFromOperatingActivities"],
  operating_cash_flow: ["CashFlowsFromUsedInOperatingActivities"],
  capex: [
    "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities",
    "PurchaseOfPropertyPlantAndEquipment",
  ],
  cash: ["CashAndCashEquivalents"],
  total_assets: ["Assets"],
  equity: ["EquityAttributableToOwnersOfParent", "Equity"],
  eps_diluted: ["DilutedEarningsLossPerShare"],
};

const INSTANT = new Set<Field>(["cash", "total_assets", "equity"]);

type Taxonomy = Record<string, { units?: Record<string, unknown> } | undefined>;

function isFact(raw: unknown): raw is Fact {
  const f = raw as Partial<Fact> | null;
  return !!f && typeof f.end === "string" && typeof f.val === "number" && Number.isFinite(f.val) &&
    typeof f.accn === "string" && typeof f.form === "string" && typeof f.filed === "string";
}

export function length(f: Fact): number {
  return f.start ? (Date.parse(f.end) - Date.parse(f.start)) / DAY : 0;
}
export const isYear = (f: Fact) => length(f) >= 350 && length(f) <= 380;
const isQuarter = (f: Fact) => length(f) >= 80 && length(f) <= 100;

export class Reader {
  constructor(
    private taxonomy: Taxonomy,
    readonly names: Record<Field, string[]>,
    readonly currency: string,
  ) {}

  concept(name: string, forms: RegExp, unit = this.currency): Fact[] {
    const facts = this.taxonomy[name]?.units?.[unit];
    return Array.isArray(facts) ? facts.filter((f): f is Fact => isFact(f) && forms.test(f.form)) : [];
  }

  // Facts of each concept of a field, best concept first.
  all(field: Field, forms: RegExp, fits: (f: Fact) => boolean): Fact[] {
    const unit = field === "eps_diluted" ? `${this.currency}/shares` : this.currency;
    return this.names[field].flatMap((name) => this.concept(name, forms, unit)).filter(fits);
  }

  value(field: Field, forms: RegExp, fits: (f: Fact) => boolean): number | null {
    let best: Fact | undefined;
    // Best concept first, and only a later filing replaces it: so inside one filing the better concept wins.
    for (const fact of this.all(field, forms, fits)) {
      if (!best || fact.filed > best.filed) best = fact;
    }
    return best ? best.val : null;
  }
}

// The taxonomy and currency of the company's newest year. undefined: not the file we expect, or no year in it.
export function readerOf(companyFacts: unknown): Reader | undefined {
  const facts = (companyFacts as { facts?: Record<string, Taxonomy | undefined> } | null)?.facts;
  if (!facts || typeof facts !== "object") return undefined;
  let best: { reader: Reader; end: string; count: number } | undefined;
  for (const [key, names] of [["us-gaap", GAAP], ["ifrs-full", IFRS]] as const) {
    const taxonomy = facts[key];
    if (!taxonomy) continue;
    const units = new Set(
      [...names.revenue, ...names.net_income].flatMap((n) => Object.keys(taxonomy[n]?.units ?? {}))
        .filter((unit) => /^[A-Z]{3}$/.test(unit)),
    );
    for (const unit of units) {
      const reader = new Reader(taxonomy, names, unit);
      const years = [...reader.all("revenue", ANNUAL, isYear), ...reader.all("net_income", ANNUAL, isYear)];
      const end = years.reduce((max, f) => (f.end > max ? f.end : max), "");
      if (!end) continue;
      // The newest year decides, then the longer history (a convenience translation covers one year).
      if (!best || end > best.end || (end === best.end && years.length > best.count)) {
        best = { reader, end, count: years.length };
      }
    }
  }
  return best?.reader;
}

export function keyNumbersFrom(companyFacts: unknown): KeyNumbers | null {
  const reader = readerOf(companyFacts);
  if (!reader) return null;

  const anchors = [...reader.all("revenue", ANNUAL, isYear), ...reader.all("net_income", ANNUAL, isYear)];
  const ends = [...new Set(anchors.map((f) => f.end))].sort();
  // Two ends within 20 days are one year reported two ways; the later one stays.
  const yearEnds = ends.filter((end, i) => i === ends.length - 1 || daysBetween(end, ends[i + 1]) >= 20)
    .slice(-MAX_YEARS);
  const newestEnd = yearEnds[yearEnds.length - 1];
  const newestReports = new Set(anchors.filter((f) => f.end === newestEnd).map((f) => f.accn));

  const years: YearNumbers[] = [];
  for (const end of yearEnds) {
    const at = (field: Field) =>
      reader.value(
        field,
        ANNUAL,
        INSTANT.has(field) ? (f) => f.end === end && !f.start : (f) => f.end === end && isYear(f),
      );
    const cashFlow = at("operating_cash_flow");
    const capex = at("capex");
    const previous = years[years.length - 1];
    let fiscalYear = fiscalYearOf(anchors, end);
    if (previous && fiscalYear <= previous.fiscal_year) {
      fiscalYear = previous.fiscal_year +
        Math.max(1, Math.round(daysBetween(previous.period_end, end) / 365.25));
    }
    years.push({
      fiscal_year: fiscalYear,
      period_end: end,
      revenue: at("revenue"),
      net_income: at("net_income"),
      operating_income: at("operating_income"),
      operating_cash_flow: cashFlow,
      free_cash_flow: cashFlow !== null && capex !== null ? cashFlow - Math.abs(capex) : null,
      cash: at("cash"),
      total_assets: at("total_assets"),
      equity: at("equity"),
      eps_diluted: reader.value(
        "eps_diluted",
        ANNUAL,
        (f) => f.end === end && isYear(f) && newestReports.has(f.accn),
      ),
    });
  }
  return { currency: reader.currency, years, quarter: newestQuarter(reader, newestEnd) };
}

export function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / DAY;
}

// The fiscal year the company itself gave the report that first covered this period, when it is plausible.
function fiscalYearOf(anchors: Fact[], end: string): number {
  const calendar = Number(end.slice(0, 4));
  const first = anchors.filter((f) => f.end === end).sort((a, b) => a.filed.localeCompare(b.filed))[0];
  const isOwnReport = first && !anchors.some((f) => f.accn === first.accn && f.end > end);
  return isOwnReport && typeof first.fy === "number" && Math.abs(first.fy - calendar) <= 1
    ? first.fy
    : calendar;
}

function newestQuarter(reader: Reader, newestYearEnd: string): QuarterNumbers | null {
  const quarters = [
    ...reader.all("revenue", QUARTERLY, isQuarter),
    ...reader.all("net_income", QUARTERLY, isQuarter),
  ];
  const end = quarters.reduce((max, f) => (f.end > max ? f.end : max), "");
  if (!end || end <= newestYearEnd) return null;
  const now = (f: Fact) => isQuarter(f) && f.end === end;
  const yearAgo = (f: Fact) => isQuarter(f) && Math.abs(daysBetween(f.end, end) - 365) <= 15;
  return {
    period_end: end,
    revenue: reader.value("revenue", QUARTERLY, now),
    revenue_year_ago: reader.value("revenue", QUARTERLY, yearAgo),
    net_income: reader.value("net_income", QUARTERLY, now),
    net_income_year_ago: reader.value("net_income", QUARTERLY, yearAgo),
  };
}

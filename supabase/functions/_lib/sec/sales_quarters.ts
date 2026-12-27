// Sales by quarter from the SEC company facts file, for the Today page: the newest eight quarters, each with the same
// quarter a year before. The rules, because a wrong number is worse than none:
// - a quarter and its year-ago come from the company's own report on that quarter (its newest correction, if there is
//   one). That report shows both side by side, counted the same way. A later report repeats the quarter, sometimes
//   without a part of the company that was sold since: set against the older year-ago, that would look like a fall.
// - no report gives the sales of the fourth quarter. They are the year minus its first nine months: same tag, same first
//   day, and the nine months as they stood when the yearly report was filed.
// - a number is only ever compared with, or taken from, one with the same tag. Otherwise there is a gap.
import { isAllSales, REVENUE_CONTRACTS, REVENUE_TOTALS } from "./fact_pack/fields.ts";
import { withoutMisdated } from "./fact_pack/quarters.ts";
import { daysBetween, type Fact, isYear, length, type Reader, readerOf } from "./key_numbers.ts";

export interface SalesQuarter {
  start: string;
  end: string;
  sales: number;
  year_ago: number | null;
  year_ago_start: string | null;
  year_ago_end: string | null;
  // The day of the report that first gave these sales.
  filed: string;
  // The SEC's name for the number.
  tag: string;
}

const QUARTERS = 8;
// Eight quarters, the year before them, and the yearly report that covers the oldest one.
const WINDOW_DAYS = 1300;
const REPORTS = /^10-[KQ](\/A)?$/;

// Money that is not from contracts with customers, or a total that includes it. The tags for sales from contracts leave
// these out: at a bank they are only its fees, at an insurer only its service fees. So where this money is a real part
// of what comes in, a contract tag is not the company's sales, and without a `Revenues` total it has none here.
// Many ordinary companies use InterestIncomeExpenseNet for the little interest on their cash, hence "a real part".
const NOT_FROM_CONTRACTS = [
  "InterestIncomeExpenseNet",
  "InterestAndDividendIncomeOperating",
  "NoninterestIncome",
  "RevenuesNetOfInterestExpense",
  "PremiumsEarnedNet",
  "RegulatedAndUnregulatedOperatingRevenue",
];
const REAL_PART = 0.05;
// The reports of the last year, and the one before them that they are set against.
const LATELY_DAYS = 400;
// Two amounts this close are the same one, rounded another way.
const SAME = 0.005;

const differ = (a: number, b: number) => Math.abs(a - b) > Math.abs(b) * SAME;

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}

// 12 to 17 weeks: a few companies (PepsiCo, Costco) have a long fourth quarter.
const isQuarterLong = (days: number) => days >= 80 && days <= 120;
const isQuarter = (f: Fact) => isQuarterLong(length(f));
const isNineMonths = (f: Fact) => length(f) >= 230 && length(f) <= 300;
const isYearBefore = (before: string, end: string) => Math.abs(daysBetween(before, end) - 365) <= 15;
const isFourth = (nine: Fact, year: Fact) =>
  nine.start === year.start && isQuarterLong(daysBetween(nine.end, year.end) - 1);

// Oldest first. Empty: the company gave no total sales by quarter (foreign companies, many banks).
export function salesQuartersFrom(companyFacts: unknown): SalesQuarter[] {
  const reader = readerOf(companyFacts);
  if (!reader) return [];
  const byTag = new Map(
    reader.names.revenue.map((tag) => [
      tag,
      withoutMisdated(reader.concept(tag, REPORTS).filter((f) => f.start), true),
    ]),
  );
  const newest = [...byTag.values()].flat().reduce((max, f) => (f.end > max ? f.end : max), "");
  if (!newest) return [];
  const since = addDays(newest, -WINDOW_DAYS);
  for (const [tag, facts] of byTag) byTag.set(tag, facts.filter((f) => f.end >= since));

  const out = new Map<string, SalesQuarter>();
  for (const tag of totalTags(reader, byTag, since)) {
    for (const quarter of quartersOf(tag, byTag.get(tag)!)) {
      const held = out.get(quarter.end);
      // The better tag wins. Another one that gives the same amount may know the year before too.
      if (
        !held || (held.year_ago === null && quarter.year_ago !== null && !differ(quarter.sales, held.sales))
      ) {
        out.set(quarter.end, quarter);
      }
    }
  }
  return [...out.values()].sort((a, b) => a.end.localeCompare(b.end)).slice(-QUARTERS);
}

// The tags that stand for all the sales of this company, best first.
function totalTags(reader: Reader, byTag: Map<string, Fact[]>, since: string): string[] {
  const contract = REVENUE_CONTRACTS.filter((tag) => byTag.has(tag));
  // Plexus gives its quarters under two names, under one of them a thousand times too small.
  const isTooSmall = (f: Fact) =>
    contract.some((tag) => byTag.get(tag)!.some((b) => b.accn === f.accn && b.val === f.val * 1000 && f.val));
  for (const tag of contract) byTag.set(tag, byTag.get(tag)!.filter((f) => !isTooSmall(f)));
  const at = (f: Fact) => `${f.accn} ${f.start} ${f.end}`;
  const fromContracts = new Map<string, number>();
  for (const fact of contract.flatMap((tag) => byTag.get(tag)!)) {
    fromContracts.set(at(fact), Math.max(fact.val, fromContracts.get(at(fact)) ?? 0));
  }
  // One name for all the sales, never a mix: two of them often count differently (a broker's sales with and without the
  // interest it pays). The first that is as new as any, unless a report of the last year shows that it is not all the
  // sales. An older slip, such as one quarter given as zero, only loses that amount.
  const newestOf = (tags: string[]) =>
    tags.flatMap((tag) => byTag.get(tag) ?? []).reduce((max, f) => (f.end > max ? f.end : max), "");
  const newest = newestOf(reader.names.revenue);
  const beside = (f: Fact) => (name: string) =>
    reader.concept(name, REPORTS).find((b) => at(b) === at(f))?.val;
  // Three months alone, in a report that gives the year so far only from contracts: a single payment (Teva, 2025).
  const isAlone = (f: Fact, tag: string) => {
    const hasLonger = (name: string) =>
      byTag.get(name)?.some((o) => o.accn === f.accn && o.end === f.end && length(o) > 130);
    return REVENUE_TOTALS.includes(tag) && isQuarter(f) && !fromContracts.has(at(f)) && !hasLonger(tag) &&
      contract.some(hasLonger);
  };
  const slips = new Map([...REVENUE_TOTALS, ...contract].map((tag) => [
    tag,
    new Set((byTag.get(tag) ?? []).filter((f) => !isAllSales(f.val, tag, beside(f)) || isAlone(f, tag))),
  ]));
  const isTotal = (tag: string) =>
    ![...slips.get(tag) ?? []].some((f) => daysBetween(f.end, newest) < LATELY_DAYS);
  const total = [...REVENUE_TOTALS.filter((tag) => newestOf([tag]) === newest), reader.names.revenue[0]]
    .find(isTotal);
  for (const [tag, bad] of slips) byTag.set(tag, (byTag.get(tag) ?? []).filter((f) => !bad.has(f)));
  // One report gives both for the same months, and they are not the same.
  const isLess = (total ? [total] : REVENUE_TOTALS).some((tag) =>
    byTag.get(tag)!.some((f) => {
      const part = fromContracts.get(at(f));
      return part !== undefined && differ(part, f.val) && (!!total || f.val > part);
    })
  );
  const leavesOut = (tag: string) => {
    const facts = reader.concept(tag, REPORTS).filter((f) => f.end >= since);
    const beside = facts.filter((f) => fromContracts.has(at(f)));
    // Never side by side: nothing says how large it is, so it counts.
    return beside.length > 0
      ? beside.some((f) => f.val > 0 && f.val >= fromContracts.get(at(f))! * REAL_PART)
      : facts.length > 0;
  };
  return [...(total ? [total] : []), ...(isLess || NOT_FROM_CONTRACTS.some(leavesOut) ? [] : contract)];
}

interface OwnReport {
  fact: Fact;
  // The first report on this period; `fact` can be from a later correction.
  filed: string;
}

// The company's own report on each period, by the period's last day: the newest period in a filing is what the filing
// is about, the others are there to compare with.
function ownReports(facts: Fact[]): Map<string, OwnReport> {
  const about = new Map<string, Fact>();
  for (const fact of facts) {
    const seen = about.get(fact.accn);
    if (!seen || fact.end > seen.end) about.set(fact.accn, fact);
  }
  const out = new Map<string, OwnReport>();
  for (const fact of about.values()) {
    const seen = out.get(fact.end);
    out.set(fact.end, {
      fact: seen && seen.fact.filed >= fact.filed ? seen.fact : fact,
      filed: seen && seen.filed < fact.filed ? seen.filed : fact.filed,
    });
  }
  return out;
}

function quartersOf(tag: string, facts: Fact[]): SalesQuarter[] {
  const out = new Map<string, SalesQuarter>();
  const none = { year_ago: null, year_ago_start: null, year_ago_end: null };

  const quarters = facts.filter(isQuarter);
  // Nothing, from before the business was put into the company (Galaxy Digital, 2025). A later report gives the sales.
  const isEmpty = (f: Fact) => f.val === 0 && quarters.some((o) => o.val > 0 && o.end === f.end);
  for (const { fact, filed } of ownReports(quarters).values()) {
    if (isEmpty(fact)) continue;
    const before = quarters.find((f) => f.accn === fact.accn && isYearBefore(f.end, fact.end));
    out.set(fact.end, {
      start: fact.start!,
      end: fact.end,
      sales: fact.val,
      ...(before ? { year_ago: before.val, year_ago_start: before.start!, year_ago_end: before.end } : none),
      filed,
      tag,
    });
  }

  const years = facts.filter(isYear);
  const nines = facts.filter(isNineMonths);
  const ownYears = ownReports(years);
  const ownNines = ownReports(nines);
  // The report gives this earlier period another amount than the company's own report on it did.
  const changed = (before: Fact | undefined, own: Map<string, OwnReport>) => {
    const first = before && own.get(before.end)?.fact;
    return !!first && differ(before.val, first.val);
  };
  for (const { fact: year, filed } of ownYears.values()) {
    // A quarter the company gave itself is better than one worked out.
    if (out.has(year.end)) continue;
    const nine = nines.filter((f) => isFourth(f, year) && f.filed <= year.filed)
      .sort((a, b) => b.filed.localeCompare(a.filed))[0];
    if (!nine || year.val < nine.val) continue;
    const yearBefore = years.find((f) => f.accn === year.accn && isYearBefore(f.end, year.end));
    const nineBefore = nines.find((f) => f.accn === nine.accn && isYearBefore(f.end, nine.end));
    // The yearly report counts the year before in a new way and the last quarterly report did not yet, or the other way
    // round: then the two do not belong together this year either.
    if (changed(yearBefore, ownYears) !== changed(nineBefore, ownNines)) continue;
    const known = yearBefore && nineBefore && isFourth(nineBefore, yearBefore) &&
      yearBefore.val >= nineBefore.val;
    out.set(year.end, {
      start: addDays(nine.end, 1),
      end: year.end,
      sales: year.val - nine.val,
      ...(known
        ? {
          year_ago: yearBefore.val - nineBefore.val,
          year_ago_start: addDays(nineBefore.end, 1),
          year_ago_end: yearBefore.end,
        }
        : none),
      filed,
      tag,
    });
  }

  // A report without the year before: that quarter's own report, under the same tag.
  for (const quarter of out.values()) {
    if (quarter.year_ago !== null) continue;
    const before = [...out.values()].find((q) => isYearBefore(q.end, quarter.end));
    if (!before) continue;
    quarter.year_ago = before.sales;
    quarter.year_ago_start = before.start;
    quarter.year_ago_end = before.end;
  }
  return [...out.values()];
}

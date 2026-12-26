// The figures Scenario Stress scores a company on, from its newest yearly report in the SEC company facts file. Same
// rules as key_numbers.ts: a number belongs to its period, the latest filed value wins, and one the company did not tag
// is null, never a guess. Two years are only compared when both have the same tag, or two tags that gave the same amount
// for a year they share (Alphabet changed the tag of its sales in 2025, not the way it counts them).
import { daysBetween, type Fact, isYear, type Reader, readerOf, yearsOf } from "./key_numbers.ts";

export interface StressFacts {
  // The SEC's industry code. null: not given.
  sic: number | null;
  year_end: string;
  accession: string;
  sales: number | null;
  // The same number three years earlier, only when it is counted the same way.
  sales_before: number | null;
  equipment: number | null; // money spent on buildings and equipment
  equipment_before: number | null;
  operating_income: number | null;
  pretax_income: number | null;
  interest: number | null;
  profit_abroad: number | null;
  profit_at_home: number | null;
  fuel: number | null;
  // The biggest fall in yearly sales since 2008, as the report on that year showed it. null: no fall, or no history.
  worst_fall: { year_end: string; change: number } | null;
  // How many yearly changes were looked at.
  years_compared: number;
}

const ANNUAL = /^(10-K|20-F|40-F)(\/A)?$/;
const YEARS_BACK = 3;
// Two amounts this close are the same one, rounded another way.
const SAME = 0.005;
const FIRST_YEAR = "2008-06-30";
const BEFORE_TAX = "IncomeLossFromContinuingOperationsBeforeIncomeTaxes";
const TAGS = {
  pretax: [
    `${BEFORE_TAX}ExtraordinaryItemsNoncontrollingInterest`,
    `${BEFORE_TAX}MinorityInterestAndIncomeLossFromEquityMethodInvestments`,
  ],
  interest: ["InterestExpense", "InterestExpenseNonoperating", "InterestExpenseDebt", "InterestPaidNet"],
  abroad: [`${BEFORE_TAX}Foreign`],
  home: [`${BEFORE_TAX}Domestic`],
  fuel: ["FuelCosts", "AircraftFuel"],
};

const isYearsBefore = (before: string, end: string, years: number) =>
  Math.abs(daysBetween(before, end) - years * 365.25) <= 15;

// They share at least one year, and agree on every year they share.
function sameAmounts(a: Map<string, number>, b: Map<string, number>): boolean {
  const shared = [...a].filter(([day]) => b.has(day));
  return shared.length > 0 &&
    shared.every(([day, val]) => Math.abs(val - b.get(day)!) <= Math.abs(val) * SAME);
}

export function sicOf(submissions: unknown): number | null {
  const sic = Number((submissions as { sic?: unknown } | null)?.sic);
  return Number.isInteger(sic) && sic > 0 ? sic : null;
}

export function stressFactsFrom(companyFacts: unknown, sic: number | null): StressFacts | null {
  const reader = readerOf(companyFacts);
  if (!reader) return null;
  const yearly = (tag: string) => reader.concept(tag, ANNUAL).filter(isYear);
  const latest = (facts: Fact[]) =>
    facts.reduce<Fact | undefined>((best, f) => (!best || f.filed > best.filed ? f : best), undefined);

  const anchors = [...reader.names.revenue, ...reader.names.net_income].flatMap(yearly);
  const end = anchors.reduce((max, f) => (f.end > max ? f.end : max), "");
  const report = latest(anchors.filter((f) => f.end === end));
  if (!report) return null;

  const at = (tags: string[]): number | null => {
    for (const tag of tags) {
      const found = latest(yearly(tag).filter((f) => f.end === end));
      if (found) return found.val;
    }
    return null;
  };
  // The first tag that gives the newest year, and what was counted the same way three years earlier.
  const pair = (tags: string[]): [now: number | null, before: number | null] => {
    const series = tags.map((tag) => {
      const facts = yearly(tag);
      const ends = [...new Set(facts.map((f) => f.end))];
      return new Map(ends.map((day) => [day, latest(facts.filter((f) => f.end === day))!.val]));
    });
    const valueBefore = (values: Map<string, number>) =>
      [...values].find(([day]) => isYearsBefore(day, end, YEARS_BACK))?.[1];
    let only: number | null = null;
    for (const values of series) {
      const now = values.get(end);
      if (now === undefined) continue;
      const alike = series.filter((other) => other === values || sameAmounts(values, other));
      for (const other of [values, ...alike]) {
        const before = valueBefore(other);
        if (before !== undefined) return [now, before];
      }
      only ??= now;
    }
    return [only, null];
  };

  // The Deep Dive's rules say whether these are what their names promise (a bank's fees are not its sales).
  const year = yearsOf(companyFacts)!.annual.find((row) => row.period_end === end);
  const none: [null, null] = [null, null];
  const [sales, salesBefore] = year?.revenue === undefined ? none : pair(reader.names.revenue);
  const [equipment, equipmentBefore] = year?.capex === undefined ? none : pair(reader.names.capex);
  return {
    sic,
    year_end: end,
    accession: report.accn,
    sales,
    sales_before: salesBefore,
    equipment: equipment === null ? null : Math.abs(equipment),
    equipment_before: equipmentBefore === null ? null : Math.abs(equipmentBefore),
    operating_income: year?.operating_income ?? null,
    pretax_income: at(TAGS.pretax),
    interest: at(TAGS.interest),
    profit_abroad: at(TAGS.abroad),
    profit_at_home: at(TAGS.home),
    fuel: at(TAGS.fuel),
    ...salesHistory(reader),
  };
}

// Each year against the one before, both from the first report on that year: a part of the company sold later, or a new
// way of counting, does not look like a fall.
function salesHistory(reader: Reader): Pick<StressFacts, "worst_fall" | "years_compared"> {
  const changes = new Map<string, { filed: string; change: number }>();
  for (const tag of reader.names.revenue) {
    const facts = reader.concept(tag, ANNUAL).filter(isYear);
    const byReport = new Map<string, Fact[]>();
    for (const f of facts) byReport.set(f.accn, [...byReport.get(f.accn) ?? [], f]);
    for (const inReport of byReport.values()) {
      const now = inReport.reduce((max, f) => (f.end > max.end ? f : max));
      const before = inReport.find((f) => isYearsBefore(f.end, now.end, 1));
      if (!before || before.val <= 0 || now.end < FIRST_YEAR) continue;
      const held = changes.get(now.end);
      // The better tag comes first and stays, unless another report on that year came earlier.
      if (!held || now.filed < held.filed) {
        changes.set(now.end, { filed: now.filed, change: now.val / before.val - 1 });
      }
    }
  }
  let worst: StressFacts["worst_fall"] = null;
  for (const [year_end, { change }] of changes) {
    if (change < (worst?.change ?? 0)) worst = { year_end, change };
  }
  return { worst_fall: worst, years_compared: changes.size };
}

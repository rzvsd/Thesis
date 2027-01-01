// Copy of apps/dexter-worker/src/fact-pack/linked.ts, kept the same by its tests/fact-pack/copy.test.ts. Change that file, then copy it here.
// One rule for every figure that the page compares from year to year: two years stand side by side only where the company
// itself put them side by side, in one report. A report prints the year before again, counted the same way: on the same
// shares after a split, without a business it sold since, in the same currency. Figures of two reports that were never
// printed together can differ for all of these reasons, and each one reads as a change in the business that never was.
//
// So each row is tested against the row after it, from the newest year back: does one report give both amounts? Where
// none does, the older years are named as `unlinked` for that figure. They stay in the pack as the reports gave them, and
// the Deep Dive does not put them beside the newer years: it says less. Nothing here changes an amount, with one
// exception: the average number of shares is read in the newest report that gives it, so that it is on today's shares.
import type { FieldName, FieldSpec } from "./fields.ts";
import type { AnnualFacts, QuarterFacts } from "../../reports/deep_dive_v2/fact_pack.ts";

/** What each report gives for a field and a period end, by the report's number. */
export type Given = Map<string, { value: number; filed: string; concept: string }>;
/** With `concept`: only what the reports give under that name, also where a report's other figures do not confirm it as
 *  this field. */
export type ValuesOf = (field: FieldName, end: string, concept?: string) => Given;

const MONEY: FieldName[] = ["revenue", "net_income", "operating_income", "operating_cash_flow", "capex"];
/** Counted per share: a later report may give them on the shares after a split, and then both years by the same ratio. */
const PER_SHARE: FieldName[] = ["shares_diluted", "eps_diluted"];
/** Counted on one day. A balance sheet gives the same day of the year before beside it. The debt is a sum of lines, and
 *  so can the others be: the lines of the newer year are read for both days, in one report. */
export const ON_A_DAY: FieldName[] = ["cash", "short_term_investments", "debt_total"];
/** The count that the page follows. No report before this rule read it, so it is taken as the newest report gives it. */
const FOLLOWED: FieldName = "shares_basic";
/** What is worked out from a linked figure goes with it. */
const WITH: Partial<Record<FieldName, FieldName[]>> = {
  revenue: ["gross_profit"],
  net_income: ["pretax_income", "income_tax"],
  operating_cash_flow: ["free_cash_flow" as FieldName],
  capex: ["free_cash_flow" as FieldName],
};

/** How far two reports may be apart on one year and still count it the same way: 5% for money, as for sales counted anew
 *  (RECOUNT in companyfacts.ts), and rounding for a count of shares. */
const MONEY_APART = 0.05;
const SHARES_APART = 0.01;
const apartOf = (
  field: FieldName,
) => (field === "shares_diluted" || field === FOLLOWED ? SHARES_APART : MONEY_APART);
const within = (a: number, b: number, share: number) =>
  Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * share;

/** Small splits that companies do: 11 for 10, 6 for 5, 5 for 4, two of 5 for 4, two of 3 for 2 (Heico, DECISIONS D42). */
const SMALL_SPLITS = [1.1, 1.2, 1.25, 1.5625, 2.25];

/** A split or a regrouping of shares, as the ratio it was done at: 2 for 1, 3 for 2, 5 for 4, 1 for 40. Any other ratio is
 *  a new way of counting. */
export function splitRatio(ratio: number): number | undefined {
  if (!(ratio > 0)) return undefined;
  const up = ratio > 1 ? ratio : 1 / ratio;
  const small = SMALL_SPLITS.find((one) => within(up, one, 0.004));
  const halves = Math.round(up * 2);
  const isWhole = halves >= 3 && halves <= 400 && Math.abs(up * 2 - halves) <= 0.02 * halves;
  const clean = small ?? (isWhole ? halves / 2 : undefined);
  if (clean === undefined) return undefined;
  return ratio > 1 ? clean : 1 / clean;
}

interface Pair {
  from: number;
  to: number;
  filed: string;
}

/** The reports that give both period ends under one name, newest first. */
function pairs(valuesOf: ValuesOf, field: FieldName, earlier: string, later: string): Pair[] {
  // The newer year is tested against the rest of its report. The year before stands in the same report under the same
  // name, so it means the same, also where the report gives less around it to test it by.
  const before = new Map<string, Given>();
  const out: Pair[] = [];
  for (const [report, to] of valuesOf(field, later)) {
    if (!before.has(to.concept)) before.set(to.concept, valuesOf(field, earlier, to.concept));
    const from = before.get(to.concept)!.get(report);
    if (from) out.push({ from: from.value, to: to.value, filed: to.filed });
  }
  return out.sort((a, b) => (a.filed < b.filed ? 1 : a.filed > b.filed ? -1 : 0));
}

/** Does one balance sheet give both days with the amounts of the rows? Read as the reports name the figure, and on the
 *  lines that make up the amount of either year: a line that was empty in one of the two is named only in the other. */
function isOnOneSheet(valuesOf: ValuesOf, field: FieldName, older: AnnualFacts, row: AnnualFacts): boolean {
  const found = pairs(valuesOf, field, older.period_end, row.period_end);
  for (const lines of new Set([row.concepts?.[field], older.concepts?.[field]])) {
    if (!lines) continue;
    const before = valuesOf(field, older.period_end, lines);
    for (const [report, to] of valuesOf(field, row.period_end, lines)) {
      const from = before.get(report);
      if (from) found.push({ from: from.value, to: to.value, filed: to.filed });
    }
  }
  const [own, newer] = [older[field] as number, row[field] as number];
  return found.some((pair) => isSameOn(older, pair.from, own) && isSameOn(row, pair.to, newer));
}

/** Part of the cash, investments and debt of a day, taken together, that an amount may be off by: the three are read as
 *  one figure, what is owed beyond the cash. Crown Castle's cash of 119 million is 100 in the next report, beside a debt
 *  of 24 billion. */
const OF_THE_DAY = 0.03;
function isSameOn(row: AnnualFacts, a: number, b: number): boolean {
  const all = ON_A_DAY.reduce((sum, name) => sum + Math.abs((row[name] as number | undefined) ?? 0), 0);
  return within(a, b, MONEY_APART) || Math.abs(a - b) <= all * OF_THE_DAY;
}

/** Does a report give the day another amount than the row has? Many notes name a day only in its own year's report, so
 *  no sheet has both days under that name. The amount then stands while no report says otherwise: a business sold
 *  since, or cash counted anew, shows as a second amount for the same day (Dollar Tree, 2023: 685 million, then 425). */
function isContested(valuesOf: ValuesOf, field: FieldName, older: AnnualFacts): boolean {
  const own = older[field] as number;
  const lines = older.concepts?.[field];
  const given = [...valuesOf(field, older.period_end).values()];
  if (lines) given.push(...valuesOf(field, older.period_end, lines).values());
  return given.some((one) => !isSameOn(older, one.value, own));
}

/** Does one report give both amounts? For shares and amounts per share it may give both before a split that the rows are
 *  already past. */
function isLinked(found: Pair[], older: number, newer: number, field: FieldName): boolean {
  const apart = apartOf(field);
  return found.some((pair) => {
    if (within(pair.to, newer, apart) && within(pair.from, older, apart)) return true;
    if (!PER_SHARE.includes(field) || pair.to === 0) return false;
    // Both years by one ratio: the same comparison on other shares, also for a split of an odd ratio that the pack
    // found by its own evidence (splits.ts).
    const ratio = newer / pair.to;
    return ratio > 0 && !within(ratio, 1, apart) && within(pair.from * ratio, older, SHARES_APART * 2);
  });
}

/** The year before `value`, as a report gives it beside that very amount, or beside the amount before a split: then it
 *  is brought onto the shares of today. `own` is what the year's own report said: the two agree, but for a split. */
function before(found: Pair[], value: number, own: number | undefined): number | undefined {
  for (const pair of found) {
    if (!(pair.from > 0) || !(pair.to > 0)) continue;
    const ratio = within(pair.to, value, SHARES_APART) ? 1 : splitRatio(value / pair.to);
    if (ratio === undefined) continue;
    const linked = Math.round(pair.from * ratio);
    const agrees = own === undefined || within(linked, own, MONEY_APART) ||
      splitRatio(linked / own) !== undefined;
    return agrees ? linked : undefined;
  }
  return undefined;
}

const YEAR_DAYS = 400;
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/** Tests each row against the row after it and names on each older row the figures that no report links to the newer
 *  years (`unlinked`). Changes the rows. */
export function linkYears(annual: AnnualFacts[], valuesOf: ValuesOf): void {
  const unlinked = annual.map(() => new Set<string>());
  for (const field of [...MONEY, ...ON_A_DAY, ...PER_SHARE, FOLLOWED]) {
    let k = annual.length - 1;
    // The newest year with the figure: a single missing year at the end does not hide the history.
    while (k >= 0 && annual[k]![field] === undefined) k -= 1;
    for (; k > 0; k--) {
      const [row, older] = [annual[k]!, annual[k - 1]!];
      const [newer, own] = [row[field] as number, older[field] as number | undefined];
      if (daysApart(older.period_end, row.period_end) > YEAR_DAYS) break;
      if (ON_A_DAY.includes(field)) {
        // A year without the line is no break: most companies have no investments, or no debt, in some years.
        if (own === undefined || newer === undefined) continue;
        if (isOnOneSheet(valuesOf, field, older, row) || !isContested(valuesOf, field, older)) continue;
        break;
      }
      const found = pairs(valuesOf, field, older.period_end, row.period_end);
      if (field === FOLLOWED) {
        const linked = before(found, newer, own);
        if (linked === undefined) break;
        older[field] = linked;
      } else if (own === undefined || !isLinked(found, own, newer, field)) {
        break;
      }
    }
    for (let j = 0; j < k; j++) {
      for (const name of [field, ...(WITH[field] ?? [])]) {
        if (annual[j]![name] !== undefined) unlinked[j]!.add(name);
      }
    }
  }
  annual.forEach((row, j) => {
    if (unlinked[j]!.size > 0) row.unlinked = [...unlinked[j]!];
  });
}

/** An amount over a time, as one report gives it under one name. */
export interface Printed {
  name: string;
  start: string;
  end: string;
  value: number;
}

export type QuarterField =
  | "revenue"
  | "operating_income"
  | "net_income"
  | "eps_diluted"
  | "operating_cash_flow"
  | "capex";
const QUARTERLY: QuarterField[] = [
  "revenue",
  "operating_income",
  "net_income",
  "eps_diluted",
  "operating_cash_flow",
  "capex",
];
const QUARTER_WITH: Partial<Record<QuarterField, Array<keyof QuarterFacts>>> = {
  revenue: ["gross_profit"],
  operating_cash_flow: ["free_cash_flow"],
  capex: ["free_cash_flow"],
};
const lengthOf = (one: { start: string; end: string }) => daysApart(one.start, one.end);
const isQuarter = (length: number) => length >= 75 && length <= 118;
/** Cash paid for equipment stands below zero in many reports, and above it in the rows. Every other figure keeps its
 *  sign: a loss is not the profit of the same size. */
const alike = (a: number, b: number, field: QuarterField) =>
  field === "capex" ? within(Math.abs(a), Math.abs(b), MONEY_APART) : within(a, b, MONEY_APART);

/** The same rule for a quarter and the same quarter a year before: the quarter's own report gives both, as three months
 *  or, for the cash flows, as the months of the year so far (the row and the quarters before it add up to them). Where
 *  it does not, the quarter names the figure as `unlinked`: Bloom Energy's loss of 0.10 a share stands as 100 in the
 *  SEC's file for the report of that quarter, and as 0.10 in the report a year later. Changes the rows. */
export function linkQuarters(
  quarters: QuarterFacts[],
  printedIn: (report: string) => Printed[],
  /** The names a figure goes by in the SEC's file: only they say what the report gives for it. */
  namesOf: (field: QuarterField) => string[],
): void {
  const soFar = (row: QuarterFacts, field: QuarterField): number | undefined => {
    const parts = quarters.filter((one) =>
      one.fiscal_year === row.fiscal_year && one.fiscal_quarter <= row.fiscal_quarter
    );
    if (parts.length !== row.fiscal_quarter || parts.some((one) => one[field] === undefined)) {
      return undefined;
    }
    return parts.reduce((sum, one) => sum + one[field]!, 0);
  };
  for (const row of quarters) {
    const before = quarters.find(
      (one) => one.fiscal_year === row.fiscal_year - 1 && one.fiscal_quarter === row.fiscal_quarter,
    );
    if (!before || !row.accession) continue;
    const printed = printedIn(row.accession);
    /** Both quarters under one name, over as many days. */
    const both = (names: string[], fits: (length: number) => boolean): Array<[number, number]> =>
      printed
        .filter((now) => names.includes(now.name) && now.end === row.period_end && fits(lengthOf(now)))
        .flatMap((now) => {
          const then = printed.find(
            (one) =>
              one.name === now.name && one.end === before.period_end &&
              Math.abs(lengthOf(one) - lengthOf(now)) <= 8,
          );
          return then ? [[then.value, now.value] as [number, number]] : [];
        });
    const unlinked = new Set<string>();
    for (const field of QUARTERLY) {
      const [then, now] = [before[field], row[field]];
      if (then === undefined || now === undefined) continue;
      // The profit per share of a fourth quarter is worked out (quarters.ts): no report gives it.
      if (field === "eps_diluted" && row.fiscal_quarter === 4) continue;
      const names = namesOf(field);
      const months = both(names, isQuarter);
      const year = both(
        names,
        (length) => Math.abs(length - row.fiscal_quarter * 91) <= 14 + row.fiscal_quarter,
      );
      const isGiven = months.some(([a, b]) => {
        if (alike(a, then, field) && alike(b, now, field)) return true;
        // Both on the shares before a split that the rows are already past.
        const ratio = field === "eps_diluted" && b !== 0 ? now / b : 1;
        return ratio > 0 && !within(ratio, 1, MONEY_APART) && within(a * ratio, then, SHARES_APART * 2);
      });
      const [sumThen, sumNow] = [soFar(before, field), soFar(row, field)];
      const isAdded = field !== "eps_diluted" && sumThen !== undefined && sumNow !== undefined &&
        year.some(([a, b]) => alike(a, sumThen, field) && alike(b, sumNow, field));
      if (isGiven || isAdded) continue;
      for (const name of [field, ...(QUARTER_WITH[field] ?? [])]) {
        if (row[name] !== undefined) unlinked.add(name);
      }
    }
    if (unlinked.size > 0) row.unlinked = [...unlinked];
  }
}

/** The printed amounts of a report with what a figure's rule adds to a line: the software beside the equipment
 *  (fields.ts). The rows count it, so the report has to be read the same way. */
export function addedUp(
  printedIn: (report: string) => Printed[],
  names: string[],
  less: FieldSpec["less"],
): (report: string) => Printed[] {
  return (report) => {
    const all = printedIn(report);
    return all.map((one) => {
      if (!less || !names.includes(one.name)) return one;
      const beside = (name: string) =>
        all.find((other) => other.name === name && other.start === one.start && other.end === one.end)?.value;
      const off = less(one.value, one.name, beside);
      return off ? { ...one, value: one.value - off } : one;
    });
  };
}

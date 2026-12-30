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
import type { FieldName } from "./fields.ts";
import type { AnnualFacts } from "../../reports/deep_dive_v2/fact_pack.ts";

/** What each report gives for a field and a period end, by the report's number. */
export type Given = Map<string, { value: number; filed: string; concept: string }>;
/** With `concept`: only what the reports give under that name, also where a report's other figures do not confirm it as
 *  this field. */
export type ValuesOf = (field: FieldName, end: string, concept?: string) => Given;

const MONEY: FieldName[] = ["revenue", "net_income", "operating_income", "operating_cash_flow", "capex"];
/** Counted per share: a later report may give them on the shares after a split, and then both years by the same ratio. */
const PER_SHARE: FieldName[] = ["shares_diluted", "eps_diluted"];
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
) => (field === "eps_diluted" || MONEY.includes(field) ? MONEY_APART : SHARES_APART);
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
  for (const field of [...MONEY, ...PER_SHARE, FOLLOWED]) {
    let k = annual.length - 1;
    // The newest year with the figure: a single missing year at the end does not hide the history.
    while (k >= 0 && annual[k]![field] === undefined) k -= 1;
    for (; k > 0; k--) {
      const [row, older] = [annual[k]!, annual[k - 1]!];
      const [newer, own] = [row[field] as number, older[field] as number | undefined];
      if (daysApart(older.period_end, row.period_end) > YEAR_DAYS) break;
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

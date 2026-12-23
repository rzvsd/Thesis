// Test data only: a small company facts file, built from a list of quarters the way real reports repeat them.
import { addDays } from "./sales_quarters.ts";

export interface TestFact {
  start: string;
  end: string;
  val: number;
  accn: string;
  form: string;
  filed: string;
}

export type Period = [start: string, end: string, sales: number];

// Quarters in a row, the first one the first quarter of a fiscal year. A quarterly report comes 30 days after its
// quarter with the quarter, the year so far, and both a year before; a yearly one after 50 days with three years.
export function reportsOf(quarters: Period[], name = "r"): TestFact[] {
  const out: TestFact[] = [];
  const sum = (from: number, to: number) => quarters.slice(from, to + 1).reduce((all, q) => all + q[2], 0);
  quarters.forEach(([, end], i) => {
    const yearly = i % 4 === 3;
    const filed = addDays(end, yearly ? 50 : 30);
    const add = (from: number, to: number) => {
      if (from < 0) return;
      out.push({
        start: quarters[from][0],
        end: quarters[to][1],
        val: sum(from, to),
        accn: `${name}-${end}`,
        form: yearly ? "10-K" : "10-Q",
        filed,
      });
    };
    const first = i - (i % 4);
    if (yearly) return [first, first - 4, first - 8].forEach((from) => add(from, from + 3));
    add(i, i);
    add(i - 4, i - 4);
    if (i > first) {
      add(first, i);
      add(first - 4, i - 4);
    }
  });
  return out;
}

// Calendar quarters from the first quarter of `year`.
export function calendarQuarters(year: number, sales: number[]): Period[] {
  const days = [["01-01", "03-31"], ["04-01", "06-30"], ["07-01", "09-30"], ["10-01", "12-31"]];
  return sales.map((val, i) => {
    const [start, end] = days[i % 4];
    const y = year + Math.floor(i / 4);
    return [`${y}-${start}`, `${y}-${end}`, val];
  });
}

// Quarters of whole weeks, one after the other.
export function weekQuarters(start: string, rows: Array<[weeks: number, sales: number]>): Period[] {
  let from = start;
  return rows.map(([weeks, val]) => {
    const end = addDays(from, weeks * 7 - 1);
    const period: Period = [from, end, val];
    from = addDays(end, 1);
    return period;
  });
}

export function factsFile(byTag: Record<string, TestFact[]>): unknown {
  const tags = Object.entries(byTag).map(([tag, facts]) => [tag, { units: { USD: facts } }]);
  return { facts: { "us-gaap": Object.fromEntries(tags) } };
}

export const CONTRACTS = "RevenueFromContractWithCustomerExcludingAssessedTax";

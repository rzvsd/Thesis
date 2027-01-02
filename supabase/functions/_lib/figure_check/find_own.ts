// Lines under words of the company's own, where the usual words find none. Never sure: such a line only confirms an
// amount that is the same, it cannot call ours wrong.
import { belowZero, type Found, foundOn, NOT_USED, plain, type Rule, USED } from "./find.ts";
import type { Page, Row } from "./page.ts";

const SALES_WORD = /\b(revenues?|sales)\b/i;
const NOT_SALES =
  /interest|invest|gains?|income|per share|%|percent|deferred|related part|affiliat|cost|expense/i;

// Sales under words of the company's own: "Collaboration revenue", "Total subscription revenue", "Rental and other
// property revenues". Only where the top of the statement, above the first cost, has one such line: two of them
// are parts, and we cannot say which is the whole. Never sure: it only confirms an amount that is the same.
// A distiller prints "Sales", the excise taxes and then "Net sales": the last is what it keeps.
export function onlySales(page: Page | undefined, rows: Row[], at: number): Found[] {
  if (!page || page.unit === 0) return [];
  if (page.rows.some((row) => !row.part && row.unread && SALES_WORD.test(row.label))) return [];
  const costs = rows.findIndex((row) => /\b(costs?|expenses?)\b/i.test(row.label));
  if (costs < 1) return [];
  const top = rows.slice(0, costs);
  const lines = top.filter((row) => SALES_WORD.test(plain(row.label)) && !NOT_SALES.test(plain(row.label)));
  // Two lines are two parts, also with the same amount.
  if (lines.length === 1) return [foundOn(page, lines[0]!, at, "money", false)];
  const gross = top.findIndex((row) => /^sales$/i.test(row.label));
  const taxes = top.findIndex((row) => /^(less:? )?excise taxes?$/i.test(row.label));
  const net = top.findIndex((row) => /^net sales$/i.test(row.label));
  const isLess = gross >= 0 && gross < taxes && taxes < net && lines.length === 2 &&
    Math.abs(top[gross]!.values[at]! - Math.abs(top[taxes]!.values[at]!) - top[net]!.values[at]!) <= 1;
  return isLess ? [foundOn(page, top[net]!, at, "money", false)] : [];
}

// A report under the world's rules prints "Net cash generated from operating activities" twice: before interest and
// tax, and after them. The lower one is the figure. Not sure: it only confirms an amount that is the same.
export function lastCash(page: Page, at: number, rule: Rule): Found | null {
  const words = /^net cash (flows? )?(generated|provided|used|from|\().*operating activities$/i;
  const lines = page.rows.filter((row) =>
    !row.part && words.test(plain(row.label)) && !rule.not!.test(plain(row.label)) &&
    !rule.notUnder!.test(row.under)
  );
  if (lines.length < 2 || lines.some((row) => row.unread || row.values[at] === null)) return null;
  return belowZero({ ...foundOn(page, lines.at(-1)!, at, "money", false) }, USED, NOT_USED);
}

// nVent prints the cash from what goes on, the cash from what it sold, and below them their sum under the words of
// the first line again. Where the third line is the sum of the two above it, it is the total, whatever it is called.
// Not sure: it only confirms an amount that is the same.
export function cashWithSold(page: Page, at: number): Found | null {
  const rows = page.rows.filter((row) => !row.part);
  const words = /^net cash .*operating activities.*/i;
  const sold = rows.findIndex((row) => words.test(plain(row.label)) && /discontinued/i.test(row.label));
  const [goesOn, part, total] = [rows[sold - 1], rows[sold], rows[sold + 1]];
  if (sold < 1 || !goesOn || !part || !total) return null;
  if (![goesOn, total].every((row) => words.test(plain(row.label)) && !/discontinued/i.test(row.label))) {
    return null;
  }
  const all = [goesOn, part, total];
  if (all.some((row) => row.unread || row.values.some((value) => value === null))) return null;
  // In every column: one that fits by chance is no proof.
  const adds = total.values.every((value, k) =>
    Math.abs(goesOn.values[k]! + part.values[k]! - value!) <= 0.11
  );
  // Cash "used", printed without brackets, is below zero, as on every other line of this figure.
  return adds && total.values.length > 0
    ? belowZero(foundOn(page, total, at, "money", false), USED, NOT_USED)
    : null;
}

// Etsy calls its own "Website and app development".
const SOFTWARE = /software|website|\bapp\b/i;
const SPENT =
  /capitali[sz]|develop|internal[- ]use|purchas|additions?|acqui|payments?|invest|expenditures?|costs?/i;
const NOT_SPENT =
  /amorti[sz]|deprecia|impair|proceeds|sales? of|dispos|write|business|compan|unpaid|not yet paid|accrued|payable|non-?cash|stock-based|share-based|included in/i;

// The pack counts the software a company builds or buys for itself as investment (fields.ts), and the report prints it
// on a line of its own below the equipment. Both lines together are a second reading of the figure. Not sure: it only
// confirms an amount that is the same.
export function withSoftware(plant: Found, page: Page | undefined, rows: Row[], at: number): Found | null {
  if (!page || page.unit === 0 || plant.workedOut) return null;
  const lines = rows.filter((row) =>
    SOFTWARE.test(row.label) && SPENT.test(row.label) && !NOT_SPENT.test(row.label) &&
    !/operating|non-?cash|supplemental/i.test(row.under) && row.label !== plant.label &&
    (row.values[at] ?? 0) !== 0
  );
  // The same words twice are a line and its total.
  if (lines.length === 0 || new Set(lines.map((row) => row.label)).size < lines.length) return null;
  const more = lines.map((row) => foundOn(page, row, at, "money", false));
  return {
    value: Math.abs(plant.value) + more.reduce((sum, one) => sum + Math.abs(one.value), 0),
    label: [plant, ...more].map((one, k) => `${k > 0 ? "plus " : ""}${one.label}`).join(", "),
    tag: [plant, ...more].map((one) => one.tag).join(" + "),
    digit: [plant, ...more].reduce((sum, one) => sum + one.digit, 0),
    sure: false,
    workedOut: true,
  };
}

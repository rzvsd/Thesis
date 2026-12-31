// Lines under words of the company's own, where the usual words find none. Never sure: such a line only confirms an
// amount that is the same, it cannot call ours wrong.
import { belowZero, type Found, foundOn, NOT_USED, plain, type Rule, USED } from "./find.ts";
import type { Page, Row } from "./page.ts";

const SALES_WORD = /\b(revenues?|sales)\b/i;
const NOT_SALES =
  /interest|invest|gains?|income|per share|%|percent|deferred|related part|affiliat|cost|expense/i;

// Sales under words of the company's own: "Collaboration revenue", "Total subscription revenue", "Rental and other
// property revenues". Only where the top of the statement, above the first cost, has one such amount: two of them
// are parts, and we cannot say which is the whole. Never sure: it only confirms an amount that is the same.
// A distiller prints "Sales", the excise taxes and then "Net sales": the last is what it keeps.
export function onlySales(page: Page | undefined, rows: Row[], at: number): Found[] {
  if (!page || page.unit === 0) return [];
  if (page.rows.some((row) => !row.part && row.unread && SALES_WORD.test(row.label))) return [];
  const costs = rows.findIndex((row) => /\b(costs?|expenses?)\b/i.test(row.label));
  if (costs < 1) return [];
  const top = rows.slice(0, costs);
  const lines = top.filter((row) => SALES_WORD.test(plain(row.label)) && !NOT_SALES.test(plain(row.label)));
  const amounts = new Set(lines.map((row) => row.values[at]));
  if (amounts.size === 1) return [foundOn(page, lines[0]!, at, "money", false)];
  const gross = top.findIndex((row) => /^sales$/i.test(row.label));
  const taxes = top.findIndex((row) => /^(less:? )?excise taxes?$/i.test(row.label));
  const net = top.findIndex((row) => /^net sales$/i.test(row.label));
  const isLess = gross >= 0 && gross < taxes && taxes < net && amounts.size === 2 &&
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

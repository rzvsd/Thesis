// For how many companies can we answer the questions of "Before you buy" (harness task T-01)? Reads the newest two
// yearly reports of each and says what was found. Started with the flag --before-buy, see README.md.
import { filingHtmlToText } from "../../apps/dexter-worker/src/section-sources/filing-html.ts";
import { type Customers, customersIn } from "../../supabase/functions/_lib/before_buy/customers.ts";
import { newParagraphs, riskPages } from "../../supabase/functions/_lib/before_buy/risk_pages.ts";
import type { CompanyFactsJson } from "../../supabase/functions/_lib/sec/fact_pack/companyfacts.ts";
import { filerOf } from "../../supabase/functions/_lib/sec/fact_pack/successors.ts";
import type { Listed } from "./list.ts";
import { facts, read, yearlyReports } from "./sec.ts";

export interface Found {
  ticker: string;
  form: string;
  customers: Customers;
  /** Characters of the risk pages, this year and last. null: not found. */
  risks: [number | null, number | null];
  newRisks: number;
  goods: number | null;
  bills: number | null;
  sales: number | null;
}

// Wide lists of names, only to see for how many companies the numbers exist. What is shown gets its own rules.
const NAMES = {
  sales: [
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "Revenues",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "Revenue",
  ],
  goods: ["InventoryNet", "InventoryNetOfAllowancesCustomerAdvancesAndProgressBillings", "Inventories"],
  bills: [
    "AccountsReceivableNetCurrent",
    "ReceivablesNetCurrent",
    "AccountsAndOtherReceivablesNetCurrent",
    "TradeAndOtherCurrentReceivables",
    "CurrentTradeReceivables",
  ],
};
const DAY = 86_400_000;
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;

/** Growth in percent of the first name that has both `end` and the year before it. */
export function growth(json: CompanyFactsJson, names: string[], end: string): number | null {
  const books = json.facts as Record<string, Record<string, { units: Record<string, unknown[]> }>> | undefined;
  for (const name of names) {
    for (const book of Object.values(books ?? {})) {
      for (const points of Object.values(book[name]?.units ?? {})) {
        const values = new Map<string, number>();
        for (const one of points as Array<{ start?: string; end: string; val: number }>) {
          if (one.start && !(days(one.start, one.end) > 340 && days(one.start, one.end) < 380)) continue;
          values.set(one.end, one.val);
        }
        const now = values.get(end);
        const before = [...values].find(([day]) => days(day, end) > 350 && days(day, end) < 380)?.[1];
        if (now !== undefined && before) return Math.round((now / before - 1) * 1000) / 10;
      }
    }
  }
  return null;
}

function documentOf(cik: number, one: Awaited<ReturnType<typeof yearlyReports>>[number]): Promise<string> {
  const filer = Number(filerOf(String(cik).padStart(10, "0"), one.accession));
  return read(
    `https://www.sec.gov/Archives/edgar/data/${filer}/${one.accession.replaceAll("-", "")}/${one.document}`,
  );
}

export async function look({ ticker, cik }: Listed): Promise<Found | null> {
  const [year, before] = await yearlyReports(cik);
  if (!year) return null;
  const html = await documentOf(cik, year);
  const text = filingHtmlToText(html);
  const risks = riskPages(text, year.form);
  const old = before ? riskPages(filingHtmlToText(await documentOf(cik, before)), before.form) : null;
  const json = await facts(cik);
  return {
    ticker,
    form: year.form,
    customers: customersIn(html, text, year.reportDate),
    risks: [risks?.length ?? null, old?.length ?? null],
    newRisks: risks && old ? newParagraphs(risks, old).length : 0,
    sales: growth(json, NAMES.sales, year.reportDate),
    goods: growth(json, NAMES.goods, year.reportDate),
    bills: growth(json, NAMES.bills, year.reportDate),
  };
}

/** What the reports of a company say in marks and headings, to see why a reader finds nothing (flag --marks). */
export async function marksOf({ ticker, cik }: Listed): Promise<string[]> {
  const lines = [ticker];
  for (const one of await yearlyReports(cik)) {
    const html = await documentOf(cik, one);
    lines.push(`  ${one.form} ${one.reportDate} ${one.document}: ${html.length} characters`);
    const seen = new Set<string>();
    const first = html.search(/<ix:nonFraction\b[^>]*ConcentrationRiskPercentage/i);
    if (first >= 0) {
      const id = /contextRef="([^"]+)"/i.exec(html.slice(first, first + 600))?.[1] ?? "";
      const at = html.indexOf(`id="${id}"`);
      lines.push(`    as filed: ${html.slice(first, first + 260)}`, `    about: ${html.slice(at - 40, at + 900)}`);
    }
    for (const [mark] of html.matchAll(/<ix:nonFraction\b[^>]*ConcentrationRiskPercentage[^>]*>[^<]*/gi)) {
      const id = /contextRef="([^"]+)"/i.exec(mark)?.[1] ?? "";
      const at = html.indexOf(`id="${id}"`);
      const about = html.slice(at, at + 1_600).split(/<\/(?:xbrli:)?context>/i)[0]!;
      seen.add(`${mark.replace(/^.*>/, "")} | ${about.replace(/<[^>]*dimension="([^"]+)"[^>]*>/g, " $1=")
        .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 420)}`);
    }
    lines.push(...[...seen].slice(0, 25).map((line) => `    ${line}`));
    const headings = filingHtmlToText(html).split("\n").map((line, k) => ({ line, k }))
      .filter(({ line }) => line.length < 120 && /risk factors|^item 1[abc]|^item 2\b|unresolved staff/i.test(line));
    lines.push(...headings.slice(0, 25).map(({ line, k }) => `    line ${k}: ${line}`));
  }
  return lines;
}

const percents = (list: Customers["shares"]) => list.map((one) => `${one.percent}% ${one.who}`).join(", ");

export function lineOf(one: Found): string {
  const { customers: c } = one;
  const who = c.shares.length > 0
    ? `${c.from} ${percents(c.shares)}${c.before.length > 0 ? ` (before: ${percents(c.before)})` : ""}`
    : c.none
    ? "none above 10%"
    : "not found";
  const pages = one.risks.map((n) => n === null ? "no" : `${Math.round(n / 1000)}k`).join("/");
  return `${one.ticker} ${one.form}: customers ${who}; risk pages ${pages}, ${one.newRisks} new; ` +
    `sales ${one.sales}, goods ${one.goods}, bills ${one.bills}${c.quote ? `\n    "${c.quote}"` : ""}`;
}

export function totals(all: Found[]): string[] {
  const count = (is: (one: Found) => boolean) => all.filter(is).length;
  // A part twice as long as the year before was most likely cut in the wrong place.
  const both = ({ risks: [now, old] }: Found) =>
    now !== null && old !== null && now < 1.6 * old && old < 1.6 * now;
  const known = (one: Found) => one.sales !== null && (one.goods !== null || one.bills !== null);
  const large = (one: Found) => (one.customers.shares[0]?.percent ?? 0) >= 10;
  return [
    `Companies read: ${all.length}`,
    `A customer of 10% or more: ${count(large)}`,
    `  with the year before: ${count((one) => large(one) && one.customers.before.length > 0)}`,
    `The report says none is that large: ${count((one) => one.customers.none)}`,
    `Only smaller shares: ${count((one) => one.customers.shares.length > 0 && !large(one))}`,
    `Nothing found about customers: ${count((one) => one.customers.from === null)}`,
    `Risk pages of both years, of about the same length: ${count(both)}`,
    `  with at least one new paragraph: ${count((one) => both(one) && one.newRisks > 0)}`,
    `Unsold goods or unpaid bills next to sales: ${count(known)}`,
    `  unsold goods: ${count((one) => one.goods !== null && one.sales !== null)}`,
    `  unpaid bills: ${count((one) => one.bills !== null && one.sales !== null)}`,
  ];
}

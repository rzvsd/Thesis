// Prints what the exam's answers are written from: the lines of the filed statements and the sentences about large
// amounts. It never picks a figure: a person or Claude reads the lines and writes the answer (README.md, "The exam").
import { filingHtmlToText } from "../../../apps/dexter-worker/src/section-sources/filing-html.ts";
import type { Pages } from "../../../supabase/functions/_lib/figure_check/find.ts";
import type { Page } from "../../../supabase/functions/_lib/figure_check/page.ts";
import { mapAnnualFacts } from "../../../supabase/functions/_lib/sec/fact_pack/companyfacts.ts";
import { filerOf } from "../../../supabase/functions/_lib/sec/fact_pack/successors.ts";
import type { Listed } from "../list.ts";
import { facts, read, statementPages, yearlyReports } from "../sec.ts";

const LINES: Record<"income" | "balance" | "cash", RegExp> = {
  income:
    /revenue|sales|net (income|loss|earnings)|profit|diluted|operating (income|loss|profit)|impair|restructur|litigation|settle|separat|discontinued|in-process|gain|unusual|before (income )?tax/i,
  balance:
    /cash|invest|securit|deposit|debt|borrow|notes?\b|loan|lease|commercial paper|current (portion|maturit|install)|due within|^total|obligation/i,
  cash:
    /operating activities|property|capital expend|equipment|satellite|software|contingent|impair|gain|loss(es)? on|divest|dispos|dividend|repurchase|acqui|in-process|deposit|litigation|settle|pension/i,
};

const day = (iso: string) => iso.slice(0, 7);

export function printedLines(page: Page | undefined, on: keyof typeof LINES): string[] {
  if (!page) return [`  ${on}: no page`];
  const whole = page.columns.map((c, k) => ({ ...c, k })).filter((c) =>
    !c.part && (on === "balance" ? c.months === null : (c.months ?? 0) >= 11)
  );
  const lines = [`  ${on}, in ${page.unit}: ${whole.map((c) => day(c.end)).join(" | ")}`];
  for (const row of page.rows) {
    if (row.part || row.unread || !LINES[on].test(row.label)) continue;
    const values = whole.map((c) => row.values[c.k] ?? null);
    if (values.every((v) => v === null)) continue;
    lines.push(`   ${row.label.slice(0, 90)}: ${values.map((v) => v ?? "-").join(" | ")}`);
  }
  return lines;
}

const EVENT =
  /impair|write-?(down|off)|litigation|settle|lawsuit|verdict|restructur|separation|spin-?off|divest|sale of|sold|gain|contingent consideration|acquired|acquisition|deposit|insurance recover|tax (reform|act|cuts|court|benefit|charge)|valuation allowance|one-time|non-?recurring|pension|termination|refund|extinguish|charge/i;
const MONEY = /\$\s?([\d,]+(?:\.\d+)?)\s*(million|billion)/gi;
/** The text's amounts in millions of dollars. */
export const amounts = (words: string) =>
  [...words.matchAll(MONEY)].map((m) =>
    Number(m[1]!.replaceAll(",", "")) * (m[2]!.toLowerCase() === "billion" ? 1000 : 1)
  );

/** Sentences about an event with an amount of at least `floor` millions, one for each amount, in the report's order. */
export function eventSentences(text: string, floor: number, most = 16): string[] {
  const out: Array<{ words: string; size: number }> = [];
  const seen = new Set<number>();
  for (const line of text.split("\n")) {
    if (line.length < 60) continue;
    for (const words of line.split(/(?<=[a-z)%\d]\.)\s+(?=[A-Z])/)) {
      if (!EVENT.test(words) || words.length > 900) continue;
      if (
        /credit (facility|agreement)|commercial paper|notes due|repurchase program|aggregate principal/i.test(
          words,
        )
      ) continue;
      const large = amounts(words).filter((one) => one >= floor && !seen.has(one));
      if (large.length === 0) continue;
      large.forEach((one) => seen.add(one));
      out.push({ words, size: Math.max(...large) });
    }
  }
  const kept = new Set([...out].sort((a, b) => b.size - a.size).slice(0, most));
  return out.filter((one) => kept.has(one)).map((one) => `   "${one.words.slice(0, 380)}"`);
}

export async function printExam({ ticker, cik }: Listed): Promise<string[]> {
  const lines = [`== ${ticker}`];
  const { annual } = mapAnnualFacts(await facts(cik));
  const [newest] = await yearlyReports(cik);
  if (!newest) return [...lines, "  no yearly report"];
  // The first year the Deep Dive shows, and one in the middle: names of lines change over the years.
  const old = [annual[0], annual[Math.floor(annual.length / 2)]].flatMap((row) =>
    row?.accession ? [{ accession: row.accession, form: row.form ?? "10-K", reportDate: row.period_end }] : []
  );
  for (const report of [newest, ...old]) {
    const pages: Pages = await statementPages(cik, report);
    lines.push(` ${report.form} ${report.reportDate} ${report.accession}`);
    const all = report === newest ? ["income", "balance", "cash"] as const : ["income", "balance"] as const;
    for (const on of all) lines.push(...printedLines(pages[on], on));
  }
  const cash = Math.abs(annual.at(-1)?.operating_cash_flow ?? 0) / 1e6;
  const filer = Number(filerOf(String(cik).padStart(10, "0"), newest.accession));
  const html = await read(
    `https://www.sec.gov/Archives/edgar/data/${filer}/${
      newest.accession.replaceAll("-", "")
    }/${newest.document}`,
  );
  lines.push(` sentences`, ...eventSentences(filingHtmlToText(html), Math.max(1, cash * 0.06)));
  return lines;
}

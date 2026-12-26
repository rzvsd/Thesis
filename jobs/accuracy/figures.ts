// The first tool: the figures of the company page and of the Deep Dive's yearly rows, one table line each.
import { compare, type Line, tableRow } from "./compare.ts";
import type { Listed } from "./list.ts";
import { oursFrom } from "./ours.ts";
import { facts, newestReports, pagesAsRead, statementPages } from "./sec.ts";

type Kept = Record<string, Record<string, number | null>>;

export interface FigureOptions {
  factsOnly: boolean;
  showPages: boolean;
  save?: string;
  before?: string;
}

// Returns whether every company could be read.
export async function checkFigures(
  companies: Listed[],
  options: FigureOptions,
): Promise<boolean> {
  const old: Kept | null = options.before
    ? JSON.parse(await Deno.readTextFile(options.before))
    : null;
  const kept: Kept = {};
  const counts = new Map<string, number>();
  let isWhole = true;
  if (!options.showPages) {
    console.log(
      "| Company | Figure | Period end | Ours | Printed | Answer | Printed line |",
    );
    console.log("| --- | --- | --- | --- | --- | --- | --- |");
  }
  for (const { ticker, cik } of companies) {
    try {
      const ours = oursFrom(await facts(cik));
      kept[ticker] = ours.all;
      for (const one of ours.disagree) {
        console.error(
          `${ticker}: company page and Deep Dive disagree on ${one}`,
        );
      }
      const { year, quarter } = await newestReports(cik);
      const newest = ours.years.at(-1)?.end;
      if (
        year &&
        (!newest ||
          Date.parse(year.reportDate) - Date.parse(newest) > 20 * 86_400_000)
      ) {
        console.error(
          `${ticker}: the numbers file ends ${
            newest ?? "never"
          }, the newest report is on ${year.reportDate}`,
        );
      }
      for (
        const key of old
          ? new Set([
            ...Object.keys(old[ticker] ?? {}),
            ...Object.keys(ours.all),
          ])
          : []
      ) {
        const [was, is] = [old?.[ticker]?.[key] ?? null, ours.all[key] ?? null];
        if (was !== is) console.error(`${ticker} ${key}: ${was} -> ${is}`);
      }
      if (options.factsOnly) continue;
      if (options.showPages) {
        for (const report of [year, quarter]) {
          for (
            const line of report ? await pagesAsRead(cik, report.accession) : []
          ) console.log(`${ticker} ${line}`);
        }
        continue;
      }
      const lines: Line[] = [];
      for (
        const [report, figures] of [[year, ours.years], [
          quarter,
          ours.quarter,
        ]] as const
      ) {
        const pages = report && await statementPages(cik, report);
        if (pages) {
          lines.push(
            ...figures.map((figure) => compare(figure, pages, ours.currency)),
          );
        }
      }
      for (const line of lines) {
        counts.set(line.answer, (counts.get(line.answer) ?? 0) + 1);
        if (line.answer !== "nothing to compare") {
          console.log(tableRow(ticker, line));
        }
      }
    } catch (err) {
      isWhole = false;
      console.error(`${ticker}: ${err instanceof Error ? err.message : err}`);
    }
  }
  if (options.save) {
    await Deno.writeTextFile(options.save, JSON.stringify(kept));
  }
  for (const [answer, count] of counts) console.error(`${answer}: ${count}`);
  return isWhole;
}

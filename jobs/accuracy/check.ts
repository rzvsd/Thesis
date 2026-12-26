// Checks the figures of Thesis against the statements the companies filed. See README.md.
import { compare, type Line, tableRow } from "./compare.ts";
import { COMPANIES } from "./companies.ts";
import { oursFrom } from "./ours.ts";
import { facts, newestReports, pagesAsRead, statementPages } from "./sec.ts";

const flag = (name: string) => Deno.args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const factsOnly = Deno.args.includes("--facts-only");
const showPages = Deno.args.includes("--pages");
const asked = Deno.args.filter((a) => !a.startsWith("--"));
const save = flag("save");
const before = flag("before");

const old = before
  ? JSON.parse(await Deno.readTextFile(before)) as Record<
    string,
    Record<string, number | null>
  >
  : null;
const kept: Record<string, Record<string, number | null>> = {};
const counts = new Map<string, number>();
let failed = false;

console.log(
  "| Company | Figure | Period end | Ours | Printed | Answer | Printed line |",
);
console.log("| --- | --- | --- | --- | --- | --- | --- |");
for (const ticker of asked.length > 0 ? asked : Object.keys(COMPANIES)) {
  const cik = COMPANIES[ticker];
  if (!cik) {
    console.error(`${ticker}: not in companies.ts`);
    failed = true;
    continue;
  }
  try {
    const ours = oursFrom(await facts(cik));
    kept[ticker] = ours.all;
    for (const one of ours.disagree) {
      console.error(`${ticker}: company page and Deep Dive disagree on ${one}`);
    }
    const { year, quarter } = await newestReports(cik);
    const newest = ours.years.at(-1)?.end;
    if (
      year &&
      (!newest ||
        Date.parse(year.reportDate) - Date.parse(newest) > 20 * 86_400_000)
    ) {
      console.error(
        `${ticker}: the numbers file ends ${newest ?? "never"}, the newest report is on ${year.reportDate}`,
      );
    }
    if (old) {
      for (
        const key of new Set([
          ...Object.keys(old[ticker] ?? {}),
          ...Object.keys(ours.all),
        ])
      ) {
        const [was, is] = [old[ticker]?.[key] ?? null, ours.all[key] ?? null];
        if (was !== is) console.error(`${ticker} ${key}: ${was} -> ${is}`);
      }
    }
    if (factsOnly) continue;
    if (showPages) {
      for (const report of [year, quarter]) {
        for (const line of report ? await pagesAsRead(cik, report.accession) : []) {
          console.log(`${ticker} ${line}`);
        }
      }
      continue;
    }
    const lines: Line[] = [];
    if (year) {
      const pages = await statementPages(cik, year.accession);
      lines.push(...ours.years.map((figure) => compare(figure, pages)));
    }
    if (quarter) {
      const pages = await statementPages(cik, quarter.accession);
      lines.push(...ours.quarter.map((figure) => compare(figure, pages)));
    }
    for (const line of lines) {
      counts.set(line.answer, (counts.get(line.answer) ?? 0) + 1);
      if (line.answer !== "nothing to compare") {
        console.log(tableRow(ticker, line));
      }
    }
  } catch (err) {
    failed = true;
    console.error(`${ticker}: ${err instanceof Error ? err.message : err}`);
  }
}
if (save) await Deno.writeTextFile(save, JSON.stringify(kept));
for (const [answer, count] of counts) console.error(`${answer}: ${count}`);
if (failed) Deno.exit(1);

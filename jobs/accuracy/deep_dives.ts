// Runs the number check of a Deep Dive (DECISIONS D22) over many companies, to see how many would be delivered.
import {
  checkPack,
  type Restated,
  withoutDifferent,
} from "../../supabase/functions/_lib/figure_check/check.ts";
import { loadReport } from "../../supabase/functions/_lib/figure_check/reports.ts";
import {
  MAIN_FIELDS,
  mainPeriods,
  STRICTNESS,
  type Strictness,
  verdict,
} from "../../supabase/functions/_lib/figure_check/rule.ts";
import {
  type CheckablePack,
  type CheckedFigure,
  type PackCheck,
  valueOf,
  yearLabel,
} from "../../supabase/functions/_lib/figure_check/types.ts";
import type { Listed } from "./list.ts";
import type { Read } from "../../supabase/functions/_lib/figure_check/reports.ts";
import { pageLines, read as readSec } from "./sec.ts";

export type Built = { pack: CheckablePack; restated: Restated[] } | null;
export type Build = (company: Listed, period?: string) => Promise<Built>;

// The newest results, the newest year, its last quarter, and a year and a quarter as they stood two years earlier.
export function periodsFor(year: number, newest: string | undefined): string[] {
  const out = [
    newest,
    `${year}-FY`,
    `${year}-Q4`,
    `${year - 2}-FY`,
    `${year - 1}-Q2`,
  ];
  return [...new Set(out.filter((one) => one !== undefined))];
}

export interface Tally {
  runs: number;
  noNumbers: string[];
  refused: Record<Strictness, number>;
  why: Map<string, string[]>;
  figures: { shown: number; checked: number; left_out: number };
  open: Map<string, number>; // figures without an answer, by field
  different: Map<string, number>;
}

export const newTally = (): Tally => ({
  runs: 0,
  noNumbers: [],
  refused: { main: 0, all: 0, warn: 0 },
  why: new Map(),
  figures: { shown: 0, checked: 0, left_out: 0 },
  open: new Map(),
  different: new Map(),
});

const amount = (one: CheckedFigure, value: number | undefined) =>
  value === undefined
    ? "-"
    : /^eps|shares/.test(one.field)
    ? String(value)
    : (value / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 });

export async function checkCompany(
  company: Listed,
  build: Build,
  tally: Tally,
  read: Read = readSec,
): Promise<string[]> {
  const lines: string[] = [];
  const shown = new Set<string>();
  const first = await build(company);
  const year = first?.pack.annual.at(-1)?.fiscal_year;
  if (!first || !year) {
    tally.noNumbers.push(company.ticker);
    return [`${company.ticker}: no numbers at the SEC`];
  }
  for (
    const period of periodsFor(year, first.pack.latest_filing?.period_label)
  ) {
    const built = period === first.pack.latest_filing?.period_label ? first : await build(company, period);
    if (!built || built.pack.annual.length === 0) continue;
    const name = `${company.ticker} ${period}`;
    const check = await checkPack(built.pack, {
      read,
      restated: built.restated,
    });
    lines.push(...add(tally, name, built.pack, check));
    for (const one of problems(built.pack, check)) {
      lines.push(
        `  ${name} ${one.status} ${one.field} ${one.period}: ours ${amount(one, one.ours)}, printed ${
          amount(one, one.printed)
        } ${one.label ?? one.why ?? ""}`,
      );
      if (isMain(built.pack, one)) {
        lines.push(
          ...await pageOf(read, built.pack, check, one, shown),
        );
      }
    }
  }
  return lines;
}

function add(
  tally: Tally,
  name: string,
  pack: CheckablePack,
  check: PackCheck,
): string[] {
  tally.runs++;
  for (const strictness of ["main", "all", "warn"] as const) {
    // What differs is taken out before the server looks, so only the rule itself counts here.
    if (
      !verdict(withoutDifferent(pack, check), { strictness, priced: true }).ok
    ) tally.refused[strictness]++;
  }
  const answer = verdict(withoutDifferent(pack, check), {
    strictness: STRICTNESS,
    priced: true,
  });
  if (!answer.ok) {
    const why = answer.why === "not_checked" ? `not_checked: ${check.why}` : answer.why!;
    tally.why.set(why, [...tally.why.get(why) ?? [], name]);
  }
  tally.figures.shown += check.counts.shown;
  tally.figures.checked += check.counts.checked;
  tally.figures.left_out += check.counts.left_out;
  for (const one of check.figures) {
    const into = one.status === "not_found"
      ? tally.open
      : one.status === "different"
      ? tally.different
      : null;
    into?.set(one.field, (into.get(one.field) ?? 0) + 1);
  }
  const { checked, shown, worked_out, left_out } = check.counts;
  return [
    `${name}: ${
      answer.ok ? "delivered" : `REFUSED ${answer.why} ${figuresOf(answer.figures)}`
    }; ${checked} of ${shown} ` +
    `checked, ${worked_out} worked out, ${left_out} left out; ${check.reports.length} reports`,
  ];
}

const isMain = (pack: CheckablePack, one: CheckedFigure) =>
  mainPeriods(pack).includes(one.period) &&
  (MAIN_FIELDS as readonly string[]).includes(one.field);

const figuresOf = (figures: CheckedFigure[]) => figures.map((one) => `${one.field} ${one.period}`).join(", ");

// Every figure that differs, and the main ones without an answer.
function problems(pack: CheckablePack, check: PackCheck): CheckedFigure[] {
  const main = verdict(withoutDifferent(pack, check), {
    strictness: "main",
    priced: true,
  });
  const rows = new Map([
    ...pack.annual.map((row) => [`${row.fiscal_year}-FY`, row] as const),
    ...(pack.quarters ?? []).map((row) => [row.label, row] as const),
  ]);
  const open = main.why !== "not_confirmed" ? [] : main.figures.map((one) => ({
    ...one,
    ours: valueOf(rows.get(one.period) ?? {}, one.field),
  }));
  return [
    ...check.figures.filter((one) => one.status === "different"),
    ...open,
  ];
}

const CASH = new Set(["operating_cash_flow", "capex"]);

// The newest statement that should have the main figure, once for each report and at most three for a company.
async function pageOf(
  read: Read,
  pack: CheckablePack,
  check: PackCheck,
  one: CheckedFigure,
  shown: Set<string>,
): Promise<string[]> {
  const end = [...pack.annual, ...pack.quarters ?? []].find((row) =>
    ("label" in row ? row.label : yearLabel(row)) === one.period
  )?.period_end;
  const on = CASH.has(one.field) ? "cash" : "income";
  for (const report of check.reports) {
    const { pages } = await loadReport(read, pack.cik, report);
    const isYear = one.period.endsWith("FY");
    if (
      !pages[on]?.columns.some((column) => column.end === end && (!isYear || (column.months ?? 0) > 11))
    ) continue;
    const page = `${on} ${report.accession}`;
    if (shown.has(page) || shown.size >= 3) return [];
    shown.add(page);
    return pageLines(pages[on], 60).map((line) => `    ${line}`);
  }
  return [];
}

export function summary(tally: Tally): string[] {
  const list = (counts: Map<string, number>) =>
    [...counts].sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name} ${count}`).join(", ") || "none";
  const { runs, refused, figures } = tally;
  return [
    `Deep Dives checked: ${runs}. Delivered: ${runs - refused[STRICTNESS]}. Refused: ${refused[STRICTNESS]}.`,
    `Refused with the rule "main": ${refused.main}, "all": ${refused.all}, "warn": ${refused.warn}.`,
    ...[...tally.why].map(([why, names]) => `Refused, ${why}: ${names.length} (${names.join(", ")})`),
    `Figures: ${figures.checked} of ${figures.shown} checked, ${figures.left_out} left out because they differ.`,
    `Left out: ${list(tally.different)}.`,
    `Not found on the statements: ${list(tally.open)}.`,
    `No numbers at the SEC: ${tally.noNumbers.join(", ") || "none"}.`,
  ];
}

// The number check of a Deep Dive (DECISIONS D22): a second program reads the same figures from the pages the company
// printed, by their words, and sets them against the pack. It never uses the names (tags) the pack was made with.
import { contradictions } from "./arithmetic.ts";
import { columnFor, findFigure, type Found, hasPeriod, type Period } from "./find.ts";
import { BALANCE_FIELDS, printedBalances, unlikePrinted, withPrintedBalances } from "./printed_balance.ts";
import { loadReport, type Read, type Report, reportsFor, type Wanted } from "./reports.ts";
import { MAIN_FIELDS, mainPeriods } from "./rule.ts";
import {
  type CheckablePack,
  type CheckedFigure,
  type PackCheck,
  type PackQuarter,
  type PackRow,
  QUARTER_FIELDS,
  valueOf,
  YEAR_FIELDS,
  yearLabel,
} from "./types.ts";

// A figure that a later report gave anew, and the report it is from.
export interface Restated extends Wanted {
  figure_end: string;
  field: string;
}

export interface CheckOptions {
  read: Read;
  restated?: Restated[];
  now?: () => Date;
  // The time is up: what is not read by then stays unchecked.
  isOver?: () => boolean;
  // Already known why no report can be opened.
  blocked?: string;
}

// Reports opened after the first round, because a figure differs and is from another one.
const MAX_EXTRA = 3;
const DAY = 86_400_000;
// The same months this far apart in two reports are two ways of counting, as in fact_pack/companyfacts.ts.
const RECOUNT = 0.05;
const PER_SHARE = new Set(["eps_diluted", "shares_diluted", "shares_outstanding"]);
const BALANCE = new Set([
  "cash",
  "short_term_investments",
  "debt_total",
  "equity",
  "total_assets",
  "inventory",
  "receivables",
]);

interface Asked {
  period: string;
  row: PackRow | PackQuarter;
  field: string;
  isMain: boolean;
  currency: string;
}

interface Answer {
  status: CheckedFigure["status"];
  printed?: Found;
}

export async function checkPack(given: CheckablePack, options: CheckOptions): Promise<PackCheck> {
  const reports: Report[] = [];
  let why = options.blocked;
  const load = async (wanted: Wanted[]) => {
    for (const one of wanted) {
      // Two figures of one report can ask for it.
      if (reports.some((seen) => seen.accession === one.accession)) continue;
      if (options.isOver?.()) {
        why ??= "out_of_time";
        return;
      }
      try {
        const report = await loadReport(options.read, given.cik, one);
        if (report.pages.income || report.pages.balance || report.pages.cash) reports.push(report);
        else why ??= "no_pages";
      } catch (err) {
        const status = (err as { status?: number } | null)?.status;
        const isRefused = status === 403 || status === 429;
        why ??= options.isOver?.() ? "out_of_time" : isRefused ? "sec_refused" : "no_pages";
        if (isRefused) return;
      }
    }
  };
  if (!options.blocked) await load(reportsFor(given));
  reports.sort((a, b) => (a.filed < b.filed ? 1 : -1));
  const balances = printedBalances(given, reports);
  const pack = withPrintedBalances(given, balances);

  const asked = askedFigures(pack);
  const restated = options.restated ?? [];
  let answers = asked.map((one) => answerFor(pack, one, reports));
  const more = extraReports(asked, answers, restated).filter((one, k, all) =>
    !reports.some((seen) => seen.accession === one.accession) &&
    all.findIndex((other) => other.accession === one.accession) === k
  );
  if (reports.length > 0 && more.length > 0) {
    await load(more.slice(0, MAX_EXTRA));
    reports.sort((a, b) => (a.filed < b.filed ? 1 : -1));
    answers = asked.map((one) => answerFor(pack, one, reports));
  }
  // A figure that differs only from another report than its own is left open, when its own could not be opened. So is a
  // smaller one that its own report gives in a note only: an older report has the amount from before the correction.
  const open = new Set(
    extraReports(asked, answers, restated)
      .filter((one) => {
        const from = reports.find((seen) => seen.accession === one.accession);
        return !from || (one.mayBeNote && findFigure(from.pages, one.field, one.wanted).length === 0);
      })
      .map((one) => `${one.period} ${one.field}`),
  );

  const own = reports.some((report) => report.accession === pack.latest_filing?.accession);
  const figures = asked.flatMap((one, k): CheckedFigure[] => {
    const { status, printed } = answers[k]!;
    const { period, field, row } = one;
    const ours = valueOf(row, field);
    if (ours === undefined) {
      return status === "missing"
        ? [{ period, field, status, printed: printed!.value, label: printed!.label }]
        : [];
    }
    if (status !== "different") return [{ period, field, status }];
    if (open.has(`${period} ${field}`)) return [{ period, field, status: "not_found" }];
    return [{ period, field, status, ours, printed: printed!.value, label: printed!.label.slice(0, 160) }];
  });
  for (const one of contradictions(pack)) {
    const seen = figures.find((figure) => figure.period === one.period && figure.field === one.field);
    // What the report prints counts for more than our own sum.
    if (seen?.status === "not_found") Object.assign(seen, one);
  }
  followParts(figures);
  // Read from the printed lines themselves.
  for (const one of figures) {
    const field = BALANCE_FIELDS.find((name) => name === one.field);
    const printed = field && balances.find((balance) => balance.period === one.period)?.[field];
    if (!printed) continue;
    one.status = printed.lines.length > 1 ? "worked_out" : "same";
    delete one.ours;
    delete one.printed;
    delete one.label;
  }
  for (const [period, field] of unlikePrinted(given, balances)) {
    const seen = figures.find((one) => one.period === period && one.field === field);
    // A year found on its page by the words is right, whatever the other years say.
    if (seen?.status === "not_found") seen.status = "different";
  }
  return {
    version: 1,
    checked_at: (options.now ?? (() => new Date()))().toISOString(),
    done: own,
    ...(own && !why ? {} : { why: why ?? "no_report" }),
    reports: reports.map(({ pages: _pages, ...report }) => report),
    figures,
    counts: countsOf(figures),
    ...(balances.length > 0 ? { balances } : {}),
  };
}

// What a pack says when the check itself went wrong.
export const uncheckedBecause = (why: string): PackCheck => ({
  version: 1,
  checked_at: new Date().toISOString(),
  done: false,
  why,
  reports: [],
  figures: [],
  counts: countsOf([]),
});

export function countsOf(figures: CheckedFigure[]): PackCheck["counts"] {
  const count = (...statuses: string[]) => figures.filter((one) => statuses.includes(one.status)).length;
  return {
    shown: count("same", "worked_out", "not_found"),
    checked: count("same", "worked_out"),
    worked_out: count("worked_out"),
    left_out: count("different"),
  };
}

// The pack with the printed balance sheets and without the figures that differ. Each row says what was taken out, so that
// a missing part is not read as zero.
export function withoutDifferent<P extends CheckablePack>(given: P, check: PackCheck): P {
  const pack = withPrintedBalances(given, check.balances ?? []);
  const wrong = check.figures.filter((one) => one.status === "different");
  const clean = <R extends PackRow>(row: R, period: string): R => {
    const fields = wrong.filter((one) => one.period === period).map((one) => one.field);
    if (fields.length === 0) return row;
    // The page and the app show cash and investments as one amount, and read missing investments as none.
    if (
      fields.includes("short_term_investments") && valueOf(row, "cash") !== undefined &&
      !fields.includes("cash")
    ) {
      fields.push("cash");
    }
    const kept = Object.fromEntries(Object.entries(row).filter(([field]) => !fields.includes(field))) as R;
    if (kept.as_reported) {
      kept.as_reported = Object.fromEntries(
        Object.entries(kept.as_reported).filter(([field]) => !fields.includes(field)),
      );
    }
    return { ...kept, left_out: fields };
  };
  return {
    ...pack,
    annual: pack.annual.map((row) => clean(row, yearLabel(row))),
    ...(pack.quarters ? { quarters: pack.quarters.map((row) => clean(row, row.label)) } : {}),
    check,
  };
}

function askedFigures(pack: CheckablePack): Asked[] {
  const main = new Set(mainPeriods(pack));
  const isMain = (period: string, field: string) =>
    main.has(period) && (MAIN_FIELDS as readonly string[]).includes(field);
  const of = (row: PackRow | PackQuarter, period: string, fields: readonly string[]) =>
    fields.filter((field) => valueOf(row, field) !== undefined || isMain(period, field))
      .map((field): Asked => ({
        period,
        row,
        field,
        isMain: isMain(period, field),
        currency: pack.currency,
      }));
  return [
    ...pack.annual.flatMap((row) => of(row, yearLabel(row), YEAR_FIELDS)),
    ...(pack.quarters ?? []).flatMap((row) => of(row, row.label, QUARTER_FIELDS)),
  ];
}

// Free cash flow is as good as its two parts; a company that prints it does so by its own rule.
function followParts(figures: CheckedFigure[]) {
  const status = (period: string, field: string) =>
    figures.find((one) => one.period === period && one.field === field)?.status;
  for (const one of figures) {
    if (one.field !== "free_cash_flow" || one.status === "different") continue;
    const parts = [status(one.period, "operating_cash_flow"), status(one.period, "capex")];
    if (parts.includes("different")) one.status = "different";
    else {one.status = parts.every((part) => part === "same" || part === "worked_out")
        ? "worked_out"
        : "not_found";}
  }
}

const isQuarter = (row: PackRow | PackQuarter): row is PackQuarter => "period_start" in row;
const monthsOf = (row: PackRow | PackQuarter) =>
  isQuarter(row) ? Math.round((Date.parse(row.period_end) - Date.parse(row.period_start)) / DAY / 30.4) : 12;
const dayBefore = (day: string) => new Date(Date.parse(day) - DAY).toISOString().slice(0, 10);

const periodOf = ({ row, field, currency }: Asked): Period => ({
  end: row.period_end,
  months: BALANCE.has(field) ? null : monthsOf(row),
  currency,
});

function answerFor(pack: CheckablePack, asked: Asked, reports: Report[]): Answer {
  const { row, field, isMain } = asked;
  if (field === "free_cash_flow") return { status: "not_found" };
  const period = periodOf(asked);
  // The count on the cover belongs to that report only.
  const from = field === "shares_outstanding"
    ? reports.filter((one) => one.accession === row.accession)
    : reports;
  const isAmount = isMain && !PER_SHARE.has(field);
  const read = from.map((report) => ({
    found: findFigure(report.pages, field, period).map((found) => ({ ...found, filed: report.filed })),
    isPrinted: isAmount && hasPeriod(report.pages, field, period),
  })).filter(({ found, isPrinted }) => found.length > 0 || isPrinted);
  const direct = read.map(({ found }) => found);
  const ours = valueOf(row, field);
  if (ours === undefined) {
    const printed = direct.flat().find((one) => one.sure && !one.workedOut);
    return printed ? { status: "missing", printed } : { status: "not_found" };
  }
  // A later report can give the same amount in millions that was printed in thousands before.
  const coarsest = Math.max(
    1,
    ...reports.flatMap(({ pages }) =>
      [pages.income, pages.balance, pages.cash].map((page) => page?.unit ?? 1)
    ),
  );
  const step = PER_SHARE.has(field) ? 0 : [1e6, 1e3].find((one) => one <= coarsest && ours % one === 0) ?? 0;
  const fits = (found: Found & { filed?: string }) => {
    const bases = PER_SHARE.has(field)
      ? shareBases(pack, row, field, ours, found.filed)
      : [{ value: ours, slack: 0 }];
    return bases.some((base) =>
      Math.abs(base.value - found.value) <= Math.max(found.digit, step) * 0.5 * (1 + 1e-9) + base.slack + 1e-6
    );
  };
  const same = (readings: Found[]): Answer | null => {
    const hit = readings.find(fits);
    return hit ? { status: hit.workedOut ? "worked_out" : "same", printed: hit } : null;
  };

  // A main figure has to be the one of the newest report that prints it, also where we cannot read its words or they
  // leave something open: an older report can have an amount that was corrected since. Per-share values stay as first
  // reported.
  const newest = direct[0];
  const isBound = isAmount && !!newest;
  // But never far from it: that is a split we have wrong.
  if (
    isMain && field === "eps_diluted" && newest?.[0]?.sure && !newest.some(fits) &&
    isFar(ours, newest[0].value)
  ) {
    return { status: "different", printed: newest[0] };
  }
  for (const readings of isBound ? direct.slice(0, 1) : direct) {
    const answer = same(readings);
    if (answer) return answer;
  }
  const { parts, isOneCount } = isQuarter(row) && !BALANCE.has(field) && field !== "shares_outstanding"
    ? inParts(pack, row, field, reports)
    : { parts: [], isOneCount: true };
  // When the company has counted the months anew, an older report on one side gives a number that means nothing: then
  // only the newest of each counts, and that is not sure enough to call ours wrong.
  for (const readings of isBound ? [] : isOneCount ? parts : parts.slice(0, 1)) {
    const answer = same(readings);
    if (answer) return { ...answer, status: "worked_out" };
  }
  const printed = newest?.[0] ?? (isOneCount && !isBound ? parts[0]?.[0] : undefined);
  const isWrong = !!printed &&
    (printed.sure || (printed.atLeast === true && ours < printed.value - printed.digit));
  return isWrong ? { status: "different", printed } : { status: "not_found" };
}

const isFar = (a: number, b: number) =>
  Math.abs(a - b) > 0.05 && Math.abs(a - b) > Math.max(Math.abs(a), Math.abs(b)) / 3;

// Our value as a report of the day `filed` can have printed it: before the splits that came later.
function shareBases(pack: CheckablePack, row: PackRow, field: string, ours: number, filed?: string) {
  const before = valueOf(row.as_reported ?? {}, field);
  const own = pack.latest_filing?.filing_date;
  const splits = [...(pack.splits ?? []), ...(pack.quarter_splits ?? [])]
    .filter((split) => !filed || filed < (split.filed ?? own ?? "9999"))
    .map((split) => split.ratio);
  const factors = new Set([1]);
  for (const ratio of splits) for (const factor of [...factors]) factors.add(factor * ratio);
  const moved = [...factors].map((factor) =>
    field === "eps_diluted"
      ? { value: ours * factor, slack: factor === 1 ? 0 : 0.00005 * factor }
      : { value: ours / factor, slack: factor === 1 ? 0 : 1 }
  );
  // With the value as first reported at hand, ours must be that one moved by known splits.
  if (before === undefined) return moved;
  return moved.some((base) => Math.abs(base.value - before) <= Math.abs(before) * 1e-3 + base.slack + 0.0001)
    ? [...moved, { value: before, slack: 0 }]
    : [];
}

// A quarter as the longer period minus the shorter one: nine months minus six, the year minus nine months.
function inParts(
  pack: CheckablePack,
  row: PackQuarter,
  field: string,
  reports: Report[],
): { parts: Found[][]; isOneCount: boolean } {
  const { currency } = pack;
  const months = monthsOf(row);
  const on = field === "operating_cash_flow" || field === "capex" ? "cash" : "income";
  const wholes: Array<{ found: Found[]; months: number }> = [];
  for (const { pages } of reports) {
    for (const longer of new Set((pages[on]?.columns ?? []).map((column) => column.months ?? 0))) {
      const period = { end: row.period_end, months: longer, currency };
      if (longer < months + 2 || !pages[on] || columnFor(pages[on], period) < 0) continue;
      const found = findFigure(pages, field, period);
      if (found.length > 0) wholes.push({ found, months: longer });
    }
  }
  const parts: Found[][] = [];
  const amounts = new Map<number, number[]>();
  const add = (length: number, found: Found) =>
    amounts.set(length, [...amounts.get(length) ?? [], found.value]);
  for (const whole of wholes) {
    add(whole.months, whole.found[0]!);
    const period = { end: dayBefore(row.period_start), months: whole.months - months, currency };
    for (const { pages } of reports) {
      const found = findFigure(pages, field, period);
      if (found[0]) add(period.months, found[0]);
      const both = whole.found.flatMap((a, k) => {
        const b = found[k] ?? found[0];
        return b ? [minus(a, b, field === "eps_diluted")] : [];
      });
      if (both.length > 0) parts.push(both);
    }
  }
  // The yearly report gave the earlier quarters anew, though not on a statement (Honeywell, 2025).
  const before = (pack.quarters ?? []).filter((one) =>
    one.fiscal_year === row.fiscal_year && one.fiscal_quarter < row.fiscal_quarter
  );
  const ours = before.map((one) => valueOf(one, field)).filter((one) => one !== undefined);
  if (ours.length > 0 && ours.length === row.fiscal_quarter - 1) {
    const length = before.reduce((all, one) => all + monthsOf(one), 0);
    if (amounts.has(length)) amounts.get(length)!.push(ours.reduce((all, one) => all + one, 0));
  }
  const isOneCount = [...amounts.values()].every((all) =>
    Math.max(...all) - Math.min(...all) <= Math.max(...all.map(Math.abs)) * RECOUNT
  );
  return { parts, isOneCount };
}

function minus(whole: Found, part: Found, isPerShare: boolean): Found {
  const value = whole.value - part.value;
  return {
    value,
    label: `${whole.label}, the longer period minus the shorter one`,
    tag: whole.tag,
    // Each period has its own number of shares, so the difference is only close.
    digit: isPerShare ? Math.max(0.06, Math.abs(value) * 0.06) : whole.digit + part.digit,
    sure: whole.sure && part.sure && !isPerShare,
    workedOut: true,
  };
}

// The reports that figures which differ were taken from.
function extraReports(asked: Asked[], answers: Answer[], restated: Restated[]) {
  return asked.flatMap((one, k): Array<Restated & { period: string; mayBeNote: boolean; wanted: Period }> => {
    const { period, row, field, isMain } = one;
    const { status, printed } = answers[k]!;
    if (status !== "different") return [];
    const more = { period, mayBeNote: !isMain && !printed?.workedOut, wanted: periodOf(one) };
    const later = restated.find((again) => again.figure_end === row.period_end && again.field === field);
    if (later) return [{ ...later, ...more }];
    if (!row.accession) return [];
    const filed = isQuarter(row) ? row.filed : (row as { filing_date?: string }).filing_date ?? "";
    return [{
      accession: row.accession,
      form: row.form ?? "",
      filed,
      period_end: row.period_end,
      figure_end: row.period_end,
      field,
      ...more,
    }];
  });
}

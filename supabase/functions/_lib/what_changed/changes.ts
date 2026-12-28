// "What changed?" (DECISIONS D35): what is different at a company between two of its reports, by fixed rules on the SEC's
// figures. No AI. A change below its line is not told, and a figure that is missing gives no line: "nothing big changed" is
// an answer too. The page with the numbers (`detail`) is for whoever has the Deep Dive on the newer report.
import { read as readSign, type SignKey, SIGNS } from "../autopsy/signs.ts";
import { type State, statesOf } from "../autopsy/states.ts";
import { percent } from "../autopsy/words.ts";
import { financialKind } from "../sec/financial.ts";
import type { CompanyHistory, HistoryQuarter, QuarterHistory } from "../sec/history.ts";

export type ChangeKey = "cash" | "growth" | "margin" | "debt" | "shares" | "new_warnings" | "gone_warnings";

export interface ChangedCompany {
  history?: CompanyHistory | null;
  quarterHistory?: QuarterHistory | null;
  // With the industry code of the SEC.
  stress?: { sic: number | null } | null;
}

export interface Change {
  key: ChangeKey;
  tone: "better" | "worse" | "warning";
  text: string;
  // With the numbers, and for a warning which one it is.
  detail: string;
}

// Percent of the free cash flow before, or of 1% of the sales when that is more.
export const CASH_LINE = 10;
// Points.
export const GROWTH_LINE = 1;
export const MARGIN_LINE = 1;
// Net debt: percent of the sales of twelve months.
export const DEBT_LINE = 5;
// Percent.
export const SHARES_LINE = 1;

const DAY_MS = 86_400_000;
const COUNTS = ["No", "A", "Two", "Three", "Four", "Five", "Six"];
const ORDER = ["better", "worse", "warning"];

interface Point {
  state: State;
  // How often the company has counted its sales anew since.
  recounts: number;
}

type Num = number | null;
const less = (a: Num, b: Num): Num => a === null || b === null ? null : a - b;
const isYear = (period: string) => period.endsWith("-FY");

// The points in time, oldest first. A quarter that is a week longer than the one a year before sells more for that alone:
// nothing is said about its growth.
function pointsOf(history: CompanyHistory | null, quarterly: QuarterHistory | null): Point[] {
  const quarters = new Map((quarterly?.quarters ?? []).map((q) => [q.period, q]));
  const years = new Map((history?.years ?? []).map((y) => [`${y.fiscal_year}-FY`, y]));
  const length = (q: HistoryQuarter) => Date.parse(q.period_end) - Date.parse(q.period_start);
  return statesOf(history, quarterly).map((state) => {
    const q = quarters.get(state.period);
    const before = q && quarters.get(`${q.fiscal_year - 1}-Q${q.fiscal_quarter}`);
    const isLonger = q && before && Math.abs(length(q) - length(before)) > 4 * DAY_MS;
    return {
      state: isLonger ? { ...state, versus: null } : state,
      recounts: (q ?? years.get(state.period))?.recounted_since ?? 0,
    };
  });
}

// A year ends with its fourth quarter.
const indexOf = (points: Point[], period: string): number => {
  const exact = points.findIndex((p) => p.state.period === period);
  return exact >= 0 || !isYear(period) ? exact : indexOf(points, period.replace("FY", "Q4"));
};

// Whether most of the figures are known at both points: growth, margin and shares, and for an ordinary company cash and debt.
function isEnough(then: Point, now: Point, isOrdinary: boolean): boolean {
  const sameKind = isYear(then.state.period) === isYear(now.state.period);
  const both = (read: (s: State) => Num) => read(then.state) !== null && read(now.state) !== null;
  const known = [
    sameKind && both((s) => s.versus?.sales_change ?? null),
    then.recounts === now.recounts && both((s) => s.margin),
    both((s) => s.shares),
    ...(isOrdinary ? [both((s) => s.free_cash_flow), both((s) => less(s.debt, s.cash))] : []),
  ];
  return known.filter(Boolean).length > known.length / 2;
}

// null: Thesis has no figures of one of the two, or too few to say that nothing changed.
export function changesBetween(
  company: ChangedCompany,
  from: string,
  to: string,
): Change[] | null {
  const history = company.history ?? null;
  // Two years are held against each other as years.
  const points = pointsOf(history, isYear(from) && isYear(to) ? null : company.quarterHistory ?? null);
  const [a, b] = [indexOf(points, from), indexOf(points, to)];
  if (a < 0 || b <= a) return null;
  const [then, now] = [points[a], points[b]];
  const currency = history?.currency ?? company.quarterHistory?.currency ?? "USD";

  // The debt and the cash of a bank are its daily work: they are no change to tell and no warning (DECISIONS D34).
  const isOrdinary = !financialKind(company.stress?.sic);
  const says = (key: SignKey) => isOrdinary || (key !== "cash" && key !== "debt");

  const appeared: SignKey[] = [];
  const gone: SignKey[] = [];
  for (const key of SIGNS.filter(says)) {
    const [before, after] = [readSign(key, then.state).on, readSign(key, now.state).on];
    if (before === false && after === true) appeared.push(key);
    if (before === true && after === false) gone.push(key);
  }

  const cash = cashChange(then, now, currency);
  const growth = growthChange(points, a, b);
  const margin = marginChange(then, now);
  const debt = debtChange(then, now, currency);
  const shares = sharesChange(then, now);
  const told: Array<[SignKey, Change | null]> = [
    ["cash", cash],
    ["sales", growth],
    ["margin", margin],
    ["debt", debt],
    ["shares", shares],
  ];
  // One change is told once: a figure that got so much worse that it is a warning now is only a warning.
  const changes = told.flatMap(([sign, change]) =>
    change && says(sign) && !(change.tone === "worse" && appeared.includes(sign)) ? [change] : []
  );
  const isTold = (sign: SignKey) => told.some(([key, c]) => key === sign && c?.tone === "better");
  const left = gone.filter((sign) => !isTold(sign));
  if (left.length) {
    changes.push({
      key: "gone_warnings",
      tone: "better",
      text: left.length === 1
        ? "An earlier warning sign is gone."
        : `${COUNTS[left.length]} earlier warning signs are gone.`,
      detail: left.map((key) => `Before: ${reason(key, then.state)} Now: ${reason(key, now.state)}`).join(
        " ",
      ),
    });
  }
  if (appeared.length) {
    changes.push({
      key: "new_warnings",
      tone: "warning",
      text: appeared.length === 1
        ? "A new warning sign appeared that wasn’t there before."
        : `${COUNTS[appeared.length]} new warning signs appeared that weren’t there before.`,
      detail: appeared.map((key) => reason(key, now.state)).join(" "),
    });
  }
  // Too little was held against each other to say that nothing changed.
  if (!changes.length && !isEnough(then, now, isOrdinary)) return null;
  return changes.sort((x, y) => ORDER.indexOf(x.tone) - ORDER.indexOf(y.tone));
}

// The words of the Autopsy stand under a title there; here a bare number gets its name.
const NAMES: Partial<Record<SignKey, string>> = { margin: "Left as profit", debt: "Debt" };
function reason(key: SignKey, state: State): string {
  const { text } = readSign(key, state);
  return NAMES[key] && /^[$\d]/.test(text) ? `${NAMES[key]}: ${text}.` : `${text}.`;
}

function cashChange(then: Point, now: Point, currency: string): Change | null {
  const [before, after] = [then.state.free_cash_flow, now.state.free_cash_flow];
  const moved = less(after, before);
  if (moved === null) return null;
  const size = Math.max(Math.abs(before!), Math.abs(now.state.sales ?? 0) / 100);
  if (moved === 0 || Math.abs(moved) < size * CASH_LINE / 100) return null;
  return {
    key: "cash",
    tone: moved > 0 ? "better" : "worse",
    text: moved > 0 ? "Cash generation improved." : "Cash generation got weaker.",
    detail: `Free cash flow in twelve months: ${money(after!, currency)}, ${
      money(before!, currency)
    } before.`,
  };
}

function growthChange(points: Point[], a: number, b: number): Change | null {
  const growthAt = (i: number): Num => points[i]?.state.versus?.sales_change ?? null;
  const [before, after] = [growthAt(a), growthAt(b)];
  const moved = less(after, before);
  // The growth of a quarter against the growth of a whole year says little.
  if (isYear(points[a].state.period) !== isYear(points[b].state.period)) return null;
  if (moved === null || Math.abs(moved) < GROWTH_LINE) return null;
  const isBetter = moved > 0;
  let text: string;
  if (Math.abs(after!) < GROWTH_LINE) {
    text = `Sales ${before! < 0 ? "fell" : "grew"} before, now they stand still.`;
  } else if (before! >= 0 && after! < 0) text = "Sales grew before, now they fall.";
  else if (before! < 0 && after! >= 0) text = "Sales fell before, now they grow.";
  else if (after! < 0) text = isBetter ? "Sales fall more slowly." : "Sales fall faster.";
  else {
    let inARow = 0;
    for (let i = b; i > 0; i--) {
      const step = less(growthAt(i), growthAt(i - 1));
      const isNext = isYear(points[i].state.period) === isYear(points[i - 1].state.period);
      if (step === null || !isNext || step === 0 || step > 0 !== isBetter) break;
      inARow++;
    }
    const unit = isYear(points[b].state.period) ? "year" : "quarter";
    const row = inARow < 2
      ? ""
      : inARow === 2
      ? ` for the second ${unit} in a row`
      : ` for ${inARow} ${unit}s in a row`;
    text = `Sales growth ${isBetter ? "picked up" : "slowed"}${row}.`;
  }
  const against = isYear(points[b].state.period) ? "in a year" : "against the same quarter a year earlier";
  return {
    key: "growth",
    tone: isBetter ? "better" : "worse",
    text,
    detail: `Sales ${grew(after!)} ${against}. At the earlier report they ${grew(before!)}.`,
  };
}

function marginChange(then: Point, now: Point): Change | null {
  const [before, after] = [then.state.margin, now.state.margin];
  const moved = less(after, before);
  if (moved === null || then.recounts !== now.recounts || Math.abs(moved) < MARGIN_LINE) return null;
  // Next to no sales: the percentages run into the thousands and say nothing.
  if (Math.min(before!, after!) < -100 || Math.max(before!, after!) > 100) return null;
  return {
    key: "margin",
    tone: moved > 0 ? "better" : "worse",
    text: moved > 0 ? "More of its sales is left as profit." : "Less of its sales is left as profit.",
    detail: `Operating margin over twelve months: ${percent(after!, 1)}, ${percent(before!, 1)} before.`,
  };
}

function debtChange(then: Point, now: Point, currency: string): Change | null {
  const owed = (s: State) => less(s.debt, s.cash);
  const [before, after] = [owed(then.state), owed(now.state)];
  const moved = less(after, before);
  const sales = now.state.sales;
  if (moved === null || !sales || sales < 0 || Math.abs(moved) < sales * DEBT_LINE / 100) return null;
  const say = (v: number) =>
    `${money(Math.abs(v), currency)} ${v > 0 ? "more debt than cash" : "more cash than debt"}`;
  return {
    key: "debt",
    tone: moved < 0 ? "better" : "worse",
    text: moved < 0 ? "It owes less, counting its cash." : "It owes more, counting its cash.",
    detail: `It has ${say(after!)}. Before, it had ${say(before!)}.`,
  };
}

function sharesChange(then: Point, now: Point): Change | null {
  const [before, after] = [then.state.shares, now.state.shares];
  if (!before || !after) return null;
  const moved = (after / before - 1) * 100;
  if (Math.abs(moved) < SHARES_LINE) return null;
  return {
    key: "shares",
    tone: moved < 0 ? "better" : "worse",
    text: moved < 0
      ? "There are fewer shares, so each one is a bigger part."
      : "There are more shares, so each one is a smaller part.",
    detail: `${percent(Math.abs(moved), 1)} ${moved < 0 ? "fewer" : "more"} shares than before.`,
  };
}

const grew = (v: number) =>
  Math.abs(v) < 0.05 ? "stayed level" : `${v > 0 ? "grew" : "fell"} ${percent(Math.abs(v), 1)}`;

const money = (value: number, currency: string): string =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    notation: "compact",
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(value);

// Deep Dive 2.0: the shared story layer. Chapter and card shapes, the render context, number phrases and the
// sentences more than one chapter uses (the big question, the tightest test). Pure TS (no Deno APIs).
// Text rules (docs/deep-dive/SPEC.md section 4): every number comes from a Derived or fact field, the words follow the
// data (grew or shrank, wider or narrower), no advice words, no em dashes, no exclamation marks.
// Paragraph text is plain text: render.ts escapes it, then turns [[ref:<card id>]] into "Chart N" links.

import type { ReportFacts } from "./adapter.ts";
import type { Check, Derived } from "./derive.ts";
import type { ClientData, PriceTexts } from "./client.ts";
import { esc, fmt, fmtMoney, pct } from "./format.ts";
import { NODATA, table, wide } from "./charts.ts";
import { A_KIND, WHY_NOT_CASH } from "../../sec/financial.ts";
import { plainName } from "../../today/company_words.ts";

export interface Para {
  /** The bold claim that opens the paragraph. */
  lead: string;
  body: string;
}

export interface Card {
  /** Unique on the page; Chart N links point here. */
  id: string;
  /** Titled cards get a "Chart N" number in page order. */
  title?: string;
  sub?: string;
  /** Ready HTML (already escaped). */
  html: string;
  /** Wrap html in <div class="chart">. */
  chart?: boolean;
  src?: string;
  /** Ready HTML from tbl(). */
  table?: string;
  span2?: boolean;
}

export interface Chapter {
  id: string;
  chip: string;
  src: string;
  h2: string;
  verdict: Para;
  /** Ready HTML placed between the head and the story (the big question box). */
  intro?: string;
  story: Para[];
  cards: Card[];
  upshot: string | null;
}

export interface Ctx {
  f: ReportFacts;
  d: Derived;
  /** "Apple" for "Apple Inc.". */
  short: string;
  /** "fiscal 2025". */
  L: string;
  price: number | null;
  priceDate: string | null;
  pt: PriceTexts;
  data: ClientData;
  /** ISO code of the fact pack's reporting currency ("USD" for legacy reports). */
  currency: string;
  /**
   * True when the figures are not in dollars: the page then has no price box and makes no price comparison,
   * because a dollar price needs the filing-date exchange rate and the ADR ratio (SPEC section 3), not in place yet.
   */
  priceOff: boolean;
}

type Num = number | null;

// ---------------------------------------------------------------- small helpers

export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const last = (a: Num[]): Num => (a.length ? a[a.length - 1] : null);
/** The value for the fiscal year right before the latest; null when that year is not on record (a gap). */
export const prev = (d: Derived, a: Num[]): Num => (d.priorIndex === null ? null : a[d.priorIndex] ?? null);
export const ref = (id: string): string => `[[ref:${id}]]`;
export const fyT = (y: number): string => `fiscal ${y}`;
export const m = (v: Num): string => fmtMoney(v);
export const p = (v: Num, d = 1): string => pct(v, d);
export const pa = (v: Num, d = 1): string => pct(isNum(v) ? Math.abs(v) : null, d);
export const usd = (v: Num): string => fmt(v, "usd_ps");
export const usd0 = (v: Num): string => fmt(v, "usd_ps", { digits: 0 });
/** "0.7 points" without a sign. */
export const pts = (v: Num): string => fmt(isNum(v) ? Math.abs(v) : null, "pp", { sign: false });
/** "15.00 billion" / "48.2 million" shares. */
export function shareText(v: Num): string {
  if (!isNum(v)) return "not on record";
  return v >= 1e9 ? `${(v / 1e9).toFixed(2)} billion` : `${(v / 1e6).toFixed(1)} million`;
}
/** "cash and short-term investments", or "cash" when no year tags short-term investments (older reports). */
export function cashName(c: { f: ReportFacts }): string {
  return c.f.annual.some((r) => isNum(r.short_term_investments)) ? "cash and short-term investments" : "cash";
}
/** Cents kept per sales dollar: 46.9 -> "47 cents". */
export const cents = (marginPct: number): string => `${Math.round(marginPct)} cents`;

/** Whether a share price says anything on this page: it needs a model value, or a profit per share to divide it by. */
export function canCompare({ d }: Pick<Ctx, "d">): boolean {
  return !!d.dcf || (last(d.eps) ?? 0) > 0;
}

/** The one honest note on price comparisons for a report whose figures are not in dollars. */
export function priceOffNote(c: Pick<Ctx, "currency">): string {
  return `The figures are in ${c.currency}, the currency of the filings, and per-share values are per reported share. ` +
    "The share price in the United States cannot be " +
    "compared with them directly, so this Deep Dive shows no price to earnings and no growth that the price assumes.";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2025-10-31" -> "31 Oct 2025"; anything else -> "". */
export function dateText(iso: string | null | undefined): string {
  const mt = typeof iso === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  if (!mt) return "";
  const mo = Number(mt[2]);
  if (mo < 1 || mo > 12) return "";
  return `${Number(mt[3])} ${MONTHS[mo - 1]} ${mt[1]}`;
}

/** "2024-11-01" -> "1 November 2024". */
export function longDateText(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return `${day} ${MONTHS_LONG[month - 1]} ${year}`;
}

/** "0927" -> "September". */
export function monthOf(mmdd: string | null): string | null {
  const mo = mmdd && /^\d{4}$/.test(mmdd) ? Number(mmdd.slice(0, 2)) : 0;
  return mo >= 1 && mo <= 12 ? MONTHS_LONG[mo - 1] : null;
}

/** "Apple Inc." -> "Apple", "Progressive CORP/OH/" -> "Progressive": the name the Today page uses, as it reads in a
 *  sentence. Keeps the name when stripping would leave nothing. */
export function shortName(name: string, ticker = ""): string {
  if (ticker === "MCD") return "McDonald's";
  const plain = plainName(
    ticker,
    name.replace(/\s+/g, " ").replace(/\/\s*$/, "").replace(/\s+A[\s/]?S$/i, ""),
  );
  return plain.replace(/ \(.*\)$/, "") || name;
}

/** "rose" / "fell" / "stayed flat" for a percent change. */
export function moved(v: number, up = "rose", down = "fell", flat = "stayed flat"): string {
  return Math.abs(v) < 0.05 ? flat : v > 0 ? up : down;
}

/** "a and b", "a, b and c". */
export function listText(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** "4-for-1", "3-for-2"; a reverse split reads "1-for-10". */
export function splitRatioText(ratio: number): string {
  const forward = ratio >= 1 ? ratio : 1 / ratio;
  for (const base of [1, 2, 3, 4]) {
    const top = Math.round(forward * base);
    if (Math.abs(forward * base - top) < 1e-6) {
      return ratio >= 1 ? `${top}-for-${base}` : `${base}-for-${top}`;
    }
  }
  return ratio >= 1 ? `${round1(forward)}-for-1` : `1-for-${round1(forward)}`;
}
const round1 = (v: number): string => String(Math.round(v * 10) / 10);

/**
 * The one note that share counts and EPS of earlier years are on the latest basis, or null when nothing was
 * adjusted: "Adjusted for a 4-for-1 split in fiscal 2020." A split found from the share counts alone says so.
 */
export function splitNote(d: Derived): string | null {
  if (!d.splits.length) return null;
  const parts = d.splits.map((x) => {
    const t = splitRatioText(x.ratio);
    return `${/^(8|11-|18-)/.test(t) ? "an" : "a"} ${t}${x.ratio < 1 ? " reverse" : ""} split in ${
      fyT(x.fiscalYear)
    }`;
  });
  return d.splits.every((x) => x.source === "pack")
    ? `Adjusted for ${listText(parts)}.`
    : `Adjusted for what looks like ${listText(parts)}, judged from the share count and earnings per share.`;
}

/** Percent change between two positive values, else null. */
export function chg(from: Num, to: Num): Num {
  return isNum(from) && isNum(to) && from > 0 ? (to / from - 1) * 100 : null;
}

/** Percent change of a figure that can be a loss. Null when it goes through zero or to many times the old amount: "fell
 *  3,629%" says less than the two amounts. */
export function grew(from: Num, to: Num): Num {
  const v = isNum(to) && to >= 0 ? chg(from, to) : null;
  return v !== null && v <= 500 ? v : null;
}

/** "Free cash flow fell 12% to $3.1B.", or the two amounts where a percent says nothing. */
export function moveSentence(name: string, from: Num, to: Num): string {
  if (!isNum(from) || !isNum(to)) return "";
  const v = grew(from, to);
  return v === null
    ? `${name} went from ${m(from)} to ${m(to)}.`
    : `${name} ${moved(v)} ${pa(v, 0)} to ${m(to)}.`;
}

/** The same for net profit, in words that also fit a loss. */
export function profitSentence(from: Num, to: Num): string {
  if (!isNum(from) || !isNum(to)) return "";
  if (from >= 0 && to >= 0) return moveSentence("Net profit", from, to);
  if (from >= 0) return `A net profit of ${m(from)} turned into a net loss of ${m(-to)}.`;
  if (to >= 0) return `A net loss of ${m(-from)} turned into a net profit of ${m(to)}.`;
  return to === from
    ? `The net loss stayed at ${m(-to)}.`
    : `The net loss ${to < from ? "grew" : "shrank"} from ${m(-from)} to ${m(-to)}.`;
}

/** Index of the first and last non-null values. */
export function span(a: Num[]): { i: number; j: number } | null {
  const i = a.findIndex(isNum);
  if (i < 0) return null;
  let j = a.length - 1;
  while (j > i && !isNum(a[j])) j--;
  return { i, j };
}

/** How far back sales can be compared: "over the years on record", or since when they are counted as they are now. */
export function overYears(d: Derived): string {
  const { recounted, from } = salesSince(d);
  return recounted ? `since ${fyT(from)}` : "over the years on record";
}

/** The first year whose sales are counted like the latest one's, and whether years before it are counted another way. */
export function salesSince(d: Derived): { from: number; recounted: boolean } {
  const i = d.alike.revenue.findIndex(isNum);
  return {
    from: d.years[i] ?? d.latest.fiscal_year,
    recounted: d.revenue.some((v, k) => k < i && isNum(v)),
  };
}

/** Why growth does not start at the first year. */
export function recountNote(d: Derived): string {
  const { from, recounted } = salesSince(d);
  return recounted
    ? `The company now counts its sales in another way, for example without a part it sold. It gives ${
      fyT(from)
    } and later that way, so growth starts there.`
    : "";
}

/** Fiscal years whose value fell against the year before. */
export function fallYears(d: Derived, a: Num[]): number[] {
  const out: number[] = [];
  for (let k = 1; k < a.length; k++) {
    const x = a[k - 1], y = a[k];
    if (isNum(x) && isNum(y) && y < x && d.years[k] - d.years[k - 1] === 1) out.push(d.years[k]);
  }
  return out;
}

/** Min and max with their fiscal years. */
export function extremes(
  d: Derived,
  a: Num[],
): { min: number; minY: number; max: number; maxY: number } | null {
  let r: { min: number; minY: number; max: number; maxY: number } | null = null;
  a.forEach((v, k) => {
    if (!isNum(v)) return;
    if (!r) r = { min: v, minY: d.years[k], max: v, maxY: d.years[k] };
    if (v < r.min) Object.assign(r, { min: v, minY: d.years[k] });
    if (v >= r.max) Object.assign(r, { max: v, maxY: d.years[k] });
  });
  return r;
}

// ---------------------------------------------------------------- card builders

/** A narrow and a wide variant for a span-two card; one empty state when there is no data. */
export function pair(build: (width: number) => string): string {
  const n = build(360);
  return n === NODATA ? NODATA : wide(n, build(720));
}

/** The "Show table" view behind a chart, stacked on phones. */
export function tbl(caption: string, head: string[], rows: string[][]): string {
  return table({ caption, head, rows }).replace('<details class="tbl">', '<details class="tbl stack">');
}

/** A short list of label and value rows. Values are ready HTML. */
export function ratioRows(rows: Array<[string, string]>): string {
  return `<div class="ratios">${
    rows.map(([l, v]) => `<div><span>${esc(l)}</span><b>${v}</b></div>`).join("")
  }</div>`;
}

// ---------------------------------------------------------------- shared sentences

/** Distance from a check's line in its own unit; positive = clear of the line. */
export function margin(c: Check): number | null {
  if (!isNum(c.current)) return null;
  return c.direction === "above" ? c.current - c.threshold : c.threshold - c.current;
}

export type CheckStatus = "ok" | "watch" | "bad" | "none";

/** OK, Watch (passes by under 2 points; half a point for the 1% share-count line), Tripped, or not checkable. */
export function checkStatus(c: Check): CheckStatus {
  if (c.passes === null) return "none";
  if (!c.passes) return "bad";
  const mg = margin(c);
  const band = c.key === "share_count" ? 0.5 : 2;
  return mg !== null && mg < band ? "watch" : "ok";
}

/** A check's label with a lower-case first letter, for use inside a sentence. */
export const checkLabel = (c: Check): string => c.label.charAt(0).toLowerCase() + c.label.slice(1);

/** "One of the four tests passes", "None of the four tests pass", "Three of the four tests pass". */
export function countOfFour(n: number, verb: [string, string] = ["passes", "pass"]): string {
  const w = n === 0 ? "None" : word(n).replace(/^./, (x) => x.toUpperCase());
  return `${w} of the four tests ${n === 1 ? verb[0] : verb[1]}`;
}

export const STATUS_TEXT: Record<CheckStatus, string> = {
  ok: "OK",
  watch: "Watch",
  bad: "Warning",
  none: "Not disclosed",
};

/** A check's current value as text ("13.5%"). */
export const checkNow = (c: Check): string => fmt(c.current, c.unit);
/** A check's line as text ("6.0%"). */
export const checkLine = (c: Check): string => fmt(c.threshold, c.unit);

/** Decimals that keep a number on its own side of the limit: "80%" read as wrong next to "under our limit of 80%". */
function checkDigits(k: Check): number {
  const from = k.key === "fcf_conversion" ? 0 : 1, v = k.current ?? 0;
  const at = (x: number, n: number) => Number(x.toFixed(n));
  for (let n = from; n < 4; n++) {
    if (
      v === k.threshold ||
      Math.sign(at(v, n) - at(k.threshold, Math.max(1, n))) === Math.sign(v - k.threshold)
    ) {
      return n;
    }
  }
  return from;
}

/** The number and the limit are the same to three decimals: "under our limit" would not be seen. */
export const isAtLimit = (k: Check): boolean => (k.current ?? NaN).toFixed(3) === k.threshold.toFixed(3);

/** The limit alone, with as many decimals as the number beside it: "1%", "11.4%". */
export const checkSize = (k: Check): string =>
  fmt(k.threshold, k.unit, { digits: Math.max(1, checkDigits(k)) }).replace(/\.0+%$/, "%");

/** What happened, in plain words: "Share count fell 2.2%". Never the rule itself, which reads like news. */
export function checkResult(k: Check): string {
  const v = k.current;
  if (v === null) return k.label;
  const n = checkDigits(k), isLevel = Number(v.toFixed(n)) === 0;
  switch (k.key) {
    case "revenue_growth":
      return isLevel ? "Sales stayed level" : `Sales ${v > 0 ? "grew" : "fell"} ${pa(v, n)}`;
    case "op_margin":
      return `Operating margin was ${p(v, n)}`;
    case "fcf_conversion":
      return v < 0
        ? "Over three years more cash went out than came in"
        : `Over three years ${p(v, n)} of the profit arrived as free cash`;
    case "share_count":
      return isLevel ? "Share count stayed level" : `Share count ${v > 0 ? "rose" : "fell"} ${pa(v, n)}`;
  }
}

/** Where the warning starts: "a rise of 1% or more would be a warning", or "our limit is a rise of 1%" once it is on. */
export function checkLimit(k: Check): string {
  const line = `${checkSize(k)}${k.key === "fcf_conversion" ? " of the profit" : ""}`;
  const isShares = k.key === "share_count";
  if (k.key === "revenue_growth") {
    // "Sales fell 2.9%. Our limit is 11%." read as if a fall of 2.9% were well inside the limit.
    const isOn = k.passes === false, size = line.replace(/^[−-]/, "");
    if (Math.abs(k.threshold) < 0.05) return isOn ? "any fall is a warning" : "any fall would be a warning";
    const way = k.threshold > 0 ? "growth" : "a fall";
    return isOn
      ? `our limit is ${way} of ${size}`
      : `${way} of ${size} or ${k.threshold > 0 ? "less" : "more"} would be a warning`;
  }
  if (k.passes === false) return isShares ? `our limit is a rise of ${line}` : `our limit is ${line}`;
  return isShares ? `a rise of ${line} or more would be a warning` : `${line} or less would be a warning`;
}

export const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);
/** "Share count fell 2.2%. A rise of 1% or more would be a warning." */
export const checkText = (k: Check): string => `${checkResult(k)}. ${upper(checkLimit(k))}.`;
/** The same inside a sentence: "share count fell 2.2%, and a rise of 1% or more would be a warning". */
export const checkClause = (k: Check): string => `${lower(checkResult(k))}, and ${checkLimit(k)}`;

/** Escaped text whose negative amounts keep their minus: "−$14.0M" broke after the sign on a phone. */
export const wholeAmounts = (html: string): string =>
  html.replace(/−\$[\d.,]*\d[A-Z]?/g, '<span class="whole">$&</span>');

/** For how many years the cash lasts at the latest free cash flow; null when cash is coming in or not on record. */
export function runwayYears(d: Derived): number | null {
  const fcf = last(d.fcf), cash = last(d.cash);
  return isNum(fcf) && fcf < 0 && isNum(cash) && cash > 0 ? cash / -fcf : null;
}

/** The same in a sentence, or "". `mark` adds the sign of the number check to an amount. */
export function runway(
  { d, L }: Pick<Ctx, "d" | "L">,
  mark: (shown: string, ...fields: string[]) => string = (shown) => shown,
): string {
  const years = runwayYears(d);
  return years === null
    ? ""
    : `At the ${L} free cash flow of ${mark(m(last(d.fcf)), "free_cash_flow")}, its ${
      mark(m(last(d.cash)), "cash", "short_term_investments")
    } of cash would last about ${years.toFixed(1)} years.`;
}

/** The first tripped check, else the passing check closest to its line, else null. */
export function tightest(d: Derived): Check | null {
  const bad = d.checks.find((c) => c.passes === false);
  if (bad) return bad;
  let best: Check | null = null;
  for (const c of d.checks) {
    const mg = margin(c);
    if (c.passes !== true || mg === null) continue;
    if (!best || mg < (margin(best) as number)) best = c;
  }
  return best;
}

/** One sentence about the tightest test, for upshots. */
export function tightestSentence(c: Ctx, here = false): string {
  const t = tightest(c.d);
  const where = here ? "" : " in the Risks chapter";
  if (!t) return `None of the four tests${where} can be checked from these filings.`;
  const bad = c.d.checks.filter((x) => x.passes === false).length;
  if (t.passes !== false) {
    return `Of the four tests${where}, this one is closest to its limit: ${checkClause(t)}.`;
  }
  return bad === 1
    ? `One of the four tests${where} gives a warning: ${checkClause(t)}.`
    : `${upper(word(bad))} of the four tests${where} give a warning. The first: ${checkClause(t)}.`;
}

const baseOf = (dcf: Derived["dcf"]) => dcf?.scenarios.find((s) => s.key === "base") ?? null;

/** The base-case growth rate, when the model exists. */
export function baseCase(c: Ctx) {
  return baseOf(c.d.dcf);
}

/** Which of the three years is in the way: ". It was below zero in fiscal 2024". */
function notPaying(d: Derived): string {
  if (!d.years.length) return ", cash, debt and a share count";
  const { fiscal_year: y } = d.latest;
  const of = (x: number) => d.fcf[d.years.indexOf(x)] ?? null;
  const years = [y - 2, y - 1, y];
  const absent = years.filter((x) => of(x) === null), below = years.filter((x) => (of(x) ?? 1) <= 0);
  const named = below.length ? below : absent;
  if (!named.length) return ", cash, debt and a share count";
  return `. ${below.length ? "It was not positive" : "It is not on record"} for ${listText(named.map(fyT))}`;
}

/** Why there is no model range, and when there is one again. */
export function noModel({ d }: Pick<Ctx, "d">): { why: string; back: string } {
  if (d.financial) {
    return {
      why:
        `our cash-flow model values a company by its free cash flow and its debt, and those do not say what ${
          A_KIND[d.financial]
        } is worth`,
      back: "",
    };
  }
  if (d.belowZero) {
    const all = (baseOf(d.belowZero)?.value ?? 0) <= 0;
    return {
      why: `${
        all ? "" : "in the bear case "
      }the net debt is larger than what the model finds the business worth`,
      back: "The estimate returns when the debt is smaller or the free cash flow larger.",
    };
  }
  const { fiscal_year: y } = d.latest;
  const isPaying = [y - 2, y - 1, y].every((x) => (d.fcf[d.years.indexOf(x)] ?? 0) > 0);
  const missing = [
    ...(last(d.cash) === null ? ["cash"] : []),
    ...(last(d.debt) === null ? ["debt"] : []),
    ...(last(d.shares) === null ? ["share count"] : []),
  ];
  return isPaying && missing.length
    ? {
      why: `the company's data at the SEC does not give its ${listText(missing)} for ${fyT(y)}`,
      back: `The estimate returns once the ${listText(missing)} ${
        missing.length > 1 ? "are" : "is"
      } on record.`,
    }
    : {
      why: `it needs three straight years of positive free cash flow${notPaying(d)}`,
      back: "The estimate returns once three straight years of positive free cash flow are on record.",
    };
}

/** What the big question asks about, so the bottom line can answer it from its own data. */
export type BigQuestionKind = "loss" | "shrink" | "eps_vs_sales" | "dilution" | "pace" | "generic";

/** The one question the summary asks and the bottom line answers. Built from the data, never generic advice. */
export function bigQuestion(c: Ctx): string {
  return bigQuestionInfo(c).text;
}

/** The big question with its kind. */
export function bigQuestionInfo(c: Ctx): { text: string; kind: BigQuestionKind } {
  const q = (kind: BigQuestionKind, text: string) => ({ kind, text });
  const { d, short: S, L } = c;
  const ni = last(d.netIncome);
  const rev = last(d.revenue);
  // A company with a loss can still have cash left over (Ford): then the cash is not running down.
  const cash = (last(d.fcf) ?? 0) > 0 ? null : last(d.cash) || null;
  const g = d.growth.revenueCagr5 ?? d.growth.revenueCagrAll;
  const om = last(d.opMargin);
  const sh = d.sharesChange1y;
  if (isNum(ni) && ni <= 0) {
    return q(
      "loss",
      isNum(rev) && rev > 0
        ? `Can ${S} turn sales of ${m(rev)} into a profit${
          isNum(cash) ? ` before its ${m(cash)} of cash runs down` : ""
        }?`
        : `Can ${S} reach a profit${isNum(cash) ? ` before its ${m(cash)} of cash runs down` : ""}?`,
    );
  }
  const yoy = d.growth.revenueYoY;
  if ((isNum(g) && g < 0) || (isNum(yoy) && yoy < 0)) {
    const fell = isNum(yoy) && yoy < 0 ? `sales fell ${pa(yoy)} in ${L}` : `sales shrank ${pa(g)} a year`;
    return q(
      "shrink",
      `Can ${S} grow sales again after ${fell}${
        isNum(om) && om > 0 ? `, while keeping an operating margin near ${p(om, 0)}` : ""
      }?`,
    );
  }
  if (isNum(sh) && sh <= -0.5 && isNum(g)) {
    return q(
      "eps_vs_sales",
      `Can ${S} keep earnings per share growing faster than sales, with sales up ${p(g)} a year ${
        isNum(d.growth.revenueCagr5) ? "over five years" : overYears(d)
      } and the share count down ${pa(sh)} in ${L}?`,
    );
  }
  if (isNum(sh) && sh >= 1) {
    return q(
      "dilution",
      `Can ${S} grow profit fast enough to outrun a share count that rose ${p(sh)} in ${L}?`,
    );
  }
  if (isNum(g) && isNum(om)) {
    return q(
      "pace",
      `Can ${S} keep sales growing about ${p(g, 0)} a year, the pace of the last ${
        isNum(d.growth.revenueCagr5) ? "five years" : "few years"
      }, with an operating margin near ${p(om, 0)}?`,
    );
  }
  return q("generic", `Can ${S} keep growing sales and profit from the level of ${L}?`);
}

/** Plain summary of the four tests: how many pass, are tripped, or cannot be checked. */
export function checkCounts(d: Derived): { pass: number; bad: number; none: number } {
  return {
    pass: d.checks.filter((x) => x.passes === true).length,
    bad: d.checks.filter((x) => x.passes === false).length,
    none: d.checks.filter((x) => x.passes === null).length,
  };
}

/** What the four tests look at. Said wherever they all pass, so that nobody reads it as "nothing is wrong". */
export const testsScope = (d: Pick<Derived, "financial">): string =>
  d.financial
    ? `They look at sales growth, the operating margin and the number of shares. The one on cash is not used for ${
      A_KIND[d.financial]
    }.`
    : "They look at sales growth, the operating margin, cash behind the profit and the number of shares. Debt is not one of them.";

/** "one cannot be checked": how the tests without an answer are named. For a bank the one on cash is not asked. */
export function unanswered(d: Derived): string[] {
  const open =
    d.checks.filter((x) => x.passes === null && !(d.financial && x.key === "fcf_conversion")).length;
  return [
    ...(open > 0 ? [`${word(open)} cannot be checked`] : []),
    ...(d.financial ? [`one is not used for ${A_KIND[d.financial]}`] : []),
  ];
}

/** What this Deep Dive does not show of a bank or the like, and why. */
export function leftOutForFinancials(d: Derived): string {
  return d.financial
    ? `${
      WHY_NOT_CASH[d.financial]
    } So this Deep Dive shows no score for debt, no test on cash and no value from a cash-flow model.`
    : "";
}

/** A debt that the four tests do not see, when it is as heavy as the score for it goes. */
export function heavyDebt(c: Pick<Ctx, "d" | "L">): string {
  const { d, L } = c;
  const [net, fcf] = [last(d.netCash), last(d.fcf)];
  if (d.scorecard.find((row) => row.key === "health")?.score !== 0 || !isNum(net)) return "";
  return isNum(fcf) && fcf > 0
    ? `The debt here is heavy: ${m(-net)} more than its cash, or ${
      (-net / fcf).toFixed(1)
    } years of ${L} free cash flow.`
    : `The debt here is heavy: ${m(-net)} more than its cash, with no free cash flow in ${L} to pay it down.`;
}

export const NUM_WORDS = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];
export const word = (n: number): string => NUM_WORDS[n] ?? String(n);

/** How a payout ratio (cash returned / FCF) reads: "more than", "about all of" or "part of" the cash made. */
export function payoutText(ratio: number): string {
  if (ratio > 1.02) {
    return `${
      pct(ratio * 100, 0)
    } of the cash it made, more than it made, so the gap came from savings or new debt`;
  }
  if (ratio >= 0.98) return "about all of the cash it made";
  return `${pct(ratio * 100, 0)} of the cash it made, and the rest stayed in the business`;
}

/** Share counts for charts and tables: billions for large companies, millions below one billion. */
export function shareSeries(
  values: Num[],
): { values: Num[]; unit: "shares_b" | "plain"; sub: string; text: (v: Num) => string } {
  const max = Math.max(0, ...values.filter(isNum));
  if (max >= 1e9) {
    return { values, unit: "shares_b", sub: "billions", text: (v) => fmt(v, "shares_b") };
  }
  return {
    values: values.map((v) => (isNum(v) ? v / 1e6 : null)),
    unit: "plain",
    sub: "millions",
    text: (v) => (isNum(v) ? `${(v / 1e6).toFixed(1)}M` : fmt(null, "plain")),
  };
}

/** Chart references in a chapter's text that do not point to a titled card of the same chapter (should be none). */
export function localRefProblems(ch: Chapter): string[] {
  const titled = new Set(ch.cards.filter((c) => c.title).map((c) => c.id));
  const texts = [
    ch.verdict.lead,
    ch.verdict.body,
    ...ch.story.flatMap((s) => [s.lead, s.body]),
    ch.upshot ?? "",
  ];
  const out: string[] = [];
  for (const t of texts) {
    for (const mt of t.matchAll(/\[\[ref:([^\]]+)\]\]/g)) {
      if (!titled.has(mt[1])) out.push(`${ch.id}: ${mt[1]}`);
    }
  }
  return out;
}

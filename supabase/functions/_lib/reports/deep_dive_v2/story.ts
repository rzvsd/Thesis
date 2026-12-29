// Deep Dive 2.0: the shared story layer. Chapter and card shapes, the render context, number phrases and the
// sentences more than one chapter uses (the big question, the tightest test). Pure TS (no Deno APIs).
// Text rules (docs/deep-dive/SPEC.md section 4): every number comes from a Derived or fact field, the words follow the
// data (grew or shrank, wider or narrower), no advice words, no em dashes, no exclamation marks.
// Paragraph text is plain text: render.ts escapes it, then turns [[ref:<card id>]] into "Chart N" links.

import type { ReportFacts } from "./adapter.ts";
import type { Check, Derived } from "./derive.ts";
import type { ClientData, PriceTexts } from "./client.ts";
import { esc, fmt, fmtMoney, pct, word } from "./format.ts";
export { word };
import { NODATA, table, wide } from "./charts.ts";
import { A_KIND, WHY_NOT_CASH } from "../../sec/financial.ts";
import { A_BUILDER } from "./judge.ts";
import { named } from "./yardsticks.ts";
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

/** Whether a share price says anything on this page: it needs a profit per share to be divided by. */
export function canCompare({ d }: Pick<Ctx, "d">): boolean {
  return (last(d.eps) ?? 0) > 0;
}

/** The one honest note on price comparisons for a report whose figures are not in dollars. */
export function priceOffNote(c: Pick<Ctx, "currency">): string {
  return `The figures are in ${c.currency}, the currency of the filings, and per-share values are per reported share. ` +
    "The share price in the United States cannot be " +
    "compared with them directly, so this Deep Dive shows no price to earnings.";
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
    name.replace(/\s+/g, " ").replace(/\s*\/\s*[A-Z]{2,3}\s*\/?\s*$/, "").replace(/\/\s*$/, "").replace(
      /\s+A[\s/]?S$/i,
      "",
    ),
  );
  // "The Boeing Company" is Boeing, and never "The Boeing".
  const own = /^the .+ (company|co)\.?$/i.test(name.trim()) ? plain.replace(/^the /i, "") : plain;
  return own.replace(/ \(.*\)$/, "") || name;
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
  const judged = c.without?.value ?? c.current;
  return c.direction === "above" ? judged - c.threshold : c.threshold - judged;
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

/** A light that is on for a reason these numbers do not tell: "Look here", never a verdict (DECISIONS D37). */
export const isLookHere = (c: Check): boolean =>
  c.passes === false && (c.cashGap?.kind === "jump" || c.charge !== undefined);
/** What stands beside the light. */
export const statusText = (c: Check): string => isLookHere(c) ? "Look here" : STATUS_TEXT[checkStatus(c)];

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
      return `Operating margin was ${p(v, n)}${
        k.without ? `, ${p(k.without.value, n)} without a one-time gain` : ""
      }`;
    case "fcf_conversion":
      return v < 0
        ? `Over three years more cash went out than came in${
          k.without
            ? `; without one-time amounts ${p(k.without.value, 0)} of the profit would have arrived`
            : ""
        }`
        : `Over three years ${p(v, n)} of the profit arrived as free cash${
          k.without ? `, ${p(k.without.value, 0)} without one-time amounts` : ""
        }`;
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
export const checkClause = (k: Check): string =>
  `${lower(checkResult(k))}, and ${checkLimit(k)}${
    k.charge ? `, but the report names a one-time charge in it: ${named(k.charge)}` : ""
  }`;

/** Why the debt of a company with a finance business of its own is not set against its free cash flow. */
export const WHY_LENT =
  "It also lends to its customers, and much of this debt pays for those loans. Customers pay them back, so free cash flow does not show how heavy the debt is.";

/** Escaped text whose negative amounts keep their minus: "−$14.0M" broke after the sign on a phone. */
export const wholeAmounts = (html: string): string =>
  html.replace(/−\$[\d.,]*\d[A-Z]?/g, '<span class="whole">$&</span>');

/** For how many years the cash lasts at the latest free cash flow; null when the business brings in cash. */
export function runwayYears(d: Derived): number | null {
  return d.runway;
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

/** "three of the five", "each of the five". */
export const ofYears = ({ made, of }: { made: number; of: number }): string =>
  `${made === of ? "each" : word(made)} of the ${word(of)}`;

/** The one-time amounts of the newest year that weigh most in its profit, gains and charges alike: Intel's loss of 2025
 *  holds a gain that is larger than its charges. */
const heldIn = ({ d }: Pick<Ctx, "d">) => {
  const profit = Math.abs(last(d.netIncome) ?? Infinity);
  return d.events.profit
    .filter((one) => one.fiscal_year === d.latest.fiscal_year && Math.abs(one.amount) >= profit * 0.1)
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 3);
};

/** " The result of fiscal 2025 holds large one-time amounts, such as ...", else "". "Such as": a reading is never sure to
 *  have found them all. */
export function heldText(c: Pick<Ctx, "d" | "L">): string {
  const found = heldIn(c);
  return found.length > 0
    ? ` The result of ${c.L} holds large one-time amounts, such as ${listText(found.map(named))}.`
    : "";
}

/** " The reports name one-time amounts that play a part in this: ..." behind a change of the profit, of the operating
 *  margin or of both, else "". */
export function behindText({ d }: Pick<Ctx, "d">, ...of: Array<"profit" | "margin" | "cash">): string {
  const all = of.flatMap((key) => d.behind[key]);
  const found = all.filter((one, i) =>
    all.findIndex((other) => other.what === one.what && other.fiscal_year === one.fiscal_year) === i
  );
  return found.length > 0
    ? ` The reports name ${
      found.length === 1 ? "a one-time amount that plays" : "one-time amounts that play"
    } a part in this: ${listText(found.map(named))}.`
    : "";
}

/** The same behind a change of the gross margin: only amounts whose sentence puts them in the cost of sales, as Ford does with
 *  its electric cars. A brand written down does not touch the gross profit. */
export function goodsCostText({ d }: Pick<Ctx, "d">): string {
  const found = d.behind.margin.filter((one) =>
    /\bcosts? of (?:goods|sales|products?|revenues?)/i.test(one.quote)
  );
  return found.length > 0
    ? behindText({ d: { ...d, behind: { ...d.behind, margin: found } } }, "margin")
    : "";
}

/** " The report names a part of this change that ...", for sales that came or went with a business, else "". */
export function addedText({ d }: Pick<Ctx, "d">): string {
  return d.behind.sales.length > 0
    ? ` The report names a part of this change that did not come from the business as it was: ${
      listText(d.behind.sales.map(named))
    }.`
    : "";
}

/** Did one-time amounts make at least half of the rise of the profit, or bought sales half of the growth? */
export function isCarried({ d }: Pick<Ctx, "d">, by: "profit" | "sales"): boolean {
  const all = by === "profit" ? d.netIncome : d.alike.revenue;
  const now = last(all), before = prev(d, all);
  if (!isNum(now) || !isNum(before) || now <= before) return false;
  return d.behind[by].reduce((sum, one) => sum + Math.abs(one.amount), 0) * 2 >= now - before;
}

/** " Its sales go up and down: ..." for a company where a fall is no news by itself, else "". */
export const swingText = ({ d }: Pick<Ctx, "d">): string =>
  d.swings && (d.growth.revenueYoY ?? 0) < 0
    ? ` Its sales go up and down: they fell in ${word(d.swings.falls)} of the ${
      word(d.swings.of)
    } years before.`
    : "";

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

/** What the big question asks about, so the bottom line can answer it from its own data. */
export type BigQuestionKind =
  | "loss"
  | "carried"
  | "shrink"
  | "eps_vs_sales"
  | "dilution"
  | "pace"
  | "generic";

/** The one question the summary asks and the bottom line answers. Built from the data, never generic advice. */
export function bigQuestion(c: Ctx): string {
  return bigQuestionInfo(c).text;
}

/** Percent more shares in a year from which they are the question. */
const MANY_SHARES = 3;
/** Points between the newest year and a usual one that are still the same pace. */
export const SAME_PACE = 2;

/** The big question with its kind. */
export function bigQuestionInfo(c: Ctx): { text: string; kind: BigQuestionKind } {
  const q = (kind: BigQuestionKind, text: string) => ({ kind, text });
  const { d, short: S, L } = c;
  const ni = last(d.netIncome);
  const rev = last(d.revenue);
  // A company with a loss can still bring in cash (Ford, Intel): then the cash is not running down.
  const cash = d.runway === null ? null : last(d.cash) || null;
  const om = last(d.opMargin);
  const sh = d.sharesChange1y;
  if (isNum(ni) && d.rareLoss) {
    const held = heldIn(c);
    // Only where the charges outweigh the gains: else they are not why it lost money.
    const charge = held.reduce((sum, one) => sum + one.amount, 0) < 0
      ? held.find((one) => one.amount < 0)
      : undefined;
    return q(
      "loss",
      `Can ${S} make a profit again after it lost ${m(-ni)} in ${L}${
        charge ? `, with a one-time charge in it: ${named(charge)}` : ""
      }${isNum(cash) ? `, before its ${m(cash)} of cash runs down` : ""}?`,
    );
  }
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
  if (isNum(yoy) && yoy < 0) {
    return q(
      "shrink",
      `Can ${S} grow sales again after they fell ${pa(yoy)} in ${L}${
        isNum(om) && om > 0 && d.opMarginWithout === null
          ? `, while keeping an operating margin near ${p(om, 0)}`
          : ""
      }?`,
    );
  }
  if (isCarried(c, "profit")) {
    return q(
      "carried",
      `How much does ${S} earn in a year without one-time amounts such as ${named(d.behind.profit[0])}?`,
    );
  }
  if (isNum(sh) && sh <= -0.5 && isNum(yoy)) {
    return q(
      "eps_vs_sales",
      `Can ${S} keep earnings per share growing faster than sales, with sales up ${
        p(yoy)
      } and the share count down ${pa(sh)} in ${L}?`,
    );
  }
  if (isNum(sh) && sh >= MANY_SHARES && d.builder !== "property") {
    return q(
      "dilution",
      `Can ${S} grow profit fast enough to outrun a share count that rose ${p(sh)} in ${L}?`,
    );
  }
  const usual = d.growth.usual5?.value;
  if (isNum(usual) && isNum(yoy)) {
    // The pace of the past only where the newest year still has it: else the change of pace is the question.
    const isSame = Math.abs(yoy - usual) <= SAME_PACE;
    return q(
      "pace",
      isSame
        ? `Can ${S} keep sales growing about ${p(usual, 0)} a year, as in a usual year of the last ${
          word(d.growth.usual5!.years)
        }${
          isNum(om) && om > 0 && d.opMarginWithout === null
            ? `, with an operating margin near ${p(om, 0)}`
            : ""
        }?`
        : yoy < usual
        ? `Is slower growth the new normal for ${S}: ${p(yoy)} in ${L}, against ${
          p(usual)
        } in a usual year of the last ${word(d.growth.usual5!.years)}?`
        : `Can ${S} hold on to its faster growth: ${p(yoy)} in ${L}, against ${
          p(usual)
        } in a usual year of the last ${word(d.growth.usual5!.years)}?`,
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
export const testsScope = (
  d: Pick<Derived, "financial" | "builder"> & Partial<Pick<Derived, "checks">>,
): string =>
  d.financial
    ? `They look at sales growth, the operating margin and the number of shares. The one on cash is not used for ${
      A_KIND[d.financial]
    }.`
    : d.builder
    ? `They look at ${
      d.builder === "property"
        ? "sales growth and the operating margin. The ones on cash and on the number of shares are"
        : "sales growth, the operating margin and the number of shares. The one on cash is"
    } not used for ${A_BUILDER[d.builder]}. Debt is not one of them.`
    : d.checks?.some((x) => x.key === "share_count" && x.notFor)
    ? "They look at sales growth, the operating margin and cash behind the profit. Debt is not one of them."
    : "They look at sales growth, the operating margin, cash behind the profit and the number of shares. Debt is not one of them.";

/** "one is not used for a bank", "two are not used for a property company". */
function notUsed(d: Derived): string[] {
  const out = d.checks.flatMap((x) => x.notFor ?? []);
  return [...new Set(out)].map((kind) => {
    const many = out.filter((one) => one === kind).length;
    return `${word(many)} ${many === 1 ? "is" : "are"} not used for ${kind}`;
  });
}

/** "one cannot be checked": how the tests without an answer are named. For a bank the one on cash is not asked. */
export function unanswered(d: Derived): string[] {
  const open = d.checks.filter((x) => x.passes === null && !x.notFor).length;
  return [
    ...(open > 0 ? [`${word(open)} cannot be checked`] : []),
    ...notUsed(d),
  ];
}

/** What this Deep Dive does not show of a bank or the like, and why. */
export function leftOutForFinancials(d: Derived): string {
  return d.financial
    ? `${WHY_NOT_CASH[d.financial]} So this Deep Dive shows no score for debt and no test on cash.`
    : "";
}

/** A debt that the four tests do not see, when it is as heavy as the score for it goes. */
export function heavyDebt({ d }: Pick<Ctx, "d">): string {
  const net = last(d.netCash);
  if (d.scorecard.find((row) => row.key === "health")?.score !== 0 || !isNum(net)) return "";
  const years = debtYears(d);
  return years !== null
    ? `The debt here is heavy: ${m(-net)} more than its cash, or ${
      years.toFixed(1)
    } usual years of free cash flow.`
    : `The debt here is heavy: ${
      m(-net)
    } more than its cash, with no free cash flow in a usual year to pay it down.`;
}

/** Net debt in years of a usual free cash flow. Null without debt, without such cash, and for a company that always
 *  builds with new debt or lends to its customers. */
export function debtYears(d: Derived): number | null {
  const net = last(d.netCash);
  if (d.builder || d.lends || !isNum(net) || net >= 0 || !isNum(d.usualFcf) || d.usualFcf <= 0) return null;
  return -net / d.usualFcf;
}

/** How a payout ratio (cash returned / FCF) reads: "more than", "about all of" or "part of" the cash made. */
export function payoutText({ ratio, without }: { ratio: number; without: Num }): string {
  if (ratio > 1.02) {
    return `${pct(ratio * 100, 0)} of the cash it made${
      isNum(without)
        ? `, or ${pct(without * 100, 0)} without the one-time payments its reports name`
        : ". The rest came from savings, new debt or things it sold"
    }`;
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

// The Short version (SPEC section 3.00, DECISIONS D36): what opens first. The question, what changed, the
// key numbers, a few charts and the four tests, all from the same values as the full chapters, so the
// two never disagree. On screen only: the PDF always holds the full report. Pure TS (no Deno APIs).
import { caseAgainst } from "../../before_buy/argument.ts";
import { columns, lines, NODATA } from "./charts.ts";
import { checksHtml } from "./chapters_b.ts";
import { esc } from "./format.ts";
import { CASH_FIELDS, marked, markedYear, shareField } from "./number_check.ts";
import {
  quarterChart,
  quarterFigures,
  quarterName,
  type QuarterView,
  quarterView,
} from "./chapters_quarter.ts";
import type { Measure } from "../../reading/reasons.ts";
import { A_BUILDER } from "./judge.ts";
import { A_KIND } from "../../sec/financial.ts";
import {
  bigQuestion,
  cashName,
  type Chapter,
  type Ctx,
  fyT,
  grew,
  isNum,
  last,
  m,
  p,
  pa,
  prev,
  ratioRows,
  runway,
  runwayYears,
  saidText,
  salesSince,
  SAYS,
  swingText,
  upper,
  usd,
  wholeAmounts,
} from "./story.ts";

/** The section's id; the switch and links to chapters rely on it. */
export const SHORT_ID = "short";
/** Years in a chart: enough for the direction, still readable on a phone. */
const CHART_YEARS = 6;
const MOST_ROWS = 6;
const MOST_POINTS = 6;
/** Of the year on the page of a quarter, which has points of its own. */
const MOST_WITH_QUARTER = 3;
const ROWS_WITH_QUARTER = 3;
/** Points of the margin from which it moved. */
const SMALL_MARGIN_STEP = 0.1;
/** Cash for longer than this is not a worry of today. */
const LONG_RUNWAY_YEARS = 10;

/** In amounts, where a percent says nothing: more than six times as much. */
const wentUp = (name: string, from: number, to: string) => `${name} went up from ${m(from)} to ${to}.`;
const isLeap = (from: number | null, to: number | null): boolean =>
  isNum(from) && from > 0 && isNum(to) && to > from && grew(from, to) === null;

/** "Sales grew 5.1% to $4.2B.", "It lost $1.1B, against a profit of $0.3B." Empty when it cannot be compared. */
function moveOf(
  name: string,
  before: number | null,
  now: number | null,
  shown: (amount: number) => string,
): string {
  if (!isNum(now)) return "";
  const isProfit = name === "Net profit";
  if (isProfit && now < 0 && isNum(before) && m(before) === m(now)) {
    return `It lost ${shown(-now)}, about as much as a year before.`;
  }
  if (isProfit && now < 0) {
    return `It lost ${shown(-now)}${
      isNum(before)
        ? `, against a ${before < 0 ? "loss" : "profit"} of ${m(Math.abs(before))} a year before`
        : ""
    }.`;
  }
  if (isProfit && isNum(before) && before < 0) {
    return `It made ${shown(now)}, against a loss of ${m(-before)} a year before.`;
  }
  if (isLeap(before, now)) return wentUp(name, before!, shown(now));
  const percent = grew(before, now);
  if (percent !== null) {
    return Math.abs(percent) < 0.05
      ? `${name} stayed level at ${shown(now)}.`
      : `${name} ${percent > 0 ? "grew" : "fell"} ${pa(percent)} to ${shown(now)}.`;
  }
  return isNum(before) && m(before) !== m(now)
    ? `${name} went from ${m(before)} to ${shown(now)}.`
    : `${name} ${name === "Sales" ? "were" : "was"} ${shown(now)}.`;
}

/** What the quarter says against the same quarter a year before, each with the company's own reason. */
export function quarterPoints(c: Ctx, q: QuarterView): string[] {
  const now = quarterFigures(q.now), then = quarterFigures(q.before);
  const mark = (field: string) => (amount: number) => marked(c.f, q.now.label, m(amount), field);
  const seen = new Set<string>();
  const why = (words: string, of: Measure) =>
    words ? [words + saidText(c, of, { span: "quarter", most: 1, seen })] : [];
  const step = isNum(now.opMargin) && isNum(then.opMargin) ? now.opMargin - then.opMargin : null;
  return [
    ...why(moveOf("Sales", then.sales, now.sales, mark("revenue")), "sales"),
    ...(step !== null && Math.abs(step) >= SMALL_MARGIN_STEP && !c.d.financial
      ? why(
        marginText(marked(c.f, q.now.label, p(now.opMargin), "revenue", "operating_income"), then.opMargin!),
        "margin",
      )
      : []),
    ...why(moveOf("Net profit", then.profit, now.profit, mark("net_income")), "profit"),
    ...(c.d.financial
      ? []
      : why(moveOf("Free cash flow", then.fcf, now.fcf, mark("free_cash_flow")), "cash")),
  ];
}

const marginText = (now: string, before: number) =>
  `The operating margin was ${now}, against ${p(before)} a year before.`;

/** What changed in the newest full year, in the order of the income statement. Only what the figures say, and the company's
 *  own sentence on why: no word on whether it is good or bad (DECISIONS D41). Cash that runs out is never cut. */
export function points(c: Ctx, most = MOST_POINTS): string[] {
  const { d } = c;
  const at = d.years.length - 1;
  const mark = (shown: string, ...fields: string[]) => markedYear(c, at, shown, ...fields);
  const amount = (field: string) => (v: number) => mark(m(v), field);
  const seen = new Set<string>();
  const why = (words: string, of: Measure) => words ? [words + saidText(c, of, { most: 1, seen })] : [];
  const margin = last(d.opMargin), step = d.marginChange1y.op, shares = d.sharesChange1y;
  const lasts = (runwayYears(d) ?? Infinity) <= LONG_RUNWAY_YEARS ? runway(c, mark) : "";
  const list = [
    ...why(
      moveOf("Sales", prev(d, d.alike.revenue), last(d.revenue), amount("revenue")) + swingText(c),
      "sales",
    ),
    ...(isNum(margin) && isNum(step) && Math.abs(step) >= SMALL_MARGIN_STEP
      ? why(marginText(mark(p(margin), "revenue", "operating_income"), margin - step), "margin")
      : []),
    ...why(moveOf("Net profit", prev(d, d.netIncome), last(d.netIncome), amount("net_income")), "profit"),
    ...why(moveOf("Free cash flow", prev(d, d.fcf), last(d.fcf), amount("free_cash_flow")), "cash"),
    ...(isNum(shares) && Math.abs(shares) >= 0.5
      ? why(
        `The number of shares ${shares > 0 ? "rose" : "fell"} ${
          mark(pa(shares), shareField(c, at))
        }, so each one is a ${shares > 0 ? "smaller" : "larger"} part of the company.`,
        "shares",
      )
      : []),
    ...argumentsOf(c).flatMap((one) =>
      one.kind === "customer"
        ? [`One customer brings in ${p(one.percent, 0)} of its sales.`]
        : one.kind === "goods"
        ? why(`Unsold goods grew ${p(one.stock.growth, 0)}, faster than sales.`, "goods")
        : one.kind === "bills"
        ? why(`Unpaid bills grew ${p(one.stock.growth, 0)}, faster than sales.`, "bills")
        : []
    ),
  ];
  return [...list.slice(0, lasts ? most - 1 : most), ...(lasts ? [lasts] : [])];
}

function argumentsOf(c: Ctx) {
  if (!c.d.years.length) return [];
  const { strongest, others } = caseAgainst(c.d, c.f.customers);
  return strongest ? [strongest, ...others] : others;
}

/** What the figures say, and below it, set apart, what the company says. */
function withSaid(point: string): string {
  const [fact, ...said] = point.split(SAYS);
  return wholeAmounts(esc(fact)) +
    said.map((words) => `<span class="say">${wholeAmounts(esc(SAYS.trim() + words))}</span>`).join("");
}

function pointsHtml(c: Ctx, q: QuarterView | null): string {
  // A Deep Dive on a quarter: the quarter first, then the full year, each under its own name.
  const groups = (q
    ? [
      {
        when: `${quarterName(q.now)}${q.before ? ", against a year before" : ""}`,
        list: quarterPoints(c, q),
      },
      { when: `The full year ${c.L}`, list: points(c, MOST_WITH_QUARTER) },
    ]
    : [{ when: c.d.prior ? `${upper(c.L)}, against a year before` : upper(c.L), list: points(c) }])
    .filter((one) => one.list.length > 0);
  return groups.length === 0
    ? ""
    : `<div class="points"><div class="pt"><h3>What changed</h3>${
      groups.map(({ when, list }) =>
        `<p class="when">${esc(when)}</p><ul>${
          list.map((x) => `<li><i aria-hidden="true">•</i><span>${withSaid(x)}</span></li>`).join("")
        }</ul>`
      ).join("")
    }</div></div>`;
}

const card = (title: string, sub: string, body: string, wide = false): string =>
  `<div class="card${wide ? " span2" : ""}"><h3>${esc(title)}</h3>${
    sub ? `<div class="sub">${esc(sub)}</div>` : ""
  }${body}</div>`;

function numbersCard(c: Ctx, most: number): string {
  const { d, L } = c;
  const at = d.years.length - 1;
  const rows: Array<[string, string]> = [];
  const add = (label: string, v: number | null, show: (v: number) => string, ...fields: string[]) => {
    if (isNum(v)) rows.push([label, esc(markedYear(c, at, show(v), ...fields))]);
  };
  add("Net profit", last(d.netIncome), m, "net_income");
  add("Profit per share", last(d.eps), usd, "eps_diluted");
  add(`Sales growth a year since ${fyT(salesSince(d).from)}`, d.growth.revenueCagrAll, (v) => p(v));
  add("Gross margin", last(d.grossMargin), (v) => p(v), "revenue", "gross_profit");
  add(cashName(c).replace(/^./, (x) => x.toUpperCase()), last(d.cash), m, ...CASH_FIELDS);
  add("Debt", last(d.debt), m, "debt_total");
  const { buybacks, dividends } = d.cashReturn5;
  if (isNum(buybacks) && isNum(dividends)) {
    rows.push(["Paid to owners in five years", esc(m(buybacks + dividends))]);
  }
  rows.splice(most);
  return rows.length
    ? card("More key numbers", L.replace(/^./, (x) => x.toUpperCase()), ratioRows(rows))
    : "";
}

function chartCards(c: Ctx, quarterCard: string): string {
  const { d } = c;
  const cut = <T>(a: T[]): T[] => a.slice(-CHART_YEARS);
  const labels = cut(d.labels);
  const two = (a: Array<number | null>) => cut(a).filter(isNum).length > 1;
  const out: string[] = [];
  const add = (title: string, sub: string, svg: string) => {
    if (svg !== NODATA) out.push(card(title, sub, `<div class="chart">${svg}</div>`));
  };
  if (quarterCard) out.push(quarterCard);
  if (two(d.revenue)) {
    const isBoth = two(d.netIncome);
    add(
      isBoth ? "Sales and net profit" : "Sales",
      "Full years",
      columns({
        title: isBoth ? "Sales and net profit by year" : "Sales by year",
        labels,
        series: [
          { name: "Sales", values: cut(d.revenue), tone: "s1" },
          ...(isBoth ? [{ name: "Net profit", values: cut(d.netIncome), tone: "s4" as const }] : []),
        ],
        unit: "usd",
        labelLast: true,
        height: 135,
      }),
    );
  }
  // The quarter's own chart takes the place of the second one.
  if (quarterCard) return out.join("");
  if (two(d.fcf)) {
    add(
      "Free cash flow",
      "The cash left over, full years",
      columns({
        title: "Free cash flow by year",
        labels,
        series: [{ name: "Free cash flow", values: cut(d.fcf), tone: "s3" }],
        unit: "usd",
        labelLast: true,
        height: 120,
      }),
    );
  } else if (two(d.opMargin)) {
    add(
      "Operating margin",
      "Operating profit out of every 100 of sales",
      lines({
        title: "Operating margin by year",
        labels,
        series: [{ name: "Operating margin", values: cut(d.opMargin), tone: "s3" }],
        unit: "pct",
        labelLast: true,
        height: 120,
      }),
    );
  }
  return out.join("");
}

/** The whole Short version, from the chapters that are already built. */
export function shortHtml(c: Ctx, chapters: Chapter[]): string {
  const q = quarterView(c.f);
  const of = (id: string) => chapters.find((ch) => ch.id === id);
  const quarter = of("quarter"), bottom = of("bottom");
  const first = quarter ?? of("summary");
  const sales = q && quarterChart(c, q, "", "Sales", "sales", 120);
  const quarterCard = sales
    ? card(sales.title ?? "", "With the same quarter a year before", `<div class="chart">${sales.html}</div>`)
    : "";
  const answer = bottom
    ? `<div class="bigq"><span class="k">${
      quarter ? `The big question, on the full year ${esc(c.L)}` : "The big question"
    }</span><p>${esc(bigQuestion(c))}</p><p class="ans">${esc(bottom.verdict.lead)}</p></div>`
    : "";
  return `<section id="${SHORT_ID}"><div class="sec-head"><div class="sec-kicker"><span class="chap">In short</span></div>${
    first ? `<h2>${esc(first.verdict.lead)}</h2>` : ""
  }</div>${answer}${pointsHtml(c, q)}<div class="grid2">${numbersCard(c, q ? ROWS_WITH_QUARTER : MOST_ROWS)}${
    chartCards(c, quarterCard)
  }${
    c.d.checks.some((k) => k.current !== null)
      ? card(
        "Warning tests",
        q
          ? `On the full year ${c.L}`
          : c.d.financial
          ? `The tests that fit ${A_KIND[c.d.financial]}`
          : c.d.builder
          ? `The tests that fit ${A_BUILDER[c.d.builder]}`
          : "The same for every company",
        checksHtml(c, true),
      )
      : ""
  }</div>` +
    `<div class="more"><a class="cta" href="#${
      esc(chapters[0].id)
    }">Read the full Deep Dive</a></div></section>`;
}

// The Short version (SPEC section 3.00, DECISIONS D34): what opens first. The answer, what is good, what is worrying, the
// value estimate, the key numbers, a few charts and the four tests, all from the same values as the full chapters, so the
// two never disagree. On screen only: the PDF always holds the full report. Pure TS (no Deno APIs).
import { caseAgainst } from "../../before_buy/argument.ts";
import { columns, lines, NODATA } from "./charts.ts";
import { checksHtml } from "./chapters_b.ts";
import { esc, fmt } from "./format.ts";
import { CASH_FIELDS, markedYear } from "./number_check.ts";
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
  salesSince,
  usd,
  usd0,
  wholeAmounts,
} from "./story.ts";

/** The section's id; the switch and links to chapters rely on it. */
export const SHORT_ID = "short";
/** Years in a chart: enough for the direction, still readable on a phone. */
const CHART_YEARS = 6;
const MOST_ROWS = 6;
const MOST_GOOD = 3;
/** One more than on the good side, so that a warning that is on is not cut. */
const MOST_WORRIES = 4;
/** Cash for longer than this is not a worry of today. */
const LONG_RUNWAY_YEARS = 10;
/** Debt that takes longer than this to pay from free cash flow is a worry. */
const LONG_DEBT_YEARS = 3;

/** What speaks for the company and what against it, the weightiest first. Only from numbers on record. */
export function points(c: Ctx): { good: string[]; worry: string[] } {
  const { d, short: S, L } = c;
  const good: string[] = [], worry: string[] = [];
  const mark = (shown: string, ...fields: string[]) => markedYear(c, d.years.length - 1, shown, ...fields);
  const profit = last(d.netIncome), before = prev(d, d.netIncome);
  if (isNum(profit) && profit < 0) {
    worry.push(`It lost ${mark(m(-profit), "net_income")} in ${L}.`);
    if (isNum(before) && before < profit && m(before) !== m(profit)) {
      good.push(`The loss is smaller than the ${m(-before)} of the year before.`);
    }
    if (isNum(before) && before < 0 && before > profit) worry.push(`The loss grew, from ${m(-before)}.`);
  }
  const cash = (runwayYears(d) ?? Infinity) <= LONG_RUNWAY_YEARS ? runway(c) : "";
  if (cash) worry.push(cash);

  // A test that gives a warning is a worry, also when the number itself went up.
  const on = (key: string) => d.checks.find((k) => k.key === key && k.passes === false);
  const under = (k: { threshold: number }) => `under our limit of ${p(k.threshold).replace(/\.0%$/, "%")}`;
  const slow = on("revenue_growth"), thin = on("op_margin"), unpaid = on("fcf_conversion");
  const sales = d.growth.revenueYoY, rev = mark(m(last(d.revenue)), "revenue");
  if (isNum(sales) && sales >= 0.5) {
    if (slow) worry.push(`Sales grew ${pa(sales)} to ${rev}, ${under(slow)}.`);
    else good.push(`Sales grew ${pa(sales)} to ${rev}.`);
  }
  if (isNum(sales) && sales <= -0.5) worry.push(`Sales fell ${pa(sales)} to ${rev}.`);

  const earned = grew(before, profit);
  if (isNum(profit) && profit > 0 && isNum(earned) && Math.abs(earned) >= 0.5) {
    const amount = mark(m(profit), "net_income");
    if (earned > 0) good.push(`Net profit grew ${pa(earned)} to ${amount}.`);
    else worry.push(`Net profit fell ${pa(earned)} to ${amount}.`);
  }
  if (unpaid && isNum(unpaid.current) && unpaid.current >= 0) {
    worry.push(
      `Over three years only ${p(unpaid.current, 0)} of the profit arrived as free cash, ${under(unpaid)}.`,
    );
  }

  const shares = d.sharesChange1y;
  if (isNum(shares) && shares >= 1) {
    worry.push(`There are ${pa(shares)} more shares, so each one is a smaller part of ${S}.`);
  }

  const margin = last(d.opMargin), step = d.marginChange1y.op;
  if (thin && isNum(margin)) {
    worry.push(`Operating margin was ${mark(p(margin), "revenue", "operating_income")}, ${under(thin)}.`);
  } else if (isNum(margin) && margin > 0 && isNum(step) && Math.abs(step) >= 0.1) {
    const text = `It keeps ${
      mark(p(margin), "revenue", "operating_income")
    } of its sales as operating profit, ${fmt(Math.abs(step), "pp", { sign: false })} ${
      step > 0 ? "more" : "less"
    } than the year before.`;
    (step > 0 ? good : worry).push(text);
  }

  for (const one of argumentsOf(c)) {
    if (one.kind === "customer") worry.push(`One customer brings in ${p(one.percent, 0)} of its sales.`);
    if (one.kind === "goods") worry.push(`Unsold goods grew ${p(one.stock.growth, 0)}, faster than sales.`);
    if (one.kind === "bills") worry.push(`Unpaid bills grew ${p(one.stock.growth, 0)}, faster than sales.`);
  }

  const free = last(d.fcf), moved = grew(prev(d, d.fcf), free);
  if (isNum(free) && free > 0 && isNum(moved) && Math.abs(moved) >= 1) {
    const amount = mark(m(free), "free_cash_flow");
    if (moved > 0) good.push(`Free cash flow, the cash left over, grew ${pa(moved, 0)} to ${amount}.`);
    else worry.push(`Free cash flow, the cash left over, fell ${pa(moved, 0)} to ${amount}.`);
  }

  const net = last(d.netCash);
  if (isNum(net) && net >= 0) {
    good.push(`It has ${mark(m(net), ...CASH_FIELDS, "debt_total")} more in ${cashName(c)} than it owes.`);
  } else if (isNum(net) && isNum(free) && free > 0 && -net / free > LONG_DEBT_YEARS) {
    worry.push(
      `It owes ${mark(m(-net), ...CASH_FIELDS, "debt_total")} more than it has. That is ${
        (-net / free).toFixed(1)
      } years of free cash flow.`,
    );
  } else if (isNum(net) && isNum(free) && free <= 0) {
    worry.push(`It owes ${m(-net)} more than it has, with no free cash flow to pay it down.`);
  }

  if (isNum(shares) && shares <= -0.5) {
    good.push(`There are ${pa(shares)} fewer shares, so each one is a larger part of ${S}.`);
  }
  const paid = d.cashReturn5.ratio;
  if (isNum(paid) && paid > 1.02) {
    worry.push("Over five years it paid its owners more than its free cash flow.");
  }
  return { good: good.slice(0, MOST_GOOD), worry: worry.slice(0, MOST_WORRIES) };
}

function argumentsOf(c: Ctx) {
  if (!c.d.years.length) return [];
  const { strongest, others } = caseAgainst(c.d, c.f.customers);
  return strongest ? [strongest, ...others] : others;
}

function pointsHtml(c: Ctx): string {
  const { good, worry } = points(c);
  const list = (title: string, cls: string, sign: string, items: string[], none: string) =>
    `<div class="pt ${cls}"><h3>${esc(title)}</h3>${
      items.length
        ? `<ul>${
          items.map((x) => `<li><i aria-hidden="true">${sign}</i><span>${wholeAmounts(esc(x))}</span></li>`)
            .join("")
        }</ul>`
        : `<p class="note">${esc(none)}</p>`
    }</div>`;
  return `<div class="points">${
    list("What is good", "good", "+", good, "Nothing in these numbers stands out as good.")
  }${
    list(
      "What is worrying",
      "worry",
      "−",
      worry,
      "Nothing in these numbers stands out as a worry. That does not make it safe.",
    )
  }</div>`;
}

const card = (title: string, sub: string, body: string, wide = false): string =>
  `<div class="card${wide ? " span2" : ""}"><h3>${esc(title)}</h3>${
    sub ? `<div class="sub">${esc(sub)}</div>` : ""
  }${body}</div>`;

/** The value estimate (DCF). "" without a model: the price box above says why. */
function valueCard(c: Ctx): string {
  const { dcf } = c.d;
  if (!dcf) return "";
  const names = { bear: "Bear case", base: "Base case", bull: "Bull case" };
  const rows = dcf.scenarios.map((s): [string, string] => [
    `${names[s.key]}: free cash flow ${s.growth < 0 ? "shrinks" : "grows"} ${pa(s.growth)} a year`,
    esc(usd0(s.value)),
  ]);
  const compared = c.priceOff ? "" : ratioRows([
    [
      "Your price against the base case",
      `<span data-dd="gap" class="${c.pt.gapClass}">${esc(c.pt.gap)}</span>`,
    ],
    ["Growth that your price asks for", `<span data-dd="implied">${esc(c.pt.implied)}</span>`],
  ]).replace(
    '<div class="ratios"',
    `<div class="ratios" data-dd-when="price"${c.price === null ? " hidden" : ""}`,
  );
  return card(
    "What a share could be worth (DCF)",
    `Our cash-flow model, ${c.priceOff ? `in ${c.currency} per reported share` : "per share"}`,
    ratioRows(rows) + compared +
      `<p class="note">${
        esc(
          `A sum on the company's own cash with a ${p(dcf.wacc)} discount rate. Not a forecast of the price.`,
        )
      }</p>`,
  );
}

function numbersCard(c: Ctx): string {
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
  rows.splice(MOST_ROWS);
  return rows.length
    ? card("More key numbers", L.replace(/^./, (x) => x.toUpperCase()), ratioRows(rows))
    : "";
}

function chartCards(c: Ctx, quarterChart: string): string {
  const { d } = c;
  const cut = <T>(a: T[]): T[] => a.slice(-CHART_YEARS);
  const labels = cut(d.labels);
  const two = (a: Array<number | null>) => cut(a).filter(isNum).length > 1;
  const out: string[] = [];
  const add = (title: string, sub: string, svg: string) => {
    if (svg !== NODATA) out.push(card(title, sub, `<div class="chart">${svg}</div>`));
  };
  if (quarterChart) out.push(quarterChart);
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
        height: 150,
      }),
    );
  }
  if (two(d.fcf)) {
    add(
      "Free cash flow",
      "The cash left after running the business and paying for equipment",
      columns({
        title: "Free cash flow by year",
        labels,
        series: [{ name: "Free cash flow", values: cut(d.fcf), tone: "s3" }],
        unit: "usd",
        labelLast: true,
        height: 135,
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
        height: 135,
      }),
    );
  }
  return out.join("");
}

/** The whole Short version, from the chapters that are already built. */
export function shortHtml(c: Ctx, chapters: Chapter[]): string {
  const of = (id: string) => chapters.find((ch) => ch.id === id);
  const quarter = of("quarter"), bottom = of("bottom");
  const first = quarter ?? of("summary");
  const sales = quarter?.cards.find((x) => x.id === "q-sales");
  const quarterChart = sales
    ? card(sales.title ?? "", sales.sub ?? "", `<div class="chart">${sales.html}</div>`)
    : "";
  const answer = bottom
    ? `<div class="bigq"><span class="k">${
      quarter ? `The big question, on the full year ${esc(c.L)}` : "The big question"
    }</span><p>${esc(bigQuestion(c))}</p><p class="ans">${esc(bottom.verdict.lead)}</p></div>`
    : "";
  return `<section id="${SHORT_ID}"><div class="sec-head"><div class="sec-kicker"><span class="chap">In short</span></div>${
    first ? `<h2>${esc(first.verdict.lead)}</h2>` : ""
  }</div>${answer}${pointsHtml(c)}<div class="grid2">${valueCard(c)}${numbersCard(c)}${
    chartCards(c, quarterChart)
  }${
    c.d.checks.some((k) => k.current !== null)
      ? card("Warning tests", "The same for every company", checksHtml(c, true))
      : ""
  }</div>` +
    `<div class="more"><a class="cta" href="#${
      esc(chapters[0].id)
    }">Read the full Deep Dive</a><p class="note">${
      esc(`Every chart, table and source, in ${chapters.length} chapters.`)
    }</p></div></section>`;
}

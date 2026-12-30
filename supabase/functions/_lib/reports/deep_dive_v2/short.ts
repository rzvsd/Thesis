// The Short version (SPEC section 3.00, DECISIONS D36): what opens first. The answer, what is good, what is worrying, the
// key numbers, a few charts and the four tests, all from the same values as the full chapters, so the
// two never disagree. On screen only: the PDF always holds the full report. Pure TS (no Deno APIs).
import { besideCard } from "./one_time.ts";
import { caseAgainst } from "../../before_buy/argument.ts";
import { columns, lines, NODATA } from "./charts.ts";
import { checksHtml } from "./chapters_b.ts";
import { esc, fmt } from "./format.ts";
import { CASH_FIELDS, marked, markedCheck, markedYear, shareField } from "./number_check.ts";
import {
  quarterBehind,
  quarterChart,
  quarterFigures,
  quarterName,
  type QuarterView,
  quarterView,
} from "./chapters_quarter.ts";
import type { Check } from "./derive.ts";
import { A_BUILDER } from "./judge.ts";
import { named } from "./yardsticks.ts";
import { A_KIND } from "../../sec/financial.ts";
import {
  addedText,
  behindText,
  bigQuestion,
  cashName,
  type Chapter,
  checkResult,
  checkSize,
  type Ctx,
  debtYears,
  fyT,
  grew,
  heldText,
  isAtLimit,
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
  swingText,
  usd,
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
/** A yearly profit that moved less than this percent is neither good news nor a worry: one hedge or one tax item does
 *  that (NextEra, 2025). */
const SMALL_STEP = 2.5;
/** The year's part on the page of a quarter, which has points of its own. */
const MOST_WITH_QUARTER = { good: 1, worry: 1 };
const ROWS_WITH_QUARTER = 3;
/** Cash for longer than this is not a worry of today. */
const LONG_RUNWAY_YEARS = 10;
/** Debt that takes longer than this to pay from free cash flow is a worry. */
const LONG_DEBT_YEARS = 3;

export interface Points {
  good: string[];
  worry: string[];
}

/** `brought`: cash from the business. When that is there, the company chose to spend more on what it builds. */
const cashOut = (free: string, brought: number | null) =>
  isNum(brought) && brought > 0
    ? `It spent more on equipment and buildings than the business brought in: free cash flow was ${free}.`
    : `More cash went out than came in: free cash flow was ${free}.`;
/** In amounts, where a percent says nothing: more than six times as much. */
const wentUp = (name: string, from: number, to: string) => `${name} went up from ${m(from)} to ${to}.`;
const isLeap = (from: number | null, to: number | null): boolean =>
  isNum(from) && from > 0 && isNum(to) && to > from && grew(from, to) === null;

/** What the numbers tell about little cash behind the profit, in one short sentence more. */
function gapHint({ cashGap: gap }: Check): string {
  if (gap?.kind === "building") return " Spending on equipment and buildings takes much of the cash.";
  return gap?.kind === "jump"
    ? ` Usually it is ${p(gap.usual, 0)}, so look here for a one-time payment or gain.`
    : "";
}

/** What the quarter says against the same quarter a year before. */
export function quarterPoints(c: Ctx, q: QuarterView): Points {
  const now = quarterFigures(q.now), then = quarterFigures(q.before);
  const good: string[] = [], worry: string[] = [];
  const mark = (shown: string, field: string) => marked(c.f, q.now.label, shown, field);
  const sales = grew(then.sales, now.sales);
  if (isLeap(then.sales, now.sales)) {
    good.push(wentUp("Sales", then.sales!, mark(m(now.sales), "revenue")));
  }
  if (isNum(sales) && Math.abs(sales) >= 0.5) {
    (sales > 0 ? good : worry).push(
      `Sales ${sales > 0 ? "grew" : "fell"} ${pa(sales)} to ${mark(m(now.sales), "revenue")}.${
        quarterBehind(c, q, "sales")
      }`,
    );
  }
  const profit = now.profit, was = then.profit, why = quarterBehind(c, q, "profit");
  if (isNum(profit) && profit < 0) {
    worry.unshift(
      `It lost ${mark(m(-profit), "net_income")}${
        isNum(was) ? `, against a ${was < 0 ? "loss" : "profit"} of ${m(Math.abs(was))}` : ""
      }.${why}`,
    );
  } else if (isNum(profit) && isNum(was) && was < 0) {
    good.push(`It made ${mark(m(profit), "net_income")}, against a loss of ${m(-was)}.${why}`);
  } else {
    const earned = grew(was, profit);
    if (isLeap(was, profit)) {
      good.push(wentUp("Net profit", was!, mark(m(profit), "net_income")) + why);
    }
    if (isNum(earned) && Math.abs(earned) >= 0.5) {
      (earned > 0 ? good : worry).push(
        `Net profit ${earned > 0 ? "grew" : "fell"} ${pa(earned)} to ${mark(m(profit), "net_income")}.${why}`,
      );
    }
  }
  if (isNum(now.fcf) && now.fcf < 0 && !c.d.builder) {
    worry.push(cashOut(mark(m(now.fcf), "free_cash_flow"), q.now.operating_cash_flow ?? null));
  }
  return { good, worry };
}

/** What speaks for the company and what against it in the newest full year, the weightiest first. Only from numbers on
 *  record. A loss, cash that runs out and every test that gives a warning come first and are never cut. */
export function points(c: Ctx, most = { good: MOST_GOOD, worry: MOST_WORRIES }): Points {
  const { d, short: S, L } = c;
  const good: string[] = [], must: string[] = [], worry: string[] = [];
  const mark = (shown: string, ...fields: string[]) => markedYear(c, d.years.length - 1, shown, ...fields);
  const profit = last(d.netIncome), before = prev(d, d.netIncome);
  if (isNum(profit) && profit < 0) {
    const isBigger = isNum(before) && before < 0 && before > profit && m(before) !== m(profit);
    must.push(
      `It lost ${mark(m(-profit), "net_income")} in ${L}${
        isBigger ? `, more than the ${m(-before)} of the year before` : ""
      }.${heldText(c)}`,
    );
    if (isNum(before) && before < profit && m(before) !== m(profit)) {
      good.push(`The loss is smaller than the ${m(-before)} of the year before.`);
    }
  }
  const cash = (runwayYears(d) ?? Infinity) <= LONG_RUNWAY_YEARS ? runway(c, mark) : "";
  const out = last(d.fcf);
  if (cash) must.push(cash);
  // A power company or a landlord builds with new debt every year: that is how it works.
  else if (isNum(out) && out < 0 && !d.builder) {
    must.push(cashOut(mark(m(out), "free_cash_flow"), last(d.ocf)));
  }

  // A test that gives a warning is a worry, also when the number itself went up.
  const on = (key: string) => d.checks.find((k) => k.key === key && k.passes === false);
  const under = (k: Check) => `${isAtLimit(k) ? "at" : "under"} our limit of ${checkSize(k)}`;
  const slow = on("revenue_growth"), thin = on("op_margin"), unpaid = on("fcf_conversion");
  const diluted = on("share_count");
  const sales = d.growth.revenueYoY, rev = mark(m(last(d.revenue)), "revenue");
  if (slow) {
    const text = checkResult(slow),
      isLevel = text.endsWith("level"),
      fell = !isLevel && (slow.current ?? 0) < 0;
    const isAnyFall = Math.abs(slow.threshold) < 0.05;
    must.push(
      `${text} ${isLevel ? "at" : "to"} ${rev}${fell || isAnyFall ? "" : `, ${under(slow)}`}.${swingText(c)}${
        addedText(c)
      }`,
    );
  } else if (isNum(sales) && sales >= 0.5) {
    good.push(`Sales grew ${pa(sales)} to ${rev}.${addedText(c)}`);
  } else if (isNum(sales) && sales <= -0.5) worry.push(`Sales fell ${pa(sales)} to ${rev}.${addedText(c)}`);

  const earned = grew(before, profit), why = behindText(c, "profit");
  if (isLeap(before, profit)) good.push(wentUp("Net profit", before!, mark(m(profit), "net_income")) + why);
  if (isNum(profit) && profit > 0 && isNum(before) && before < 0) {
    good.push(
      `It made ${mark(m(profit), "net_income")}, after a loss of ${m(-before)} the year before.${why}`,
    );
  }
  if (isNum(profit) && profit > 0 && isNum(earned) && Math.abs(earned) >= SMALL_STEP) {
    const amount = mark(m(profit), "net_income");
    if (earned > 0) good.push(`Net profit grew ${pa(earned)} to ${amount}.${why}`);
    else worry.push(`Net profit fell ${pa(earned)} to ${amount}.${why}`);
  }
  if (unpaid) {
    const text = markedCheck(c, unpaid);
    must.push(
      (unpaid.current ?? 0) < 0
        ? `${text}.`
        : unpaid.without
        ? `${text}. Our limit is ${checkSize(unpaid)}.`
        : `${text.replace("Over three years", "Over three years only")}, ${under(unpaid)}.${gapHint(unpaid)}`,
    );
  }

  const shares = d.sharesChange1y;
  if (diluted && isNum(shares)) {
    must.push(
      `There are ${
        mark(pa(shares), shareField(c, d.years.length - 1))
      } more shares, so each one is a smaller part of ${S}.`,
    );
  }

  const margin = last(d.opMargin), step = d.marginChange1y.op;
  if (thin && isNum(margin)) {
    must.push(
      `${mark(checkResult(thin), "revenue", "operating_income")}, ${under(thin)}.${
        thin.charge ? ` The report names a one-time charge: ${named(thin.charge)}.` : ""
      }`,
    );
  } else if (isNum(margin) && margin > 0 && isNum(step) && Math.abs(step) >= 0.1) {
    const text = `It keeps ${
      mark(p(margin), "revenue", "operating_income")
    } of its sales as operating profit, ${fmt(Math.abs(step), "pp", { sign: false })} ${
      step > 0 ? "more" : "less"
    } than the year before.${behindText(c, "margin")}`;
    (step > 0 ? good : worry).push(text);
  }

  for (const one of argumentsOf(c)) {
    if (one.kind === "customer") worry.push(`One customer brings in ${p(one.percent, 0)} of its sales.`);
    if (one.kind === "goods") worry.push(`Unsold goods grew ${p(one.stock.growth, 0)}, faster than sales.`);
    if (one.kind === "bills") worry.push(`Unpaid bills grew ${p(one.stock.growth, 0)}, faster than sales.`);
  }

  // For those who always build it goes up and down with what they build.
  const free = d.builder ? null : last(d.fcf), moved = grew(prev(d, d.fcf), free);
  if (isNum(free) && free > 0 && isNum(moved) && Math.abs(moved) >= 1) {
    const amount = mark(m(free), "free_cash_flow"), paid = behindText(c, "cash");
    if (moved > 0) good.push(`Free cash flow, the cash left over, grew ${pa(moved, 0)} to ${amount}.${paid}`);
    else worry.push(`Free cash flow, the cash left over, fell ${pa(moved, 0)} to ${amount}.${paid}`);
  }

  if (isLeap(prev(d, d.fcf), free)) {
    good.push(
      wentUp("Free cash flow, the cash left over,", prev(d, d.fcf)!, mark(m(free), "free_cash_flow")),
    );
  }

  const was = prev(d, d.fcf);
  if (isNum(free) && free > 0 && isNum(was) && was < 0) {
    good.push(`Free cash flow, the cash left over, was ${mark(m(free), "free_cash_flow")}, after ${m(was)}.`);
  }

  // Cash and debt of the same size say nothing here.
  const netNow = last(d.netCash), net = isNum(netNow) && m(netNow) !== m(0) ? netNow : null;
  if (isNum(net) && net >= 0) {
    good.push(`It has ${mark(m(net), ...CASH_FIELDS, "debt_total")} more in ${cashName(c)} than it owes.`);
  } else if (isNum(net) && (debtYears(d) ?? 0) > LONG_DEBT_YEARS) {
    worry.push(
      `It owes ${mark(m(-net), ...CASH_FIELDS, "debt_total")} more than it has. That is ${
        debtYears(d)!.toFixed(1)
      } usual years of free cash flow.`,
    );
  } else if (isNum(net) && !d.builder && !d.lends && isNum(d.usualFcf) && d.usualFcf <= 0) {
    worry.push(
      `It owes ${
        mark(m(-net), ...CASH_FIELDS, "debt_total")
      } more than it has, with no free cash flow in a usual year to pay it down.`,
    );
  }

  if (isNum(shares) && shares <= -0.5) {
    good.push(
      `There are ${
        mark(pa(shares), shareField(c, d.years.length - 1))
      } fewer shares, so each one is a larger part of ${S}.`,
    );
  }
  const { ratio: paid, without } = d.cashReturn5;
  if (isNum(paid) && paid > 1.02 && !d.builder && (without ?? paid) > 1.02) {
    worry.push("Over five years it paid its owners more than its free cash flow.");
  }
  return {
    good: good.slice(0, most.good),
    worry: [...must, ...worry].slice(0, Math.max(most.worry, must.length)),
  };
}

function argumentsOf(c: Ctx) {
  if (!c.d.years.length) return [];
  const { strongest, others } = caseAgainst(c.d, c.f.customers);
  return strongest ? [strongest, ...others] : others;
}

function pointsHtml(c: Ctx, q: QuarterView | null): string {
  // A Deep Dive on a quarter: the quarter first, then the full year, each under its own name.
  const groups: Array<{ when: string; points: Points }> = q
    ? [
      {
        when: `${quarterName(q.now)}${q.before ? ", against a year before" : ""}`,
        points: quarterPoints(c, q),
      },
      { when: `The full year ${c.L}`, points: points(c, MOST_WITH_QUARTER) },
    ]
    : [{ when: "", points: points(c) }];
  const list = (title: string, side: keyof Points, sign: string, none: string) => {
    const some = groups.filter((g) => g.points[side].length);
    return `<div class="pt ${side}"><h3>${esc(title)}</h3>${
      some.map((g) =>
        `${g.when ? `<p class="when">${esc(g.when)}</p>` : ""}<ul>${
          g.points[side].map((x) =>
            `<li><i aria-hidden="true">${sign}</i><span>${wholeAmounts(esc(x))}</span></li>`
          ).join("")
        }</ul>`
      ).join("") || `<p class="note">${esc(none)}</p>`
    }</div>`;
  };
  return `<div class="points">${
    list("What is good", "good", "+", "Nothing in these numbers stands out as good.")
  }${
    list(
      "What is worrying",
      "worry",
      "−",
      "Nothing in these numbers stands out as a worry. That does not make it safe.",
    )
  }</div>`;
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
  const beside = besideCard(c);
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
  }</div>${answer}${pointsHtml(c, q)}<div class="grid2">${
    beside ? card(beside.title!, beside.sub!, beside.html, true) : ""
  }${numbersCard(c, q ? ROWS_WITH_QUARTER : MOST_ROWS)}${chartCards(c, quarterCard)}${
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

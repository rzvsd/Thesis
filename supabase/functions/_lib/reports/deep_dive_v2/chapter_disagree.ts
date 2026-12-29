// The first chapter, "Let us disagree" (SPEC section 3.0, DECISIONS D24): the strongest argument against the company, what
// weakens it, what would settle it, and what was checked. The argument is picked in _lib/before_buy/argument.ts; here it
// gets its words. Only in Deep Dives whose pack says what is known of the customers. Pure TS (no Deno APIs).
import {
  type Argument,
  caseAgainst,
  hasReason,
  isAhead,
  MATTERS,
  type Stock,
  type Weakens,
} from "../../before_buy/argument.ts";
import type { Check } from "./derive.ts";
import { gapReason, named } from "./yardsticks.ts";
import { isLeftOut } from "./fact_pack.ts";
import { esc } from "./format.ts";
import { markedYear } from "./number_check.ts";
import {
  type Card,
  type Chapter,
  checkClause,
  checkLabel,
  checkLine,
  checkNow,
  type Ctx,
  dateText,
  grew,
  isNum,
  last,
  m,
  moved,
  p,
  pa,
  type Para,
  prev,
  ratioRows,
  tbl,
  tightest,
} from "./story.ts";

const STATEMENT = {
  goods: "unsold goods (inventories)",
  bills: "unpaid bills (accounts or trade receivables)",
} as const;
const FIELD = { goods: "inventory", bills: "receivables" } as const;

const checkOf = (c: Ctx, key: Check["key"]) => c.d.checks.find((check) => check.key === key)!;
/** "It went from $10.1B to $21.4B", with a mark on a number the printed report did not confirm. */
function fromTo(c: Ctx, kind: "goods" | "bills", stock: Stock): string {
  const at = c.d.years.length - 1;
  const [before, now] = [
    markedYear(c, at - 1, m(stock.before), FIELD[kind]),
    markedYear(
      c,
      at,
      m(stock.now),
      FIELD[kind],
    ),
  ];
  return `from ${before} to ${now}`;
}
const salesMoved = (growth: number) =>
  Math.abs(growth) < 0.5 ? "sales stayed about the same" : `sales ${moved(growth)} ${pa(growth, 0)}`;

/** Why a light is on, as far as the numbers tell. */
function why(c: Ctx, key: Check["key"]): string {
  const { d, L } = c;
  if (!hasReason(d, key)) return "";
  if (key === "fcf_conversion") {
    const [now, before] = [last(d.fcf), prev(d, d.fcf)];
    const [cash, spent] = [d.latest.operating_cash_flow, d.latest.capex];
    if (!isNum(cash) || !isNum(spent)) return "";
    const past = d.prior?.capex;
    return `In ${L} ${m(cash)} of cash came in from the business and ${
      m(spent)
    } went into equipment and buildings${
      isNum(past) && past > 0 ? `, against ${m(past)} a year earlier` : ""
    }.${isNum(now) && isNum(before) ? ` That left ${m(now)}, after ${m(before)}.` : ""}`;
  }
  if (key === "op_margin") {
    const { gross, op } = d.marginChange1y;
    if (!isNum(gross) || !isNum(op) || op >= 0) return "";
    return gross <= op / 2
      ? "Most of the fall of the last year comes from what the products themselves cost to make."
      : "Most of the fall of the last year comes from the costs of running the company, not of making its products.";
  }
  if (key === "share_count") {
    const [paid, bought] = [d.latest.stock_comp, d.latest.buybacks];
    if (!isNum(paid)) return "";
    return `In ${L} the company paid its people ${m(paid)} in shares${
      isNum(bought) ? ` and spent ${m(bought)} on taking shares back` : ""
    }.`;
  }
  return "";
}

const LIGHT_LEAD: Record<Check["key"], (c: Ctx) => string> = {
  revenue_growth: ({ short }) => `${short} grows more slowly than its story needs.`,
  op_margin: ({ short, d }) =>
    d.checks.some((check) => check.charge)
      ? `Look here: one large charge took much of the margin of ${short}.`
      : (last(d.opMargin) ?? 0) <= 0
      ? `${short} makes a loss on its sales.`
      : `${short} keeps less of every sale than it used to.`,
  fcf_conversion: (c) => {
    const gap = checkOf(c, "fcf_conversion").cashGap?.kind;
    return gap === "jump"
      ? `Look here: ${c.short} has much less cash behind its profit than usual.`
      : gap === "building"
      ? `${c.short} spends much of its cash on equipment and buildings.`
      : `Much less cash is left over at ${c.short} than its profit says.`;
  },
  share_count: ({ short }) => `Every share of ${short} is a smaller part of the company than a year ago.`,
};

function lightText(c: Ctx, key: Check["key"]): string {
  const check = checkOf(c, key);
  const [now, line] = [checkNow(check), checkLine(check)];
  switch (key) {
    case "revenue_growth":
      return `Sales changed by ${now} in ${c.L}. Our line is ${line}, set on the years before: below it, the past growth no longer carries the story.`;
    case "op_margin":
      if (check.charge) {
        return `The operating margin was ${now} in ${c.L}, and our line is ${line}. The report names a one-time charge in it: ${
          named(check.charge)
        }.`;
      }
      return `The operating margin was ${now} in ${c.L}, and our line is ${line}${
        check.threshold > 0
          ? ", three points under a usual year before."
          : ": a business has to keep something of its sales."
      }`;
    case "fcf_conversion":
      return `Over three years, ${now} of the profit arrived as free cash. Our line is ${line}. ${
        gapReason(check.current ?? 0, check.cashGap ?? null)
      }`;
    case "share_count":
      return `The number of shares changed by ${now} in ${c.L}. Our line is a rise of ${line}.`;
  }
}

function argue(c: Ctx, one: Argument): Para {
  const { short: S, L } = c;
  switch (one.kind) {
    case "loss":
      return {
        lead: `${S} loses money.`,
        body: `In ${L} the net loss was ${markedYear(c, c.d.years.length - 1, m(one.loss), "net_income")}. ` +
          "A company that loses money lives on its savings, on new debt or on new shares until that changes.",
      };
    case "light":
      return {
        lead: LIGHT_LEAD[one.light](c),
        body: `${lightText(c, one.light)} ${why(c, one.light)}`.trim(),
      };
    case "goods":
      return {
        lead: `The unsold goods of ${S} grew faster than its sales.`,
        body: `They went ${fromTo(c, "goods", one.stock)} in ${L}, ${p(one.stock.growth, 0)} more, while ${
          salesMoved(one.salesGrowth)
        }. If orders slow down, the company is left with goods it has already paid for.`,
      };
    case "bills":
      return {
        lead: `Customers of ${S} owe it more, and that grew faster than its sales.`,
        body: `Unpaid bills went ${fromTo(c, "bills", one.stock)} in ${L}, ${
          p(one.stock.growth, 0)
        } more, while ${
          salesMoved(one.salesGrowth)
        }. A sale counts before the money arrives, so some of the growth is not in the bank yet.`,
      };
    case "customer":
      return {
        lead: `${S} depends on one customer for ${p(one.percent, 0)} of its sales.`,
        body:
          `When that customer orders less, there is no quick way to replace it. The sum below shows how much is at stake.`,
      };
  }
}

/** The ones that come second, in half a sentence each. */
function also(others: Argument[]): string {
  const rest = others.flatMap((one) => one.kind === "light" ? [] : [brief(one)]);
  return rest.length > 0 ? ` Also: ${rest.join("; ")}.` : "";
}
/** Every other warning light that is on, with its reason: the free page asks about one of them. */
function otherLights(c: Ctx, strongest: Argument, others: Argument[]): Para[] {
  const lights = others.flatMap((one) => one.kind === "light" ? [one.light] : []);
  if (lights.length === 0) return [];
  const more = strongest.kind === "light" ? "more " : "";
  return [{
    lead: lights.length === 1
      ? `One ${more}warning light is on.`
      : `${lights.length} ${more}warning lights are on.`,
    body: lights.map((key) => `${lightText(c, key)} ${why(c, key)}`.trim()).join(" "),
  }];
}
function brief(one: Exclude<Argument, { kind: "light" }>): string {
  switch (one.kind) {
    case "loss":
      return "the company loses money";
    case "goods":
      return `unsold goods grew ${p(one.stock.growth, 0)}`;
    case "bills":
      return `unpaid bills grew ${p(one.stock.growth, 0)}`;
    case "customer":
      return `one customer is ${p(one.percent, 0)} of sales`;
  }
}

function weaken(c: Ctx, one: Weakens): string {
  switch (one.kind) {
    case "fast_growth":
      return `Sales grew ${
        p(one.salesGrowth, 0)
      }, and a company that grows this fast has to get goods ready, and send bills, before the money comes in.`;
    case "goods_in_line":
      return `Unsold goods did not run ahead of sales (${
        p(one.stock.growth, 0)
      }), so there is no sign that goods are left over.`;
    case "bills_in_line":
      return `Unpaid bills did not run ahead of sales (${
        p(one.stock.growth, 0)
      }), so there is no sign that customers pay later.`;
    case "share_fell":
      return `A year earlier the largest customer was ${
        p(one.before, 0)
      } of sales, so this has become smaller.`;
    case "sales_grew":
      return `Sales still grew ${p(one.salesGrowth, 0)} in ${c.L}.`;
    case "margin_held":
      return `The operating margin did not suffer: ${p(one.margin)}, after ${p(one.before)} a year earlier.`;
    case "cash_arrives":
      return `Cash stands behind the profit: over three years free cash flow was ${
        p(one.conversion, 0)
      } of it.`;
    case "net_cash":
      return `The company has ${m(one.amount)} more in cash than in debt, so it can take a bad year.`;
    case "fewer_shares":
      return `There are ${
        pa(one.change)
      } fewer shares than a year ago, so each one is a larger part of the company.`;
  }
}

function settle(c: Ctx, one: Argument): string {
  const lines = (names: string) => `In the next report, look at ${names}.`;
  switch (one.kind) {
    case "loss":
      return `${
        lines("net profit or loss")
      } A smaller loss with growing sales weakens this argument, a larger one makes it stronger.`;
    case "goods":
    case "bills":
      return `${lines(`two lines: ${STATEMENT[one.kind]} and sales`)} If ${
        one.kind === "goods" ? "unsold goods" : "unpaid bills"
      } grow more slowly than sales again, this argument gets weaker.`;
    case "customer":
      return `${lines("the note on large customers")} If the share falls below ${
        p(one.percent, 0)
      } while sales grow, this argument gets weaker.`;
    case "light":
      return `Look at the same test after the next report: ${
        checkLabel(checkOf(c, one.light))
      }. Once that is true again, this argument falls away.`;
  }
}

/** Only what the program did, from the stored check (D22). Nothing when no report could be opened. */
function workDone(c: Ctx): string {
  const { check } = c.f;
  if (!check?.done || check.reports.length === 0) return "";
  const rows: Array<[string, string]> = [
    ["Reports of the company opened", String(check.reports.length)],
    ["Numbers that match the printed reports", `${check.counts.checked} of ${check.counts.shown}`],
    ["Years of history read", String(c.d.years.length)],
  ];
  return `<div class="callout"><b>Research completed</b>${
    ratioRows(rows.map(([l, v]) => [l, esc(v)]))
  }</div>`;
}

/** Says why a fast rise in the chart is no argument, so that the two do not seem to disagree. */
function tooSmall(stocks: Array<[string, Stock | null]>, salesGrowth: number): string {
  return stocks.flatMap(([name, stock]) =>
    stock && stock.ofSales < MATTERS && isAhead(stock, salesGrowth)
      ? [
        `<p>${name} grew faster than sales, but they are only ${
          p(stock.ofSales)
        } of a year's sales, so we do not count it as an argument.</p>`,
      ]
      : []
  ).join("");
}

function stockCard(c: Ctx, goods: Stock | null, bills: Stock | null, salesGrowth: number): Card {
  const { d } = c;
  const at = d.years.length - 1;
  const cell = (i: number, v: number | null | undefined, field: string) =>
    markedYear(c, i, m(v ?? null), field);
  const row = (
    name: string,
    before: string,
    now: string,
    growth: number,
  ) => [name, before, now, p(growth, 0)];
  const rows = [
    row(
      "Sales",
      cell(at - 1, prev(d, d.revenue), "revenue"),
      cell(at, last(d.revenue), "revenue"),
      salesGrowth,
    ),
    ...([["Unsold goods", goods, "inventory"], ["Unpaid bills", bills, "receivables"]] as const).flatMap(
      ([name, stock, field]) =>
        stock ? [row(name, cell(at - 1, stock.before, field), cell(at, stock.now, field), stock.growth)] : [],
    ),
  ];
  return {
    id: "d-stock",
    title: "Do unsold goods or unpaid bills grow faster than sales?",
    sub: `${c.currency}, at the end of each year`,
    html: ratioRows(rows.map(([name, , , growth]) => [`${name}, change in the year`, growth])) +
      tooSmall([["Unsold goods", goods], ["Unpaid bills", bills]], salesGrowth),
    src: "Yearly reports, SEC company facts",
    table: tbl("Growth beside sales", ["", String(d.years[at - 1]), String(d.years[at]), "Change"], rows),
  };
}

const LEFT_OUT: Record<string, string> = {
  revenue: "sales",
  net_income: "net profit",
  operating_income: "operating profit",
  gross_profit: "gross profit",
  operating_cash_flow: "cash from the business",
  capex: "spending on equipment and buildings",
  free_cash_flow: "free cash flow",
  shares_diluted: "the number of shares",
  stock_comp: "shares paid to the people of the company",
};
/** The free page counts and asks before the number check: when the check took a number out, that is the answer. */
function takenOut(c: Ctx, goods: Stock | null, bills: Stock | null): Para[] {
  const names = {
    ...LEFT_OUT,
    ...(goods ? {} : { inventory: "unsold goods" }),
    ...(bills ? {} : { receivables: "unpaid bills" }),
  };
  const isOut = (field: string) => c.f.annual.some((row) => isLeftOut(row, field));
  const out = Object.entries(names).flatMap(([field, name]) => isOut(field) ? [name] : []);
  if (out.length === 0) return [];
  return [{
    lead: `Some numbers are missing here: ${out.join(", ")}.`,
    body:
      "In at least one year ours differed from the printed report, so we left it out. A warning light that rests on it can be missing too.",
  }];
}

function customerCard(c: Ctx, percent: number, before: number | null): Card | null {
  const sales = last(c.d.revenue);
  if (!isNum(sales) || sales <= 0) return null;
  const lost = percent / 5;
  return {
    id: "d-customer",
    title: "What if the largest customer orders a fifth less?",
    sub: `A sum on the sales of ${c.L}, not a forecast`,
    html: `<p>${
      esc(
        `The largest customer is ${p(percent, 0)} of sales${
          before === null ? "" : `, and the largest one a year earlier was ${p(before, 0)}`
        }. A fifth of ${p(percent, 0)} is ${p(lost)}, so about ${m(sales * lost / 100)} of ${
          m(sales)
        } in sales would be gone.`,
      )
    }</p>`,
    src: `Yearly report to ${dateText(c.d.latest.period_end)}`,
  };
}

/** Null for a Deep Dive made before this chapter, or without yearly numbers. */
export function disagree(c: Ctx): Chapter | null {
  const { f, d, short: S, L } = c;
  if (!f.customers || d.years.length === 0) return null;
  const found = caseAgainst(d, f.customers);
  const { strongest, others, weakens, goods, bills, salesGrowth, customer } = found;
  const story: Para[] = [];
  if (strongest) {
    story.push(argue(c, strongest));
    story[0].body += also(others);
    story.push(...otherLights(c, strongest, others));
    story.push({
      lead: "Why this argument could be wrong.",
      body: weakens.length > 0
        ? weakens.map((one) => weaken(c, one)).join(" ")
        : "We looked for numbers that speak against it and found none in these reports. That does not prove the argument.",
    });
    story.push({ lead: "What would settle it.", body: settle(c, strongest) });
  }
  story.push(...takenOut(c, goods, bills));
  const close = tightest(d);
  const cards = [
    ...((goods || bills) && salesGrowth !== null ? [stockCard(c, goods, bills, salesGrowth)] : []),
    ...(customer ? [customerCard(c, customer.percent, customer.before)] : []),
  ].filter((card) => card !== null);
  const known = grew(prev(d, d.revenue), last(d.revenue));
  return {
    id: "disagree",
    chip: "Let us disagree",
    src: `Yearly report to ${dateText(d.latest.period_end)}`,
    h2: "Let us disagree",
    verdict: strongest
      ? {
        lead: `You may like ${S}. This chapter argues against it, as well as the numbers allow.`,
        body: `It uses the full year ${L}${known === null ? "" : `, when ${salesMoved(known)}`}.`,
      }
      : {
        lead: `We looked for a strong argument against ${S} in its numbers and found none.`,
        body: `That does not make it safe: numbers show the past, and we did not look at everything.${
          close ? ` Closest to its limit among the four tests: ${checkClause(close)}.` : ""
        }`,
      },
    ...(workDone(c) ? { intro: workDone(c) } : {}),
    story,
    cards,
    upshot: null,
  };
}

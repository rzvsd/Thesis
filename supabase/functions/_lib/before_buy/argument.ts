// The strongest argument against a company, by fixed rules and from its own numbers (DECISIONS D24). The free questions on
// the company page and the first chapter of the Deep Dive both come from here, so they cannot promise and say two things.
// No AI, no words for the reader: the chapter writes those.
import type { AnnualFacts, PackCustomers } from "../reports/deep_dive_v2/fact_pack.ts";
import type { Check, Derived } from "../reports/deep_dive_v2/derive.ts";
import { checkStatus } from "../reports/deep_dive_v2/story.ts";

type Num = number | null;

/** An amount at the end of the newest year and a year earlier, beside sales. */
export interface Stock {
  now: number;
  before: number;
  /** Percent. */
  growth: number;
  /** Percent of the year's sales. */
  ofSales: number;
}

export type Argument =
  | { kind: "loss"; strength: number; loss: number }
  | { kind: "light"; strength: number; light: Check["key"] }
  | { kind: "goods" | "bills"; strength: number; stock: Stock; salesGrowth: number }
  | { kind: "customer"; strength: number; percent: number };

/** What speaks against an argument, from the same numbers. */
export type Weakens =
  | { kind: "fast_growth"; salesGrowth: number }
  | { kind: "goods_in_line" | "bills_in_line"; stock: Stock; salesGrowth: number }
  | { kind: "share_fell"; percent: number; before: number }
  | { kind: "sales_grew"; salesGrowth: number }
  | { kind: "margin_held"; margin: number; before: number }
  | { kind: "cash_arrives"; conversion: number }
  | { kind: "net_cash"; amount: number }
  | { kind: "fewer_shares"; change: number };

export interface Case {
  /** Null: the numbers give no strong argument. */
  strongest: Argument | null;
  /** The other ones that hold, strongest first. */
  others: Argument[];
  /** Against the strongest one, at most three. */
  weakens: Weakens[];
  goods: Stock | null;
  bills: Stock | null;
  salesGrowth: Num;
  customer: { percent: number; before: Num; periodEnd: string } | null;
}

export type QuestionKey = "strongest_argument" | "why_light" | "goods_and_bills" | "largest_customer";
export interface Question {
  key: QuestionKey;
  light: Check["key"] | null;
}

/** Growing faster than sales by more than this many points is worth an argument. */
const FASTER = 10;
export const isAhead = (stock: Stock, salesGrowth: number) =>
  stock.growth > 0 && stock.growth - salesGrowth > FASTER;
/** Below this part of sales, goods or bills are too small to matter. */
export const MATTERS = 5;
/** Reports speak of customers from a tenth of sales on; an argument needs more than that. */
export const LARGE_CUSTOMER = 20;
const MOST_WEAKENS = 3;
/** Percent more shares in a year. */
const PAY_IN_SHARES = 5;

const last = (values: Num[]): Num => values.at(-1) ?? null;

function stockOf(d: Derived, field: "inventory" | "receivables"): Stock | null {
  const sales = last(d.revenue);
  const [now, before] = [d.latest?.[field], d.prior?.[field]];
  if (
    typeof now !== "number" || typeof before !== "number" || now < 0 || before <= 0 || !sales || sales < 0
  ) {
    return null;
  }
  // Another name can count more kinds of bills: then the two years cannot be compared.
  const name = (row: AnnualFacts | null) => row?.concepts?.[field];
  if (name(d.latest) !== name(d.prior)) return null;
  return { now, before, growth: (now / before - 1) * 100, ofSales: (now / sales) * 100 };
}

export function caseAgainst(d: Derived, customers: PackCustomers | null): Case {
  const none: Case = {
    strongest: null,
    others: [],
    weakens: [],
    goods: null,
    bills: null,
    salesGrowth: null,
    customer: null,
  };
  if (d.years.length === 0) return none;
  const goods = stockOf(d, "inventory");
  const bills = stockOf(d, "receivables");
  const salesGrowth = d.growth.revenueYoY;
  // Only of the same year: a share of older sales says nothing about these.
  const isSameYear = customers?.period_end === d.latest.period_end;
  const share = isSameYear && customers?.status === "found" ? customers.shares?.[0] ?? null : null;
  const customer = share !== null && share >= 10
    ? { percent: share, before: customers?.before ?? null, periodEnd: d.latest.period_end }
    : null;

  const found: Argument[] = [];
  const profit = last(d.netIncome);
  if (profit !== null && profit < 0) found.push({ kind: "loss", strength: 4, loss: -profit });
  for (const check of d.checks) {
    if (checkStatus(check) === "bad") found.push({ kind: "light", strength: 2, light: check.key });
  }
  for (const [kind, stock] of [["goods", goods], ["bills", bills]] as const) {
    if (!stock || salesGrowth === null || stock.ofSales < MATTERS) continue;
    if (isAhead(stock, salesGrowth)) {
      const strength = Math.min(3, (stock.growth - salesGrowth) / 20);
      found.push({ kind, strength, stock, salesGrowth });
    }
  }
  if (customer && customer.percent >= LARGE_CUSTOMER) {
    found.push({ kind: "customer", strength: customer.percent / 15, percent: customer.percent });
  }
  found.sort((a, b) => b.strength - a.strength);
  const [strongest = null, ...others] = found;
  const base = { ...none, goods, bills, salesGrowth, customer };
  return { ...base, strongest, others, weakens: strongest ? against(strongest, d, base) : [] };
}

function against(one: Argument, d: Derived, { goods, bills, salesGrowth, customer }: Case): Weakens[] {
  const isLight = (key: Check["key"]) => one.kind === "light" && one.light === key;
  const isInLine = (stock: Stock | null): stock is Stock =>
    stock !== null && salesGrowth !== null && stock.growth - salesGrowth <= FASTER;
  const out: Weakens[] = [];
  if (one.kind === "goods" || one.kind === "bills") {
    if (salesGrowth !== null && salesGrowth >= 20) out.push({ kind: "fast_growth", salesGrowth });
    if (one.kind === "goods" && isInLine(bills)) {
      out.push({ kind: "bills_in_line", stock: bills, salesGrowth: salesGrowth! });
    }
    if (one.kind === "bills" && isInLine(goods)) {
      out.push({ kind: "goods_in_line", stock: goods, salesGrowth: salesGrowth! });
    }
  }
  if (one.kind === "customer" && customer?.before && customer.before > customer.percent) {
    out.push({ kind: "share_fell", percent: customer.percent, before: customer.before });
  }
  const conversion = d.checks.find((check) => check.key === "fcf_conversion")?.current ?? null;
  if (!isLight("fcf_conversion") && conversion !== null && conversion >= 80) {
    out.push({ kind: "cash_arrives", conversion });
  }
  const margin = last(d.opMargin);
  const change = d.marginChange1y.op;
  if (!isLight("op_margin") && margin !== null && margin > 0 && change !== null && change >= 0) {
    out.push({ kind: "margin_held", margin, before: margin - change });
  }
  const isSaid = out.some((fact) => fact.kind === "fast_growth");
  if (!isLight("revenue_growth") && !isSaid && salesGrowth !== null && salesGrowth >= 5) {
    out.push({ kind: "sales_grew", salesGrowth });
  }
  const cash = last(d.netCash);
  if (cash !== null && cash > 0) out.push({ kind: "net_cash", amount: cash });
  if (!isLight("share_count") && d.sharesChange1y !== null && d.sharesChange1y <= -0.5) {
    out.push({ kind: "fewer_shares", change: d.sharesChange1y });
  }
  return out.slice(0, MOST_WEAKENS);
}

/** Do the numbers tell why this light is on? Why sales slowed, they do not. */
export function hasReason(d: Derived, key: Check["key"]): boolean {
  const known = (...values: Array<number | null | undefined>) => values.every((v) => typeof v === "number");
  if (d.years.length === 0) return false;
  switch (key) {
    case "fcf_conversion":
      return known(d.latest.operating_cash_flow, d.latest.capex);
    case "op_margin":
      return known(d.marginChange1y.gross, d.marginChange1y.op) && d.marginChange1y.op! < 0;
    case "share_count":
      // Pay in shares does not explain a bigger rise: those shares were sold, or given for another company.
      return known(d.latest.stock_comp, d.sharesChange1y) && d.sharesChange1y! <= PAY_IN_SHARES;
    case "revenue_growth":
      return false;
  }
}

/** Only questions these numbers answer, best first. */
export function questionsOf(d: Derived, found: Case): Question[] {
  const { strongest, goods, bills, customer, salesGrowth } = found;
  const out: Question[] = [];
  if (strongest) out.push({ key: "strongest_argument", light: null });
  // The light that is the strongest argument is already asked about.
  const light = d.checks.find((check) =>
    checkStatus(check) === "bad" && hasReason(d, check.key) &&
    !(strongest?.kind === "light" && strongest.light === check.key)
  );
  if (light) out.push({ key: "why_light", light: light.key });
  if ((goods || bills) && salesGrowth !== null) out.push({ key: "goods_and_bills", light: null });
  if (customer) out.push({ key: "largest_customer", light: null });
  return out;
}

export type LightStatus = "ok" | "watch" | "on" | "unknown";
export interface Light {
  key: Check["key"];
  status: LightStatus;
  value: Num;
  limit: number;
}

const STATUS = { ok: "ok", watch: "watch", bad: "on", none: "unknown" } as const;
export const lightsOf = (d: Derived): Light[] =>
  d.checks.map((check) => ({
    key: check.key,
    status: STATUS[checkStatus(check)],
    value: check.current === null ? null : Math.round(check.current * 10) / 10 + 0,
    limit: check.threshold,
  }));

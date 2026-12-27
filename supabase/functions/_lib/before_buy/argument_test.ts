import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { derive } from "../reports/deep_dive_v2/derive.ts";
import type { AnnualFacts, PackCustomers } from "../reports/deep_dive_v2/fact_pack.ts";
import { caseAgainst, questionsOf } from "./argument.ts";
import { withCustomer } from "./free.ts";
import { yearsLike } from "./testdata.ts";

const found = (percent: number, before?: number): PackCustomers => ({
  status: "found",
  period_end: "2026-12-31",
  shares: [percent],
  ...(before ? { before } : {}),
});
const look = (rows: AnnualFacts[], customers: PackCustomers | null = null) => {
  const d = derive(rows);
  const one = caseAgainst(d, customers);
  return { d, one, keys: questionsOf(d, one) };
};

Deno.test("argument: goods that grow much faster than sales, with what speaks against it", () => {
  const { one, keys } = look(yearsLike({ inventory: [100, 210], receivables: [150, 240] }), found(22, 12));
  assertEquals([one.strongest?.kind, one.others.map((x) => x.kind)], ["goods", ["customer"]]);
  assertEquals(one.goods, { now: 210, before: 100, growth: 110.00000000000001, ofSales: 13.125 });
  assertEquals(one.weakens.map((x) => x.kind), ["fast_growth", "bills_in_line", "cash_arrives"]);
  assertEquals(keys, ["strongest_argument", "goods_and_bills", "largest_customer"]);
});

Deno.test("argument: a small amount, a changed name and a missing year say nothing", () => {
  assertEquals(look(yearsLike({ inventory: [10, 40] })).one.strongest, null);
  const renamed = yearsLike({ receivables: [100, 400] });
  renamed.at(-2)!.concepts = { receivables: "us-gaap:ReceivablesNetCurrent" };
  renamed.at(-1)!.concepts = { receivables: "us-gaap:AccountsReceivableNetCurrent" };
  assertEquals(look(renamed).one.bills, null);
  const { one, keys } = look(yearsLike({ inventory: [undefined, 400] }));
  assertEquals([one.goods, one.strongest, keys], [null, null, []]);
});

Deno.test("argument: a light that is on, and a loss before everything else", () => {
  const cash = yearsLike({}).map((row) => ({ ...row, free_cash_flow: row.net_income! * 0.5 }));
  const light = look(cash);
  assertEquals(light.one.strongest, { kind: "light", strength: 2, light: "fcf_conversion" });
  // That a light is on is said, never which one.
  assertEquals(light.keys, ["strongest_argument", "which_light"]);
  assert(!light.one.weakens.some((x) => x.kind === "cash_arrives"));
  const loss = yearsLike({ inventory: [100, 210] });
  loss.at(-1)!.net_income = -50;
  assertEquals([look(loss).one.strongest?.kind, look(loss).one.others[0]?.kind], ["loss", "goods"]);
  // A loss is not called real money, and a little cash does not carry a big one.
  assertEquals(look(loss).one.weakens.map((x) => x.kind).includes("cash_arrives"), false);
  for (const [cash, isSaid] of [[60, false], [150, true]] as const) {
    Object.assign(loss.at(-1)!, { cash, debt_total: 0, st_investments: 0 });
    assertEquals(look(loss).one.weakens.some((x) => x.kind === "net_cash"), isSaid);
  }
  loss.at(-1)!.free_cash_flow = -900;
  assertEquals(look(loss).one.weakens.some((x) => x.kind === "net_cash"), false);
});

Deno.test("argument: a customer counts only for the same year, and from a fifth of sales on as an argument", () => {
  const rows = yearsLike({});
  assertEquals(look(rows, found(15)).one.strongest, null);
  assertEquals(look(rows, found(15)).keys, ["largest_customer"]);
  assertEquals(look(rows, found(49, 60)).one.weakens[0], { kind: "share_fell", percent: 49, before: 60 });
  assertEquals(look(rows, { ...found(49), period_end: "2025-12-31" }).one.customer, null);
  assertEquals(look(rows, { status: "none" }).keys, []);
});

Deno.test("argument: no years, no argument and no question", () => {
  assertEquals([look([]).one.strongest, look([]).keys], [null, []]);
});

Deno.test("free part: the customer adds a fact and its question, for the same year only", () => {
  const free = {
    currency: "USD",
    fiscal_year: 2026,
    period_end: "2026-12-31",
    tests: { on: 0, unknown: 0 },
    questions: [],
  };
  const got = withCustomer(free, found(22, 12));
  assertEquals(got.fact, {
    kind: "largest_customer",
    percent: 22,
    percent_before: 12,
    period_end: "2026-12-31",
  });
  assertEquals(got.questions, ["strongest_argument", "largest_customer"]);
  assertEquals(withCustomer(free, found(12)).questions, ["largest_customer"]);
  assertEquals(withCustomer({ ...free, period_end: "2027-12-31" }, found(22)), { fact: null, questions: [] });
  assertEquals(withCustomer(free, null).fact, null);
});

import { assertEquals } from "jsr:@std/assert@1.0.13";
import type { FreePart } from "../../../_lib/before_buy/free.ts";
import type { CompanyResult } from "../../../_lib/sec/company.ts";
import { ctx, jsonRequest } from "../../../_lib/store/testing.ts";
import { noLimit } from "../user/http.ts";
import { type BeforeBuyDeps, beforeBuyRoutes } from "./before_buy.ts";

const free: FreePart = {
  currency: "USD",
  fiscal_year: 2026,
  period_end: "2026-01-25",
  lights: [{ key: "fcf_conversion", status: "on", value: 66, limit: 80 }],
  questions: [{ key: "strongest_argument", light: null }],
};

const found = (beforeBuy: FreePart | null | undefined, stale = false) =>
  ({
    kind: "found",
    name: "Sample",
    exchange: "NYSE",
    stale,
    row: { beforeBuy },
  }) as unknown as CompanyResult;

async function ask(ticker: string) {
  const answers: Record<string, CompanyResult> = {
    SMPL: found(free),
    FUND: found(null),
    LATE: found(undefined, true),
  };
  const deps: BeforeBuyDeps = {
    limit: noLimit,
    companyBeforeBuy: (one) => Promise.resolve(answers[one] ?? { kind: "unknown" }),
    customersOf: (_ticker, year, end) =>
      Promise.resolve({ status: "found", period_end: end, shares: [year === 2026 ? 22 : 99], before: 12 }),
  };
  const path = `/v1/companies/${ticker}/before-you-buy`;
  const res = await beforeBuyRoutes(() => deps)[0].handler(
    ctx(jsonRequest("GET", path), { userId: "u1", params: { ticker } }),
  );
  return { status: res.status, body: await res.json() };
}

Deno.test("before you buy: lights, the fact and only the questions that have an answer", async () => {
  assertEquals(await ask("SMPL"), {
    status: 200,
    body: {
      data: {
        ticker: "SMPL",
        company: "Sample",
        ...free,
        fact: { kind: "largest_customer", percent: 22, percent_before: 12, period_end: "2026-01-25" },
        questions: [{ key: "strongest_argument", light: null }, { key: "largest_customer", light: null }],
        sec_unavailable: false,
      },
    },
  });
});

Deno.test("before you buy: no company, no numbers, no connection to the SEC and a bad symbol", async () => {
  const code = async (ticker: string) => {
    const { status, body } = await ask(ticker);
    return [status, body.error];
  };
  assertEquals(await code("NOPE"), [404, "ticker_not_found"]);
  assertEquals(await code("FUND"), [404, "no_numbers"]);
  assertEquals(await code("LATE"), [503, "sec_unavailable"]);
  assertEquals((await ask("not a symbol")).status, 422);
});

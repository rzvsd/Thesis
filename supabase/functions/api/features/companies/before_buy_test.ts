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
  tests: { on: 1, unknown: 0 },
  questions: ["strongest_argument", "which_light"],
};

const found = (beforeBuy: FreePart | null | undefined, stale = false) =>
  ({
    kind: "found",
    name: "SAMPLE CORP",
    exchange: "NYSE",
    stale,
    row: { beforeBuy },
  }) as unknown as CompanyResult;

async function ask(ticker: string, isOnSale = false) {
  const answers: Record<string, CompanyResult> = {
    SMPL: found(free),
    BANK: found({ ...free, kind: "bank" }),
    FUND: found(null),
    LATE: found(undefined, true),
    // The list of reports came, the numbers did not, and the copy is from before this was kept.
    HALF: { ...found(undefined), row: { keyNumbers: {}, numbersFetchedAt: "2026-12-26" } } as CompanyResult,
    NEW: { ...found(undefined), row: { keyNumbers: null, numbersFetchedAt: null } } as CompanyResult,
    // A fund as the store gives it back, and a symbol without a number at the SEC.
    KEPT: { ...found(undefined), row: { keyNumbers: null, numbersFetchedAt: "2026-12-26" } } as CompanyResult,
    NOCIK: { ...found(undefined), row: undefined } as CompanyResult,
    GONE: { ...found(undefined), unlistedSince: "2026-12-01" } as CompanyResult,
  };
  const deps: BeforeBuyDeps = {
    limit: noLimit,
    companyBeforeBuy: (one) => Promise.resolve(answers[one] ?? { kind: "unknown" }),
    isPriced: (one) => one !== "SMPL" || isOnSale,
    customersOf: (_ticker, year, end) =>
      Promise.resolve({ status: "found", period_end: end, shares: [year === 2026 ? 22 : 99], before: 12 }),
  };
  const path = `/v1/companies/${ticker}/before-you-buy`;
  const res = await beforeBuyRoutes(() => deps)[0].handler(
    ctx(jsonRequest("GET", path), { userId: "u1", params: { ticker } }),
  );
  return { status: res.status, body: await res.json() };
}

Deno.test("before you buy: how many lights, the fact and only the questions that have an answer", async () => {
  assertEquals(await ask("SMPL"), {
    status: 200,
    body: {
      data: {
        ticker: "SMPL",
        company: "Sample",
        ...free,
        kind: null,
        fact: { kind: "largest_customer", percent: 22, percent_before: 12, period_end: "2026-01-25" },
        questions: ["strongest_argument", "which_light", "largest_customer"],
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
  assertEquals(await code("HALF"), [503, "sec_unavailable"]);
  assertEquals(await code("NEW"), [503, "sec_unavailable"]);
  assertEquals(await code("KEPT"), [404, "no_numbers"]);
  assertEquals(await code("NOCIK"), [404, "no_numbers"]);
  assertEquals(await code("GONE"), [404, "no_numbers"]);
  assertEquals((await ask("not a symbol")).status, 422);
});

Deno.test("before you buy: the page of a bank promises no answers while its Deep Dive is not sold (finding 07)", async () => {
  const bank = (await ask("BANK")).body.data;
  assertEquals([bank.kind, bank.questions], ["bank", []]);
  assertEquals((await ask("SMPL", true)).body.data.questions.length, 3);
});

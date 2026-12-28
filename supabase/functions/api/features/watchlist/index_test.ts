import { assertEquals } from "jsr:@std/assert@1.0.13";
import { call, FakeStore } from "../user/test_fakes.ts";
import { watchlistRoutes } from "./index.ts";

function setup() {
  const store = new FakeStore();
  store.addUser("u1");
  return { store, routes: watchlistRoutes(store.watchlistDeps()) };
}

// Ported from subscription.test.ts "M4 subscriptions enforce Free/Pro gating and tier updates" (watchlist parts).
Deno.test("FREE watchlist caps at 3 with upgrade_required watchlist_cap; PRO lifts it", async () => {
  const { store, routes } = setup();
  for (const ticker of ["AAPL", "MSFT", "TSLA"]) {
    const added = await call(routes, "POST", "/watchlist", { userId: "u1", body: { ticker } });
    assertEquals(added.status, 200);
  }
  const blocked = await call(routes, "POST", "/watchlist", { userId: "u1", body: { ticker: "META" } });
  assertEquals(blocked.status, 403);
  assertEquals(blocked.body, {
    error: "upgrade_required",
    feature: "watchlist_cap",
    error_message: "Watchlist limit reached for FREE tier (3).",
  });

  // Adding one that is already there is fine at the cap.
  const again = await call(routes, "POST", "/watchlist", { userId: "u1", body: { ticker: "aapl" } });
  assertEquals(again, { status: 200, body: { data: ["AAPL", "MSFT", "TSLA"] } });

  store.tiers.set("u1", "PRO");
  const afterUpgrade = await call(routes, "POST", "/watchlist", { userId: "u1", body: { ticker: "META" } });
  assertEquals(afterUpgrade, { status: 200, body: { data: ["AAPL", "META", "MSFT", "TSLA"] } });
});

Deno.test("GET and DELETE return the list", async () => {
  const { routes } = setup();
  assertEquals(await call(routes, "GET", "/watchlist", { userId: "u1" }), {
    status: 200,
    body: { data: [] },
  });
  await call(routes, "POST", "/watchlist", { userId: "u1", body: { ticker: " brk.b " } });
  await call(routes, "POST", "/watchlist", { userId: "u1", body: { ticker: "AAPL" } });
  assertEquals(await call(routes, "GET", "/watchlist", { userId: "u1" }), {
    status: 200,
    body: { data: ["AAPL", "BRK.B"] },
  });
  assertEquals(await call(routes, "DELETE", "/watchlist/brk.b", { userId: "u1" }), {
    status: 200,
    body: { data: ["AAPL"] },
  });
  // Deleting a ticker that is not there still returns the list.
  assertEquals(await call(routes, "DELETE", "/watchlist/MSFT", { userId: "u1" }), {
    status: 200,
    body: { data: ["AAPL"] },
  });
});

Deno.test("bad tickers are 422, unknown ones 404 ticker_not_found", async () => {
  const { routes } = setup();
  for (const body of [{}, { ticker: "" }, { ticker: "AAPL1" }, { ticker: "TOOLONGTICKER" }, { ticker: 5 }]) {
    const res = await call(routes, "POST", "/watchlist", { userId: "u1", body });
    assertEquals(res.status, 422);
    assertEquals(res.body, {
      error: "validation_failed",
      error_message: "ticker must be a valid US symbol.",
    });
  }
  const unknown = await call(routes, "POST", "/watchlist", { userId: "u1", body: { ticker: "ZZZZZZ" } });
  assertEquals(unknown.status, 404);
  assertEquals(unknown.body.error, "ticker_not_found");
  const badDelete = await call(routes, "DELETE", "/watchlist/A1", { userId: "u1" });
  assertEquals(badDelete.status, 422);
});

Deno.test("watchlist buckets collapse like the old server", async () => {
  const store = new FakeStore();
  store.addUser("u1");
  const keys: string[] = [];
  const routes = watchlistRoutes({
    ...store.watchlistDeps(),
    limit: (_req, key) => {
      keys.push(key);
      return Promise.resolve(null);
    },
  });
  await call(routes, "GET", "/watchlist", { userId: "u1" });
  await call(routes, "DELETE", "/watchlist/AAPL", { userId: "u1" });
  await call(routes, "DELETE", "/watchlist/MSFT", { userId: "u1" });
  assertEquals(keys, ["/watchlist", "/watchlist/:ticker", "/watchlist/:ticker"]);
});

// Phone test N-01: any active registry ticker can be followed, not only AAPL; BRK-B and BRK.B are one name.
Deno.test("non-AAPL tickers and class shares in either spelling can be followed", async () => {
  const { routes } = setup();
  const msft = await call(routes, "POST", "/watchlist", { userId: "u1", body: { ticker: "msft" } });
  assertEquals(msft, { status: 200, body: { data: ["MSFT"] } });
  const brk = await call(routes, "POST", "/watchlist", { userId: "u1", body: { ticker: "brk-b" } });
  assertEquals(brk, { status: 200, body: { data: ["BRK.B", "MSFT"] } });
  const again = await call(routes, "POST", "/watchlist", { userId: "u1", body: { ticker: "BRK.B" } });
  assertEquals(again.body, { data: ["BRK.B", "MSFT"] });
  assertEquals(await call(routes, "DELETE", "/watchlist/BRK-B", { userId: "u1" }), {
    status: 200,
    body: { data: ["MSFT"] },
  });
});

// Phone test N-03: the board's rows get the last close and the day's change for followed names that have one.
Deno.test("GET /watchlist/prices returns dated closes and the change for followed names only", async () => {
  const { store, routes } = setup();
  await call(routes, "POST", "/watchlist", { userId: "u1", body: { ticker: "AAPL" } });
  await call(routes, "POST", "/watchlist", { userId: "u1", body: { ticker: "MSFT" } });
  assertEquals(await call(routes, "GET", "/watchlist/prices", { userId: "u1" }), {
    status: 200,
    body: { data: [], companies: { AAPL: "Apple Inc.", MSFT: "Microsoft Corporation" } },
  });

  store.prices.set("AAPL", {
    ticker: "AAPL",
    close: 202,
    marketDate: "2026-12-01",
    previousClose: 200,
    previousDate: "2026-11-28",
    provider: "eod",
  });
  store.prices.set("MSFT", {
    ticker: "MSFT",
    close: 410.5,
    marketDate: "2026-12-01",
    previousClose: null,
    previousDate: null,
    provider: "eod",
  });
  store.prices.set("TSLA", {
    ticker: "TSLA",
    close: 300,
    marketDate: "2026-12-01",
    previousClose: 290,
    previousDate: "2026-11-28",
    provider: "eod",
  });
  const res = await call(routes, "GET", "/watchlist/prices", { userId: "u1" });
  assertEquals(res, {
    status: 200,
    body: {
      data: [
        {
          ticker: "AAPL",
          close: 202,
          market_date: "2026-12-01",
          previous_close: 200,
          previous_date: "2026-11-28",
          change: 2,
          change_pct: 1,
          provider: "eod",
        },
        {
          ticker: "MSFT",
          close: 410.5,
          market_date: "2026-12-01",
          previous_close: null,
          previous_date: null,
          change: null,
          change_pct: null,
          provider: "eod",
        },
      ],
      companies: { AAPL: "Apple Inc.", MSFT: "Microsoft Corporation" },
    },
  });
});

Deno.test("GET /watchlist/checks: the eight questions per company, and which are still to be read", async () => {
  const { store, routes } = setup();
  for (const ticker of ["AAPL", "MSFT", "TSLA"]) await store.follow("u1", ticker);
  const year = (fiscal_year: number, net_income: number) => ({
    fiscal_year,
    period_end: `${fiscal_year}-09-30`,
    filed: null,
    recounted_since: 0,
    revenue: net_income * 4,
    gross_margin: null,
    operating_margin: null,
    net_income,
    free_cash_flow: net_income,
    cash: null,
    debt: null,
    shares: null,
    eps: net_income / 10,
  });
  const read = { sic: null, isRead: true, isDue: false, keyNumbers: null };
  store.numbers.set("AAPL", {
    ...read,
    ticker: "AAPL",
    history: { currency: "USD", years: [year(2025, 100), year(2026, 120)] },
  });
  // Read, but the company has no yearly report yet.
  store.numbers.set("TSLA", { ...read, ticker: "TSLA", history: null });
  const res = await call(routes, "GET", "/watchlist/checks", { userId: "u1" });
  assertEquals(res.status, 200);
  assertEquals(res.body.pending, ["MSFT"]);
  const data = res.body.data as Record<string, { passed: number; known: number; checks: unknown[] } | null>;
  assertEquals(Object.keys(data), ["AAPL", "TSLA"]);
  assertEquals([data.AAPL?.passed, data.AAPL?.known, data.AAPL?.checks.length, data.TSLA], [4, 4, 8, null]);
});

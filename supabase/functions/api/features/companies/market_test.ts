// Share prices (prices.ts) and boss trades (insiders.ts).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import type { MonthPrice, MonthPrices } from "../../../_lib/sec/month_prices.ts";
import { ctx } from "../../../_lib/store/testing.ts";
import type { Route } from "../../router.ts";
import { noLimit } from "../user/http.ts";
import { insidersRoutes } from "./insiders.ts";
import { pricesRoutes } from "./prices.ts";

async function call(routes: Route[], method: string, path: string, ticker = "", body?: unknown) {
  const route = routes.find((r) => r.method === method && r.path === path)!;
  const c = ctx(new Request("http://test/", { method, body: body ? JSON.stringify(body) : undefined }), {
    userId: "u1",
  });
  c.params = { ticker };
  const res = await route.handler(c);
  return { status: res.status, json: await res.json() };
}

function prices(on = true) {
  const kept = new Map<string, MonthPrices>();
  const files: string[] = [];
  const routes = pricesRoutes(() => ({
    limit: noLimit,
    pricesOn: () => on,
    prices: {
      get: (ticker) => Promise.resolve(kept.get(ticker)),
      withDays: () => Promise.resolve(undefined),
      save: (_file, rows) => {
        for (const { ticker, days: _days, ...row } of rows) kept.set(ticker, row);
        return Promise.resolve(rows.length);
      },
      file: () => Promise.resolve(files.at(-1) ?? null),
      finish: (file) => Promise.resolve(void files.push(file)),
      companies: () => Promise.resolve([{ symbol: "ZED", cik: 42 }]),
    },
    company: () => Promise.resolve({ kind: "unknown" }),
    now: () => new Date("2026-12-26T12:00:00Z"),
  }));
  return { routes, kept, files };
}

const PRICES = "/v1/companies/:ticker/prices";
const JOB = "/internal/data/month-prices";
const points: MonthPrice[] = Array.from({ length: 12 }, (_, i) => {
  const month = i === 0 ? "2025-12" : `2026-${String(i).padStart(2, "0")}`;
  return [`${month}-26`, 10 + i];
});

Deno.test("prices: what the job stores is what the app reads", async () => {
  const { routes, files } = prices();
  assertEquals((await call(routes, "GET", PRICES, "ZED")).json, { data: { ticker: "ZED", prices: null } });
  assertEquals((await call(routes, "GET", JOB)).json, {
    enabled: true,
    file: null,
    companies: [{ symbol: "ZED", cik: 42 }],
  });
  const body = { file: "202611b", last: false, companies: [{ symbol: "ZED", points, splits: [] }] };
  assertEquals((await call(routes, "POST", `${JOB}/ingest`, "", body)).json, { status: "ok", stored: 1 });
  assertEquals(files, []);
  await call(routes, "POST", `${JOB}/ingest`, "", { ...body, last: true });
  assertEquals(files, ["202611b"]);

  const { data } = (await call(routes, "GET", PRICES, "zed")).json;
  assertEquals(data.prices.last, { on: "2026-11-26", price: 21 });
  assertEquals(data.prices.points.length, 12);
  assertEquals(data.prices.profit_now, null);
  assertEquals((await call(routes, "GET", PRICES, "not a ticker")).status, 422);
  assertEquals((await call(routes, "POST", `${JOB}/ingest`, "", { file: "x" })).status, 422);
});

Deno.test("prices: switched off, nothing is stored or shown", async () => {
  const { routes, kept } = prices(false);
  kept.set("ZED", { points, splits: [] });
  assertEquals((await call(routes, "GET", PRICES, "ZED")).json.data.prices, null);
  assertEquals((await call(routes, "GET", JOB)).json, { enabled: false });
  const body = { file: "202611b", last: true, companies: [{ symbol: "NEW", points, splits: [] }] };
  assertEquals((await call(routes, "POST", `${JOB}/ingest`, "", body)).json, { status: "off", stored: 0 });
  assertEquals(kept.has("NEW"), false);
});

Deno.test("prices: only the job may use the job's routes", () => {
  const auth = Object.fromEntries(prices().routes.map((r) => [`${r.method} ${r.path}`, r.auth]));
  assertEquals(auth, {
    [`GET ${PRICES}`]: "user",
    [`GET ${JOB}`]: "internal",
    [`POST ${JOB}/ingest`]: "internal",
  });
});

Deno.test("boss trades: on, off and unknown", async () => {
  const path = "/v1/companies/:ticker/insiders";
  const routes = (on: boolean) =>
    insidersRoutes(() => ({
      limit: noLimit,
      insidersOn: () => on,
      insiders: (ticker) =>
        Promise.resolve(
          ticker === "ZED"
            ? {
              from: "2025-12-26",
              bought_times: 0,
              sold_times: 0,
              groups: [],
              reading: true,
              partial: false,
              sec_unavailable: false,
            }
            : undefined,
        ),
    }));
  assertEquals((await call(routes(false), "GET", path, "ZED")).json, {
    data: { ticker: "ZED", enabled: false },
  });
  const { data } = (await call(routes(true), "GET", path, "ZED")).json;
  assertEquals([data.enabled, data.reading, data.source], [true, true, "SEC EDGAR"]);
  assertEquals((await call(routes(true), "GET", path, "NO")).status, 404);
  assertEquals((await call(routes(true), "GET", path, "???")).status, 422);
});

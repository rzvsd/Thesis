// The fund closes the nightly IEX job stores and the daily job reads, through the real router and token guard.
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import type { Sql } from "../../../_shared/db.ts";
import {
  type FundClose,
  type FundClosesStore,
  postgresFundClosesStore,
} from "../../../_lib/evaluators/fund_closes.ts";
import { setFundClosesDeps } from "./index.ts";
import { call, get, post, TOKEN } from "./test_support.ts";

const READ = "/internal/data/fund-closes";
const INGEST = "/internal/data/fund-closes/ingest";
const NOW = new Date("2026-12-23T12:00:00Z");

function memoryStore(): FundClosesStore & { rows: FundClose[] } {
  const rows: FundClose[] = [];
  return {
    rows,
    upsert(next) {
      for (const row of next) {
        const at = rows.findIndex((r) => r.symbol === row.symbol && r.marketDate === row.marketDate);
        if (at >= 0) rows[at] = row;
        else rows.push(row);
      }
      return Promise.resolve(next.length);
    },
    list: (from, to) => Promise.resolve(rows.filter((r) => r.marketDate >= from && r.marketDate <= to)),
  };
}

function setup() {
  Deno.env.set("INTERNAL_API_TOKEN", TOKEN);
  Deno.env.delete("IEX_FUNDS");
  const store = memoryStore();
  setFundClosesDeps({ store, now: () => NOW });
  return store;
}

const day = (market_date: string, close = 728.62) => ({
  market_date,
  closes: [{ symbol: "SPY", close, traded_at: `${market_date}T20:59:59.900Z` }],
});

Deno.test("fund closes: stored once per day and read back up to a date", async () => {
  const store = setup();
  assertEquals((await call("GET", READ, undefined, "wrong")).status, 401);
  assertEquals((await post(INGEST, day("2026-12-21", 700))).body.stored, 1);
  await post(INGEST, day("2026-12-22"));
  await post(INGEST, day("2026-12-22"));
  assertEquals(store.rows.length, 2);
  await post(INGEST, day("2026-12-01"));
  const body = (await get(`${READ}?as_of=2026-12-22`)).body;
  assertEquals(body, {
    enabled: true,
    closes: [
      { symbol: "SPY", market_date: "2026-12-21", close: 700, traded_at: "2026-12-21T20:59:59.900Z" },
      { symbol: "SPY", market_date: "2026-12-22", close: 728.62, traded_at: "2026-12-22T20:59:59.900Z" },
    ],
  });
  assertEquals((await get(`${READ}?as_of=yesterday`)).status, 422);
  setFundClosesDeps(undefined);
});

Deno.test("fund closes: one wrong row and nothing is stored", async () => {
  const store = setup();
  const spy = day("2026-12-22").closes[0];
  for (
    const body of [
      { market_date: "2026-12-24", closes: [spy] },
      { market_date: "2026-12-22", closes: [] },
      { market_date: "2026-12-22", closes: [spy, { ...spy, symbol: "spy" }] },
      { market_date: "2026-12-22", closes: [spy, { ...spy, close: 0 }] },
      { market_date: "2026-12-22", closes: [spy, { ...spy, traded_at: "late" }] },
      { market_date: "2026-12-22", closes: [spy, null] },
    ]
  ) assertEquals((await post(INGEST, body)).status, 422, JSON.stringify(body));
  assertEquals(store.rows, []);
  setFundClosesDeps(undefined);
});

Deno.test("fund closes: the switch stops storing and reading", async () => {
  const store = setup();
  await post(INGEST, day("2026-12-21"));
  Deno.env.set("IEX_FUNDS", " Off ");
  try {
    assertEquals((await get(READ)).body, { enabled: false, closes: [] });
    assertEquals((await post(INGEST, day("2026-12-22"))).body.status, "off");
    assertEquals(store.rows.length, 1);
  } finally {
    Deno.env.delete("IEX_FUNDS");
    setFundClosesDeps(undefined);
  }
});

Deno.test("fund closes: the rows go to Postgres as one text cast to jsonb", async () => {
  const queries: Array<{ text: string; params: unknown[] }> = [];
  const sql = {
    unsafe(text: string, params: unknown[]) {
      queries.push({ text, params });
      return Promise.resolve(
        text.startsWith("select")
          ? [{
            symbol: "SPY",
            market_date: "2026-12-22",
            close: 728.62,
            traded_at: new Date("2026-12-22T21:00:00Z"),
          }]
          : [{ symbol: "SPY" }],
      );
    },
  } as unknown as Sql;
  const store = postgresFundClosesStore(sql);
  const row = {
    symbol: "SPY",
    marketDate: "2026-12-22",
    close: 728.62,
    tradedAt: "2026-12-22T21:00:00.000Z",
  };
  assertEquals(await store.upsert([row]), 1);
  assertStringIncludes(queries[0].text, "jsonb_to_recordset($1::text::jsonb)");
  assertEquals(typeof queries[0].params[0], "string");
  assertEquals(await store.list("2026-12-12", "2026-12-22"), [row]);
});

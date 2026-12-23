// POST /internal/tickers/registry/ingest and /finalize through the real router and the internal-token guard.
import { assertEquals } from "jsr:@std/assert@1.0.13";
import {
  MemoryTickerRegistryStore,
  MIN_REGISTRY_ROWS,
  parseRegistryRow,
  SEC_REGISTRY_FEED,
} from "../../../_lib/evaluators/ticker_registry.ts";
import { setTickerRegistryDeps } from "./index.ts";
import { call, NOW, post, TOKEN } from "./test_support.ts";

const INGEST = "/internal/tickers/registry/ingest";
const FINALIZE = "/internal/tickers/registry/finalize";

function setupRegistry(now: Date = NOW) {
  Deno.env.set("INTERNAL_API_TOKEN", TOKEN);
  const store = new MemoryTickerRegistryStore();
  setTickerRegistryDeps({ store, now: () => now });
  return store;
}

// MIN_REGISTRY_ROWS filler rows with valid letter-only symbols (AAAA, AAAB, ...).
function filler(count: number): Array<Record<string, unknown>> {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return Array.from({ length: count }, (_, i) => ({
    symbol: `Q${abc[Math.floor(i / 676) % 26]}${abc[Math.floor(i / 26) % 26]}${abc[i % 26]}`,
    company_name: `Filler ${i}`,
    exchange: "NYSE",
  }));
}

const SAMPLE = [
  { symbol: "AAPL", company_name: "Apple Inc.", exchange: "Nasdaq", cik: 320193 },
  { symbol: "MSFT", company_name: "MICROSOFT CORP", exchange: "Nasdaq", cik: 789019 },
  { symbol: "BRK-B", company_name: "BERKSHIRE HATHAWAY INC", exchange: "NYSE", cik: 1067983 },
  { symbol: "OTCX", company_name: "Some OTC Co", exchange: "OTC", cik: 1 },
  { symbol: "ABC1", company_name: "Digit Co", exchange: "NYSE" },
  { symbol: "AAPL", company_name: "Duplicate", exchange: "Nasdaq" },
];

Deno.test("registry rows: dash becomes dot, only NYSE/NASDAQ, valid symbols", () => {
  assertEquals(parseRegistryRow(SAMPLE[2]), {
    symbol: "BRK.B",
    companyName: "Berkshire Hathaway Inc",
    exchange: "NYSE",
    cik: 1067983,
    sourceSymbol: "BRK-B",
  });
  assertEquals(parseRegistryRow(SAMPLE[1])?.exchange, "NASDAQ");
  assertEquals(parseRegistryRow(SAMPLE[3]), undefined);
  assertEquals(parseRegistryRow(SAMPLE[4]), undefined);
  assertEquals(parseRegistryRow({ symbol: "X", company_name: " ", exchange: "NYSE" }), undefined);
  assertEquals(parseRegistryRow({ symbol: "X", company_name: "X", exchange: null }), undefined);
  assertEquals(parseRegistryRow("AAPL"), undefined);
});

Deno.test("registry rows: names in capitals are recased, mixed-case names are kept", () => {
  const name = (company_name: string) =>
    parseRegistryRow({ symbol: "X", company_name, exchange: "NYSE" })?.companyName;
  assertEquals(name("MICROSOFT CORP"), "Microsoft Corp");
  assertEquals(name("Apple Inc."), "Apple Inc.");
  assertEquals(name("AT&T INC."), "AT&T Inc.");
  assertEquals(name("COCA-COLA CO"), "Coca-Cola Co");
  assertEquals(name("3M CO"), "3M Co");
  assertEquals(name("U.S. BANCORP"), "U.S. Bancorp");
  assertEquals(name("SHELL PLC"), "Shell PLC");
  assertEquals(name("AMAZON COM INC /DE/"), "Amazon Com Inc /DE/");
  assertEquals(name("BANK OF AMERICA CORP /DE/"), "Bank of America Corp /DE/");
  assertEquals(name("T-MOBILE US, INC."), "T-Mobile US, Inc.");
});

Deno.test("registry sync needs the internal token", async () => {
  setupRegistry();
  const body = { synced_at: NOW.toISOString(), rows: SAMPLE };
  assertEquals((await call("POST", INGEST, body, null)).status, 401);
  assertEquals(
    (await call("POST", FINALIZE, { synced_at: NOW.toISOString(), expected_count: 1 }, "x")).status,
    401,
  );
});

Deno.test("registry ingest upserts NYSE/NASDAQ rows, skips the rest, rerun is an upsert", async () => {
  const store = setupRegistry();
  const body = { synced_at: NOW.toISOString(), rows: SAMPLE };
  const first = await post(INGEST, body);
  assertEquals(first, { status: 200, body: { status: "ok", upserted: 3, skipped: 3 } });
  assertEquals([...store.rows.keys()].sort(), ["AAPL", "BRK.B", "MSFT"]);
  assertEquals(store.rows.get("AAPL")?.companyName, "Apple Inc.");
  assertEquals(store.rows.get("BRK.B")?.sourceFeed, SEC_REGISTRY_FEED);
  await post(INGEST, body);
  assertEquals(store.rows.size, 3);
});

Deno.test("registry ingest validates synced_at and the batch size", async () => {
  setupRegistry();
  const old = new Date(NOW.getTime() - 7 * 3_600_000).toISOString();
  const future = new Date(NOW.getTime() + 10 * 60_000).toISOString();
  for (const synced_at of [undefined, "yesterday", old, future]) {
    const res = await post(INGEST, { synced_at, rows: SAMPLE });
    assertEquals(res.status, 422);
  }
  for (const rows of [undefined, [], "AAPL", filler(2001)]) {
    const res = await post(INGEST, { synced_at: NOW.toISOString(), rows });
    assertEquals(res.status, 422);
  }
});

Deno.test("registry finalize delists rows missing from this run, refuses a short run", async () => {
  const store = setupRegistry();
  const earlier = new Date(NOW.getTime() - 3_600_000).toISOString();
  // An earlier run had GONE; this run does not.
  await post(INGEST, {
    synced_at: earlier,
    rows: [{ symbol: "GONE", company_name: "Gone Inc", exchange: "NYSE" }],
  });
  const syncedAt = NOW.toISOString();
  const rows = [...SAMPLE.slice(0, 3), ...filler(MIN_REGISTRY_ROWS)];

  // Only the first batch arrived: nothing is delisted.
  await post(INGEST, { synced_at: syncedAt, rows: rows.slice(0, 500) });
  const short = await post(FINALIZE, { synced_at: syncedAt, expected_count: rows.length });
  assertEquals(short.status, 409);
  assertEquals(short.body.error, "registry_incomplete");
  assertEquals(store.rows.get("GONE")?.listingStatus, "active");

  await post(INGEST, { synced_at: syncedAt, rows: rows.slice(500) });
  const done = await post(FINALIZE, { synced_at: syncedAt, expected_count: rows.length });
  assertEquals(done, { status: 200, body: { status: "ok", active: rows.length, delisted: 1 } });
  assertEquals(store.rows.get("GONE")?.listingStatus, "delisted");
  assertEquals(store.rows.get("BRK.B")?.listingStatus, "active");

  // Running finalize again changes nothing, and the row it delisted does not count as seen.
  assertEquals(
    (await post(FINALIZE, { synced_at: syncedAt, expected_count: rows.length })).body,
    { status: "ok", active: rows.length, delisted: 0 },
  );
  for (const expected_count of [0, -1, 1.5, "10", undefined]) {
    assertEquals((await post(FINALIZE, { synced_at: syncedAt, expected_count })).status, 422);
  }
});

Deno.test("registry sync keeps manual blocks and rows from another feed", async () => {
  const store = setupRegistry();
  const earlier = new Date(NOW.getTime() - 3_600_000).toISOString();
  store.rows.set("AAPL", {
    symbol: "AAPL",
    companyName: "Apple (seeded)",
    exchange: "NASDAQ",
    listingStatus: "active",
    isSupported: true,
    sourceFeed: "manual_seed",
    lastSyncedAt: earlier,
  });
  await post(INGEST, { synced_at: earlier, rows: SAMPLE.slice(1, 3) });
  store.rows.get("MSFT")!.isSupported = false;
  store.rows.get("BRK.B")!.listingStatus = "suspended";

  const syncedAt = NOW.toISOString();
  const rows = [...SAMPLE.slice(0, 3), ...filler(MIN_REGISTRY_ROWS)];
  await post(INGEST, { synced_at: syncedAt, rows });
  assertEquals(store.rows.get("MSFT")?.isSupported, false);
  assertEquals(store.rows.get("BRK.B")?.listingStatus, "suspended");
  assertEquals(store.rows.get("AAPL")?.companyName, "Apple (seeded)");
  assertEquals(store.rows.get("AAPL")?.sourceFeed, "manual_seed");
  assertEquals(store.rows.get("AAPL")?.lastSyncedAt, syncedAt);

  // Every row of the run counts, the blocked and other-feed ones too, so finalize is not refused.
  const done = await post(FINALIZE, { synced_at: syncedAt, expected_count: rows.length });
  assertEquals(done, { status: 200, body: { status: "ok", active: rows.length, delisted: 0 } });
  assertEquals(store.rows.get("BRK.B")?.listingStatus, "suspended");
});

Deno.test("registry finalize never delists when the list is tiny", async () => {
  const store = setupRegistry();
  const syncedAt = NOW.toISOString();
  await post(INGEST, { synced_at: syncedAt, rows: SAMPLE });
  const res = await post(FINALIZE, { synced_at: syncedAt, expected_count: 3 });
  assertEquals(res.status, 409);
  assertEquals(store.rows.size, 3);
});

import { assertEquals } from "jsr:@std/assert@1.0.13";
import { ingestFinancials } from "./financials.ts";
import { MemoryFinancialsStore } from "./financials_store.ts";

const meta = { requestId: "req-1", route: "/internal/financials/ingest" };

function deps(audit: () => Promise<void> = () => Promise.resolve()) {
  const store = new MemoryFinancialsStore();
  return { store, deps: { store, now: () => new Date("2026-11-20T15:00:00.000Z"), audit } };
}

Deno.test("ingestFinancials: normalises ticker and periods, dedupes missing_fields", async () => {
  const { store, deps: d } = deps();
  const res = await ingestFinancials(d, {
    ticker: " brk.b ",
    provider: "sec_companyfacts",
    latest_period: "2025-q3",
    snapshots: [{
      period: "2024-fy",
      period_type: "annual",
      fiscal_year: 2024,
      data: { revenue: 371e9 },
      missing_fields: ["debt_total", "debt_total"],
    }],
  }, meta);
  assertEquals(res.status, 200);
  const row = store.snapshots.get("BRK.B|2024-FY|annual")!;
  assertEquals(row.snapshotId, "sec-BRK.B-2024-FY");
  assertEquals(row.filingDate, undefined);
  assertEquals(row.missingFields, ["debt_total"]);
  assertEquals(store.coverage.get("BRK.B")?.latestPeriod, "2025-Q3");
});

Deno.test("ingestFinancials: an audit failure does not fail the ingest", async () => {
  const { deps: d } = deps(() => Promise.reject(new Error("db down")));
  const res = await ingestFinancials(d, {
    ticker: "AAPL",
    provider: "sec_companyfacts",
    latest_period: "2025-FY",
    snapshots: [],
  }, meta);
  assertEquals(res.status, 200);
});

Deno.test("ingestFinancials: the share of the largest customer is kept with its year, other new fields are refused", async () => {
  const send = async (data: Record<string, number>) => {
    const { store, deps: d } = deps();
    const res = await ingestFinancials(d, {
      ticker: "NVDA",
      provider: "sec_companyfacts",
      latest_period: "2026-FY",
      snapshots: [{ period: "2026-FY", period_type: "annual", fiscal_year: 2026, data, missing_fields: [] }],
    }, meta);
    return { status: res.status, row: store.snapshots.get("NVDA|2026-FY|annual") };
  };
  const data = { revenue: 216e9, largest_customer_percent: 22, largest_customer_percent_before: 12 };
  const kept = await send(data);
  assertEquals([kept.status, kept.row?.data], [200, data]);
  const without = await send({ revenue: 216e9 });
  assertEquals(without.row?.missingFields.some((field) => field.startsWith("largest_customer")), false);
  assertEquals((await send({ largest_supplier_percent: 5 })).status, 422);
});

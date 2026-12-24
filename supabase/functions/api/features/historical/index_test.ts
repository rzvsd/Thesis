// Ported from apps/product-api/tests/historical-endpoints.test.ts (removed with the old servers).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import {
  handleHistorical,
  type HistoricalKind,
  type HistoricalSource,
  postgresHistoricalSource,
} from "../../../_lib/jobs/historical.ts";

const source: HistoricalSource = {
  financials: (ticker) => Promise.resolve(ticker === "AAPL" ? [{ ticker, period: "2026Q4" }] : []),
  transcripts: (ticker) => Promise.resolve(ticker === "AAPL" ? [{ ticker, period: "2026Q4" }] : []),
  coverage: (ticker) => Promise.resolve(ticker === "AAPL" ? { ticker } : undefined),
  filingSections: () => Promise.resolve({ filings: [], unavailableReason: "not_configured" }),
};
const KINDS: HistoricalKind[] = ["financials", "transcripts", "filing-sections", "coverage"];

async function call(kind: HistoricalKind, ticker: string, headers: Record<string, string> = {}) {
  const url = new URL(`http://local/v1/historical/${kind}?ticker=${encodeURIComponent(ticker)}`);
  const audits: Record<string, unknown>[] = [];
  const res = await handleHistorical({
    source,
    audit: (_type, payload, userId) => {
      audits.push({ ...payload, userId });
      return Promise.resolve();
    },
    verifyUser: (token) => Promise.resolve(token === "good" ? "user-1" : null),
  }, { req: new Request(url, { headers }), url, kind, requestId: "req-1" });
  return { status: res.status, body: await res.json(), audits };
}

const user = { authorization: "Bearer good" };

Deno.test("historical: no token, a bad user token or a wrong internal token is 401 and reads nothing", async () => {
  Deno.env.set("INTERNAL_API_TOKEN", "test-internal");
  for (const kind of KINDS) {
    for (const headers of [{}, { authorization: "Bearer bad" }, { "x-internal-token": "wrong" }]) {
      const res = await call(kind, "AAPL", headers as Record<string, string>);
      assertEquals(res.status, 401, kind);
      assertEquals(res.audits, []);
    }
  }
});

Deno.test("historical: a user token and the internal token both read, and the audit says which", async () => {
  Deno.env.set("INTERNAL_API_TOKEN", "test-internal");
  const asUser = await call("financials", "aapl", user);
  assertEquals(asUser.status, 200);
  assertEquals(asUser.body, { data: [{ ticker: "AAPL", period: "2026Q4" }], missing: false });
  assertEquals([asUser.audits[0].internal_request, asUser.audits[0].userId], [false, "user-1"]);

  const internal = await call("transcripts", "AAPL", { "x-internal-token": "test-internal" });
  assertEquals([internal.status, internal.body.missing], [200, false]);
  assertEquals([internal.audits[0].internal_request, internal.audits[0].userId], [true, undefined]);
});

Deno.test("historical: nothing stored answers 200 with missing, a bad ticker is 422", async () => {
  for (const kind of KINDS) {
    const none = await call(kind, "ZZZZ", user);
    assertEquals(none.status, 200, kind);
    assertEquals(none.body, { data: kind === "coverage" ? null : [], missing: true }, kind);
    assertEquals((await call(kind, "bad ticker", user)).status, 422, kind);
  }
});

Deno.test("historical: filing sections without a data service are missing, without a network call", async () => {
  Deno.env.delete("DATA_SERVICE_BASE_URL");
  const noSql = (() => {
    throw new Error("no database read expected");
  }) as unknown as Parameters<typeof postgresHistoricalSource>[0];
  const noFetch = (() => {
    throw new Error("no network call expected");
  }) as unknown as typeof fetch;
  assertEquals(await postgresHistoricalSource(noSql, noFetch).filingSections("AAPL"), {
    filings: [],
    unavailableReason: "not_configured",
  });
});

import { assertEquals } from "jsr:@std/assert@1.0.13";
import { check, figuresOf, memoryChecks } from "../../../_lib/checks/testing.ts";
import type { CompanyNote } from "../../../_lib/store/company_notes.ts";
import type { CompanySecRow } from "../../../_lib/sec/store.ts";
import { ctx } from "../../../_lib/store/testing.ts";
import { noLimit } from "../user/http.ts";
import { type CompaniesDeps, companiesRoutes, MAX_NOTE_LENGTH } from "./index.ts";

function setup() {
  const notes = new Map<string, CompanyNote>();
  const saved = memoryChecks(() => "2026-10-29");
  const report = { accession: "a", form: "10-Q", title: "", accepted_at: "", period_end: null, url: "" };
  const row = {
    ticker: "AAPL",
    filings: [report],
    numbersAccession: "a",
    checks: figuresOf("2026-09-30", "2026-10-28", {
      operating_margin: [49.8, 45.1],
      free_cash_flow: [59957, null],
    }),
  } as unknown as CompanySecRow;
  const deps: CompaniesDeps = {
    limit: noLimit,
    checks: saved.store,
    companyForChecks: (ticker) =>
      Promise.resolve(
        ticker === "AAPL" || ticker === "NEW"
          ? {
            kind: "found",
            name: ticker,
            exchange: "NASDAQ",
            row: ticker === "AAPL" ? row : undefined,
            stale: ticker !== "AAPL",
          }
          : { kind: "unknown" },
      ),
    // Tested in before_buy_test.ts.
    companyBeforeBuy: () => Promise.resolve({ kind: "unknown" }),
    customersOf: () => Promise.resolve(null),
    alertsOn: (user) => Promise.resolve(user !== "off"),
    company: (ticker) =>
      Promise.resolve(
        ticker === "AAPL"
          ? { kind: "found", name: "Apple Inc.", exchange: "NASDAQ", row: undefined, stale: true }
          : { kind: "unknown" },
      ),
    // Tested in what_changed_test.ts.
    heldDives: () => Promise.resolve([]),
    soldAs: () => Promise.resolve(null),
    // Tested in market_test.ts.
    insidersOn: () => false,
    insiders: () => Promise.resolve(undefined),
    pricesOn: () => false,
    prices: {
      get: () => Promise.resolve(undefined),
      withDays: () => Promise.resolve(undefined),
      save: () => Promise.resolve(0),
      file: () => Promise.resolve(null),
      finish: () => Promise.resolve(),
      companies: () => Promise.resolve([]),
    },
    now: () => new Date("2026-12-26T12:00:00Z"),
    unlisted: (ticker) =>
      Promise.resolve(
        ticker === "GONE"
          ? {
            kind: "found",
            name: "Gone Inc",
            exchange: "NYSE",
            row,
            stale: false,
            unlistedSince: "2026-12-21",
          }
          : undefined,
      ),
    isSupported: (ticker) => Promise.resolve(ticker === "AAPL"),
    notes: {
      list: (user) => Promise.resolve([...notes].filter(([k]) => k.startsWith(`${user}:`)).map(([, n]) => n)),
      get: (user, ticker) => Promise.resolve(notes.get(`${user}:${ticker}`)),
      // The rule itself is SQL: company_notes_test.ts.
      save: (user, ticker, content, base) => {
        const stored = notes.get(`${user}:${ticker}`);
        if (stored && base !== undefined && base !== stored.updated_at) {
          return Promise.resolve({ saved: false, note: stored });
        }
        const note = { ticker, content, updated_at: "2026-12-22T12:00:00.000000Z" };
        notes.set(`${user}:${ticker}`, note);
        return Promise.resolve({ saved: true, note });
      },
      remove: (user, ticker, base) => {
        const stored = notes.get(`${user}:${ticker}`);
        if (stored && base !== undefined && base !== stored.updated_at) return Promise.resolve(stored);
        notes.delete(`${user}:${ticker}`);
        return Promise.resolve(undefined);
      },
    },
    // Tested in autopsy_test.ts.
    autopsy: {} as CompaniesDeps["autopsy"],
    sweep: () => Promise.resolve({ companies: 1, unavailable: 0, alerts: 0, more: false }),
  };
  const routes = companiesRoutes(deps);
  const call = async (method: string, path: string, ticker = "", body?: unknown, userId = "u1") => {
    const route = routes.find((r) => r.method === method && r.path === path)!;
    const req = new Request("http://test/", {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const c = ctx(req, { userId });
    c.params = { ticker };
    const res = await route.handler(c);
    return { status: res.status, json: await res.json() };
  };
  return Object.assign(call, { saved });
}

const NOTE = "/v1/companies/:ticker/note";

Deno.test("notes: on a company without a Deep Dive, private to the user, cleared by an empty text", async () => {
  const call = setup();
  assertEquals((await call("GET", NOTE, "AAPL")).json.data, {
    ticker: "AAPL",
    content: "",
    updated_at: null,
  });
  const saved = await call("PUT", NOTE, "aapl", { content: "  Watch services growth.  " });
  assertEquals([saved.status, saved.json.data.content], [200, "Watch services growth."]);
  assertEquals((await call("GET", "/v1/notes")).json.data.length, 1);
  assertEquals((await call("GET", "/v1/notes", "", undefined, "u2")).json.data, []);
  await call("PUT", NOTE, "AAPL", { content: " " });
  assertEquals((await call("GET", "/v1/notes")).json.data, []);
});

Deno.test("notes: 409 with the stored note when it changed since the phone last saw it", async () => {
  const call = setup();
  const saved = await call("PUT", NOTE, "AAPL", { content: "phone A", base_updated_at: null });
  assertEquals(saved.status, 200);
  const changed = {
    error: "note_changed",
    error_message: "This note was changed on another phone.",
    data: saved.json.data,
  };
  for (const content of ["phone B", ""]) {
    const res = await call("PUT", NOTE, "AAPL", { content, base_updated_at: null });
    assertEquals([res.status, res.json], [409, changed]);
  }
  const base_updated_at = saved.json.data.updated_at;
  assertEquals((await call("PUT", NOTE, "AAPL", { content: "both", base_updated_at })).status, 200);
  // An old app does not send it.
  assertEquals((await call("PUT", NOTE, "AAPL", { content: "old app" })).status, 200);
  for (const bad of [5, "", "yesterday", "2026-12-27", "2026-12-27T10:00:00", "2026-13-27T10:00:00Z"]) {
    assertEquals((await call("PUT", NOTE, "AAPL", { content: "x", base_updated_at: bad })).status, 422);
  }
});

Deno.test("notes: broken JSON is 400, a zero character is left out", async () => {
  const call = setup();
  const res = await call("PUT", NOTE, "AAPL", { content: "a\0b" });
  assertEquals([res.status, res.json.data.content], [200, "ab"]);
  const route = companiesRoutes({ limit: noLimit } as CompaniesDeps).find((r) =>
    r.method === "PUT" && r.path === NOTE
  )!;
  for (const body of ["{", "null"]) {
    const c = ctx(new Request("http://test/", { method: "PUT", body }), { userId: "u1" });
    c.params = { ticker: "AAPL" };
    const broken = await route.handler(c);
    assertEquals([broken.status, (await broken.json()).error], [400, "invalid_json"]);
  }
});

Deno.test("notes: bad input is refused", async () => {
  const call = setup();
  assertEquals((await call("PUT", NOTE, "ZZZZ", { content: "x" })).status, 404);
  assertEquals((await call("PUT", NOTE, "AAPL", { content: 5 })).status, 422);
  assertEquals((await call("PUT", NOTE, "AAPL", { content: "x".repeat(MAX_NOTE_LENGTH + 1) })).status, 422);
  assertEquals((await call("PUT", NOTE, "not a ticker", { content: "x" })).status, 422);
});

Deno.test("company page: says so when the SEC cannot be read; unknown company is 404", async () => {
  const call = setup();
  const res = await call("GET", "/v1/companies/:ticker", "AAPL");
  assertEquals(
    [res.status, res.json.data.sec_unavailable, res.json.data.key_numbers, res.json.data.filings],
    [
      200,
      true,
      null,
      [],
    ],
  );
  assertEquals((await call("GET", "/v1/companies/:ticker", "ZZZZ")).status, 404);
});

Deno.test("a company that left the list: its page and the person's own note stay open (F-12)", async () => {
  const call = setup();
  const { status, json } = await call("GET", "/v1/companies/:ticker", "GONE");
  assertEquals([status, json.data.company_name, json.data.filings.length], [200, "Gone Inc", 1]);
  assertEquals([json.data.listed, json.data.unlisted_since, json.data.sec_unavailable], [
    false,
    "2026-12-21",
    false,
  ]);
  const listed = (await call("GET", "/v1/companies/:ticker", "AAPL")).json.data;
  assertEquals([listed.listed, listed.unlisted_since], [true, null]);
  assertEquals((await call("PUT", NOTE, "GONE", { content: "sold it" })).status, 200);
  // Nothing new can be made or bought for it.
  assertEquals((await call("GET", "/v1/companies/:ticker/periods", "GONE")).status, 404);
});

Deno.test("periods: empty when nothing is known, 404 for an unknown company", async () => {
  const call = setup();
  const path = "/v1/companies/:ticker/periods";
  const res = await call("GET", path, "aapl");
  assertEquals([res.status, res.json.data], [200, {
    ticker: "AAPL",
    company: "Apple Inc.",
    newest: null,
    years: [],
    quarters: [],
    sec_unavailable: true,
    behind: false,
  }]);
  assertEquals((await call("GET", path, "ZZZZ")).status, 404);
});

Deno.test("only the jobs' routes are internal, everything else needs a user", () => {
  const routes = companiesRoutes();
  assertEquals(routes.filter((r) => r.auth === "internal").map((r) => `${r.method} ${r.path}`), [
    "GET /internal/data/month-prices",
    "POST /internal/data/month-prices/ingest",
    "POST /internal/filings/sweep",
  ]);
  assertEquals(new Set(routes.filter((r) => r.auth !== "internal").map((r) => r.auth)), new Set(["user"]));
});

const CHECKS = "/v1/companies/:ticker/checks";
const MARGIN = { metric: "operating_margin", direction: "above", limit: 40 };

Deno.test("checks: saved as a whole, answered with how they stand, private to the person", async () => {
  const call = setup();
  const empty = await call("GET", CHECKS, "aapl");
  assertEquals([empty.status, empty.json.data.checks, empty.json.data.metrics.length], [200, [], 6]);

  const put = await call("PUT", CHECKS, "AAPL", { checks: [MARGIN, { ...MARGIN, metric: "gross_margin" }] });
  const { id } = put.json.data.checks[0];
  const now = { value: 49.8, period_end: "2026-09-30", basis: "quarter" };
  const before = { previous_value: 45.1, previous_period_end: "2026-06-30" };
  assertEquals(put.json.data.checks[0], { id, ...MARGIN, status: "holds", ...now, ...before });
  assertEquals(put.json.data.checks[1].status, "not_reported");
  assertEquals((await call("GET", CHECKS, "AAPL")).json, put.json);
  const { metrics, checks: _, ...rest } = put.json.data;
  assertEquals(rest, { ticker: "AAPL", currency: "USD", max_checks: 5, alerts: true, behind: false });
  assertEquals(metrics.map((m: { metric: string; unit: string }) => [m.metric, m.unit]), [
    ["sales_growth", "percent"],
    ["profit_growth", "percent"],
    ["gross_margin", "percent"],
    ["operating_margin", "percent"],
    ["net_margin", "percent"],
    ["free_cash_flow", "money"],
  ]);
  assertEquals(metrics[3], { metric: "operating_margin", unit: "percent", ...now, ...before });
  // The results on the screen are seen: no alert comes for them.
  assertEquals(call.saved.rows.get("u1 AAPL")?.seen, "2026-09-30");

  assertEquals((await call("GET", CHECKS, "AAPL", undefined, "u2")).json.data.checks, []);
  const moved = await call("PUT", CHECKS, "AAPL", { checks: [{ ...MARGIN, id, limit: 60 }] });
  assertEquals(moved.json.data.checks.map((c: { id: string; status: string }) => [c.id, c.status]), [[
    id,
    "broken",
  ]]);
  assertEquals((await call("PUT", CHECKS, "AAPL", { checks: [] })).json.data.checks, []);
  assertEquals(call.saved.rows.size, 0);
});

Deno.test("checks: alerts switched off, no numbers yet, and requests that are refused", async () => {
  const call = setup();
  assertEquals((await call("GET", CHECKS, "AAPL", undefined, "off")).json.data.alerts, false);
  // The SEC could not be read: the check is saved, and nobody knows which results the person has seen.
  const fresh = await call("PUT", CHECKS, "NEW", { checks: [MARGIN] });
  assertEquals([fresh.status, fresh.json.data.checks[0].status], [200, "not_reported"]);
  assertEquals(call.saved.rows.get("u1 NEW")?.seen, null);

  assertEquals((await call("GET", CHECKS, "ZZZZ")).json.error, "ticker_not_found");
  assertEquals((await call("PUT", CHECKS, "ZZZZ", { checks: [MARGIN] })).status, 404);
  assertEquals((await call("GET", CHECKS, "not a ticker")).status, 422);
  await call.saved.store.save("u1", "AAPL", [check("net_margin", "above", 1)], null);
  for (const body of [{}, { checks: [MARGIN, MARGIN] }, { checks: [{ ...MARGIN, limit: 1001 }] }]) {
    const res = await call("PUT", CHECKS, "AAPL", body);
    assertEquals([res.status, res.json.error], [422, "validation_failed"]);
  }
  // A refused list changes nothing.
  assertEquals(call.saved.rows.get("u1 AAPL")?.checks.length, 1);
});

import { assertEquals } from "jsr:@std/assert@1.0.13";
import type { CompanyNote } from "../../../_lib/store/company_notes.ts";
import { ctx } from "../../../_lib/store/testing.ts";
import { noLimit } from "../user/http.ts";
import { type CompaniesDeps, companiesRoutes, MAX_NOTE_LENGTH } from "./index.ts";

function setup() {
  const notes = new Map<string, CompanyNote>();
  const deps: CompaniesDeps = {
    limit: noLimit,
    company: (ticker) =>
      Promise.resolve(
        ticker === "AAPL"
          ? { kind: "found", name: "Apple Inc.", exchange: "NASDAQ", row: undefined, stale: true }
          : { kind: "unknown" },
      ),
    isSupported: (ticker) => Promise.resolve(ticker === "AAPL"),
    notes: {
      list: (user) => Promise.resolve([...notes].filter(([k]) => k.startsWith(`${user}:`)).map(([, n]) => n)),
      get: (user, ticker) => Promise.resolve(notes.get(`${user}:${ticker}`)),
      save: (user, ticker, content) => {
        const note = { ticker, content, updated_at: "2026-12-22T12:00:00.000Z" };
        notes.set(`${user}:${ticker}`, note);
        return Promise.resolve(note);
      },
      remove: (user, ticker) => {
        notes.delete(`${user}:${ticker}`);
        return Promise.resolve();
      },
    },
    sweep: () => Promise.resolve({ companies: 1, unavailable: 0, alerts: 0, more: false }),
  };
  const routes = companiesRoutes(deps);
  return async (method: string, path: string, ticker = "", body?: unknown, userId = "u1") => {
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

Deno.test("only the sweep is internal, everything else needs a user", () => {
  assertEquals(companiesRoutes().map((r) => r.auth), ["user", "user", "user", "user", "internal"]);
});

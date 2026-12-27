import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { fallingCompany, memoryPurchases, pricesOf } from "../../../_lib/autopsy/testing.ts";
import { SecError } from "../../../_lib/sec/client.ts";
import type { CompanySecRow } from "../../../_lib/sec/store.ts";
import { ctx } from "../../../_lib/store/testing.ts";
import { noLimit } from "../user/http.ts";
import { type AutopsyDeps, autopsyRoutes, parsePurchase } from "./autopsy.ts";

const fact = (start: string, end: string, val: number, filed: string, fp: string) => ({
  start,
  end,
  val,
  filed,
  fp,
  fy: 2025,
  form: fp === "FY" ? "10-K" : "10-Q",
  accn: `0000000042-${filed.slice(2, 4)}-0000${filed.slice(5, 7)}`,
});
const FACTS = {
  cik: 42,
  facts: {
    "us-gaap": {
      Revenues: { units: { USD: [fact("2025-01-01", "2025-12-31", 400, "2026-02-15", "FY")] } },
      NetIncomeLoss: { units: { USD: [fact("2025-01-01", "2025-12-31", 60, "2026-02-15", "FY")] } },
      EarningsPerShareDiluted: {
        units: { "USD/shares": [fact("2025-01-01", "2025-12-31", 0.6, "2026-02-15", "FY")] },
      },
    },
  },
};
const TOLD = {
  headline: "The business shrank, and people pay less for it.",
  text:
    "Profit per share fell 25%, from $0.60 to $0.45 a year. People also pay less for each $1 of that profit. " +
    "Over the same time the share price fell 48%. The newest report shows less spare cash too.",
  question: "Did its sales grow in the newest quarter?",
};

function setup() {
  const purchases = memoryPurchases();
  const row = {
    ...fallingCompany(),
    ticker: "ZED",
    cik: "0000000042",
    filings: [{ accession: "q3", form: "10-Q" }],
  } as unknown as CompanySecRow;
  const state = {
    facts: 0,
    lists: 0,
    down: false,
    ai: true,
    mayAsk: true,
    asked: 0,
    waitMs: 5000,
    slow: 0,
    answer: "" as string | null,
  };
  const read = <T>(count: "facts" | "lists", value: T) => () => {
    state[count]++;
    return state.down ? Promise.reject(new SecError(503)) : Promise.resolve(value);
  };
  const deps: AutopsyDeps = {
    purchases,
    sec: {
      companyFacts: read("facts", FACTS),
      submissions: read("lists", { filings: { recent: {}, files: [] } }),
    } as unknown as AutopsyDeps["sec"],
    prices: () => Promise.resolve(pricesOf("2026-02", [12, 6.3])),
    limit: noLimit,
    company: (ticker) =>
      Promise.resolve(
        ticker === "ZED"
          ? { kind: "found", name: "ZED CORP", exchange: "NYSE", row, stale: false }
          : ticker === "NEW"
          ? { kind: "found", name: "New Inc", exchange: "NYSE", row: undefined, stale: true }
          : { kind: "unknown" },
      ),
    now: () => new Date("2026-12-27T12:00:00Z"),
    ai: {
      on: () => state.ai,
      ask: async (prompt) => {
        state.asked++;
        await new Promise((done) => setTimeout(done, state.slow));
        const text = prompt.includes("strict editor") ? '{"ok": true}' : state.answer;
        return { text, cost: 0 };
      },
      mayAsk: () => Promise.resolve(state.mayAsk),
      get waitMs() {
        return state.waitMs;
      },
    },
  };
  const routes = autopsyRoutes(() => deps);
  const call = async (method: string, ticker = "ZED", body?: unknown, userId = "u1", day = "") => {
    const route = routes.find((r) => r.method === method)!;
    const init = { method, body: body === undefined ? undefined : JSON.stringify(body) };
    const c = ctx(new Request(`http://test/${day && `?day=${day}`}`, init), { userId });
    c.params = { ticker };
    const res = await route.handler(c);
    return { status: res.status, json: await res.json() };
  };
  return Object.assign(call, { state, purchases, row });
}

Deno.test("autopsy: nothing typed yet, then a purchase, and gone after deleting it", async () => {
  const call = setup();
  assertEquals((await call("GET")).json.data, {
    ticker: "ZED",
    company: "Zed",
    days: [],
    purchase: null,
    autopsy: null,
    story: null,
    story_waiting: false,
    prices: { from: "2026-02-28", to: "2026-03-31" },
    sec_unavailable: false,
  });
  const { status, json: { data } } = await call("PUT", "zed", {
    bought_on: "2026-02-28",
    reason: " Growth. ",
  });
  assertEquals([status, data.purchase], [200, {
    bought_on: "2026-02-28",
    paid: null,
    reason: "Growth.",
    reason_on: "2026-12-27",
    price_now: null,
    price_now_on: null,
  }]);
  assertEquals([data.autopsy.known_then.period, data.autopsy.known_now.period], ["2025-FY", "2026-Q3"]);
  assertEquals([data.autopsy.moved.then, data.autopsy.moved.now], [0.6, 0.45]);
  assertEquals([data.story, data.story_waiting], [null, true]);
  assertEquals((await call("GET", "ZED", undefined, "u2")).json.data.purchase, null);
  assertEquals((await call("DELETE")).status, 422);
  assertEquals((await call("DELETE", "ZED", undefined, "u1", "2026-02-28")).json.data, {
    ticker: "ZED",
    deleted: true,
  });
  assertEquals((await call("GET")).json.data.purchase, null);
});

Deno.test("autopsy: the large file is read once, and again only for another day", async () => {
  const call = setup();
  await call("PUT", "ZED", { bought_on: "2026-02-28" });
  await call("GET");
  assertEquals([call.state.facts, call.state.lists], [1, 1]);
  call.row.filings = [{ accession: "q4", form: "10-K" }] as never;
  await call("GET");
  assertEquals([call.state.facts, call.state.lists], [1, 2]);
  await call("PUT", "ZED", { bought_on: "2026-03-01", replaces: "2026-02-28" });
  assertEquals([call.state.facts, call.state.lists], [2, 3]);
});

Deno.test("autopsy: the SEC does not answer", async () => {
  const call = setup();
  call.state.down = true;
  const first = (await call("PUT", "ZED", { bought_on: "2026-02-28" })).json.data;
  assertEquals([first.purchase.bought_on, first.autopsy, first.sec_unavailable], ["2026-02-28", null, true]);
  call.state.down = false;
  assertEquals((await call("GET")).json.data.sec_unavailable, false);
  // A new filing is out and its list cannot be read: the page of before stays.
  call.state.down = true;
  call.row.filings = [{ accession: "q4", form: "10-K" }] as never;
  const later = (await call("GET")).json.data;
  assertEquals([later.autopsy.known_then.period, later.sec_unavailable], ["2025-FY", true]);
  const unread = (await call("PUT", "NEW", { bought_on: "2026-02-28" })).json.data;
  assertEquals([unread.autopsy, unread.sec_unavailable], [null, true]);
});

Deno.test("autopsy: each day the person bought has its own page", async () => {
  const call = setup();
  const put = (body: Record<string, unknown>) => call("PUT", "ZED", body);
  await put({ bought_on: "2026-02-28", reason: "Growth." });
  const second = (await put({ bought_on: "2026-06-01", paid: 9 })).json.data;
  assertEquals([second.days, second.purchase.bought_on], [["2026-02-28", "2026-06-01"], "2026-06-01"]);
  // The newest without a day, or with one that is gone.
  const shown = async (day: string) => (await call("GET", "ZED", undefined, "u1", day)).json.data;
  assertEquals((await shown("")).purchase.bought_on, "2026-06-01");
  assertEquals((await shown("2020-01-01")).purchase.bought_on, "2026-06-01");
  const first = await shown("2026-02-28");
  assertEquals([first.purchase.reason, first.autopsy.known_then.period], ["Growth.", "2025-FY"]);

  // One more on a day that is there: nothing is written over. The same once more is no fault.
  assertEquals((await put({ bought_on: "2026-06-01", paid: 10 })).json.error, "purchase_day_taken");
  assertEquals((await put({ bought_on: "2026-06-01", replaces: "2026-02-28" })).status, 409);
  assertEquals((await put({ bought_on: "2026-06-01", paid: 9 })).status, 200);

  // The text belongs to its day.
  call.state.answer = JSON.stringify(TOLD);
  assertEquals((await call("POST", "ZED", undefined, "u1", "2026-02-28")).json.data.story, TOLD);
  assertEquals([(await shown("2026-02-28")).story, (await shown("2026-06-01")).story], [TOLD, null]);

  const moved = (await put({ bought_on: "2026-03-02", replaces: "2026-02-28", reason: "Growth." })).json.data;
  assertEquals([moved.days, moved.purchase.reason_on], [["2026-03-02", "2026-06-01"], "2026-12-27"]);
  await call("DELETE", "ZED", undefined, "u1", "2026-06-01");
  assertEquals((await shown("")).days, ["2026-03-02"]);
  // Changed here after it was deleted on another phone: what was typed is still saved.
  assertEquals((await put({ bought_on: "2026-06-02", replaces: "2026-06-01" })).json.data.days.length, 2);
  for (let i = 1; i <= 18; i++) {
    assertEquals((await put({ bought_on: `2025-01-${String(i).padStart(2, "0")}` })).status, 200);
  }
  assertEquals((await put({ bought_on: "2025-02-01" })).json.error, "too_many_purchases");
});

Deno.test("autopsy text: asked for once, kept, and never without permission", async () => {
  const call = setup();
  assertEquals((await call("POST")).json.data, { ticker: "ZED", story: null, writing: false });
  await call("PUT", "ZED", { bought_on: "2026-02-28" });
  call.state.mayAsk = false;
  assertEquals((await call("POST")).json.data.story, null);
  assertEquals(call.state.asked, 0);
  call.state.mayAsk = true;

  // No answer is not kept: it is asked for again.
  call.state.answer = null;
  assertEquals((await call("POST")).json.data.story, null);
  assertEquals((await call("GET")).json.data.story_waiting, true);

  call.state.answer = JSON.stringify(TOLD);
  assertEquals((await call("POST")).json.data.story, TOLD);
  const asked = call.state.asked;
  assertEquals((await call("POST")).json.data.story, TOLD);
  const page = (await call("GET")).json.data;
  assertEquals([page.story, page.story_waiting, call.state.asked], [TOLD, false, asked]);
  // Another price makes another page, and the old text does not fit it.
  const changed =
    (await call("PUT", "ZED", { bought_on: "2026-02-28", replaces: "2026-02-28", paid: 20 })).json.data;
  assertEquals([changed.story, changed.story_waiting], [null, true]);
  call.state.ai = false;
  assertEquals((await call("GET")).json.data.story_waiting, false);
});

Deno.test("autopsy text: a slow one goes on after the answer, and stands on the next visit", async () => {
  const call = setup();
  await call("PUT", "ZED", { bought_on: "2026-02-28" });
  Object.assign(call.state, { answer: JSON.stringify(TOLD), waitMs: 0, slow: 20 });
  assertEquals((await call("POST")).json.data, { ticker: "ZED", story: null, writing: true });
  await new Promise((done) => setTimeout(done, 100));
  assertEquals((await call("GET")).json.data.story, TOLD);
});

Deno.test("autopsy text: two refused texts are kept as none", async () => {
  const call = setup();
  await call("PUT", "ZED", { bought_on: "2026-02-28" });
  call.state.answer = "I cannot do that.";
  assertEquals((await call("POST")).json.data.story, null);
  assertEquals((await call("GET")).json.data.story_waiting, false);
  assertEquals(call.state.asked, 2);
});

Deno.test("autopsy: bad input is refused", async () => {
  const call = setup();
  const day = { bought_on: "2026-02-28" };
  const bad = [
    {},
    { bought_on: "2026-02-30" },
    { bought_on: "28.02.2026" },
    { bought_on: "2026-12-29" },
    { bought_on: "2009-12-31" },
    { ...day, paid: 0 },
    { ...day, paid: "12" },
    { ...day, price_now: -1 },
    { ...day, reason: "x".repeat(1001) },
    { ...day, reason: null },
    { ...day, replaces: "yesterday" },
  ];
  for (const body of bad) assertEquals((await call("PUT", "ZED", body)).status, 422, JSON.stringify(body));
  assertEquals((await call("GET", "NOPE")).status, 404);
  assertEquals((await call("GET", "not a ticker")).status, 422);
  assertEquals(call.purchases.rows.size, 0);
});

Deno.test("purchase: the days of the reason and of the price stay while the words and the price do", () => {
  const first = parsePurchase(
    { bought_on: "2026-02-28", reason: "Growth.", price_now: 6 },
    undefined,
    new Date("2026-12-01T00:00:00Z"),
  );
  if (typeof first === "string") throw new Error(first);
  const row = { ...first, work: null, story: null };
  const now = new Date("2026-12-27T00:00:00Z");
  const again = parsePurchase({ ...first }, row, now);
  assertEquals(again, first);
  assertEquals(parsePurchase({ ...first, reason: "Cash." }, row, now), {
    ...first,
    reason: "Cash.",
    reason_on: "2026-12-27",
  });
  assertStringIncludes(String(parsePurchase({ bought_on: 5 }, undefined, now)), "bought_on");
});

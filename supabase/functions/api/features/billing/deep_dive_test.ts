import { assertEquals } from "jsr:@std/assert@1.0.13";
import { apiError } from "../../../_shared/http.ts";
import type { Purchase } from "../../../_lib/billing/deep_dive_sales.ts";
import type { OfferPreview } from "../../../_lib/billing/offer_preview.ts";
import { SecError } from "../../../_lib/sec/client.ts";
import { type PlayPurchase, playStore } from "../../../_lib/billing/play.ts";
import type { RouteContext } from "../../router.ts";
import { noLimit } from "../user/http.ts";
import { type DeepDivePurchaseDeps, deepDivePurchaseRoutes } from "./deep_dive.ts";

const paid: PlayPurchase = {
  state: "purchased",
  consumed: false,
  accountId: "u1",
  profileId: "MSFT",
  orderId: "GPA.1",
  isTest: false,
  purchasedAt: "2026-12-22T10:00:00.000Z",
};

const preview: OfferPreview = {
  ticker: "MSFT",
  company: "Microsoft",
  period: null,
  fiscal_year: 2026,
  tests: { on: 1, unknown: 0 },
  lights: [{ key: "op_margin", status: "on", value: 20, limit: 25 }],
  questions: [{ key: "strongest_argument", light: null }],
  currency: "USD",
  sales: 331.8e9,
  profit_per_100: 40,
  sales_before: { years: 10, value: 91.2e9 },
};

function setup(found: PlayPurchase | undefined | Error = paid) {
  const saved: Purchase[] = [];
  const state = {
    consumed: 0,
    consumeFails: false,
    open: true,
    hasPlay: true,
    owner: "",
    tries: 0,
    maxTries: 99,
    refused: undefined as string | undefined,
    second: false,
  };
  const restored: string[][] = [];
  const deps: DeepDivePurchaseDeps = {
    limit: noLimit,
    mayTryOrder: () => Promise.resolve(++state.tries <= state.maxTries),
    open: () => state.open,
    play: () =>
      !state.hasPlay ? undefined : ({
        find: () => found instanceof Error ? Promise.reject(found) : Promise.resolve(found),
        consume: () => {
          if (state.consumeFails) return Promise.reject(new Error("down"));
          state.consumed++;
          return Promise.resolve();
        },
      }),
    purchases: () => ({
      save: (p) => {
        if (state.owner && state.owner !== p.userId) return Promise.resolve("other_user");
        if (state.second) return Promise.resolve("already_paid");
        const known = saved.some((s) => s.tokenHash === p.tokenHash);
        if (!known) saved.push(p);
        return Promise.resolve(known ? "known" : "saved");
      },
      holder: (hash) =>
        Promise.resolve(state.owner || saved.find((s) => s.tokenHash === hash)?.userId || undefined),
      hasAny: () => Promise.resolve(false),
      isPaidJob: () => Promise.resolve(false),
      findUnused: () => Promise.resolve(undefined),
      createPaidJob: () => Promise.resolve(undefined),
      findPaidJob: () => Promise.resolve(undefined),
      restore: (...asked) => {
        restored.push(asked);
        const answers = { MSFT: "moved", NVDA: "moved", KO: "too_often", PEP: "busy" } as const;
        return Promise.resolve(answers[asked[1] as keyof typeof answers] ?? "not_found");
      },
      paidBy: (_order, ticker) =>
        Promise.resolve(ticker === "NVDA" ? { period: "2025-FY", reportId: "report-1" } : {}),
    }),
    preview: (ticker, period) => {
      if (ticker === "DOWN") return Promise.reject(new SecError(0));
      return Promise.resolve(ticker === "MSFT" ? { ...preview, period: period ?? null } : undefined);
    },
    judge: () =>
      Promise.resolve(
        state.refused
          ? { refused: apiError(409, "already_paid", state.refused) }
          : { same: { names: [undefined], sinceIso: "2026-12-22T10:00:00.000Z" } },
      ),
    notOffered: (ticker, period) =>
      Promise.resolve(
        ticker === "NOPE" || period === "2009-FY" ? apiError(403, "deep_dive_not_available", "x") : undefined,
      ),
  };
  const send = async (body: unknown = { ticker: "msft", purchase_token: "tok" }, userId = "u1") => {
    const path = "/v1/purchases/deep-dive";
    const req = new Request(`http://x${path}`, { method: "POST", body: JSON.stringify(body) });
    const ctx = { req, path, params: {}, auth: { userId } } as unknown as RouteContext;
    const res = await deepDivePurchaseRoutes(deps)[0].handler(ctx);
    const answer = await res.json();
    return [res.status, answer.error ?? answer.data.status];
  };
  const look = async (ticker: string, query = "") => {
    const ctx = {
      req: new Request("http://x/"),
      url: new URL(`http://x/?${query}`),
      params: { ticker },
      auth: { userId: "u1" },
    };
    const res = await deepDivePurchaseRoutes(deps)[1].handler(ctx as unknown as RouteContext);
    const answer = await res.json();
    return [res.status, answer.error ?? answer.data];
  };
  const restore = async (body: unknown) => {
    const path = "/v1/purchases/deep-dive/restore";
    const req = new Request(`http://x${path}`, { method: "POST", body: JSON.stringify(body) });
    const route = deepDivePurchaseRoutes(deps).find((r) => r.path === path)!;
    const res = await route.handler(
      { req, path, params: {}, auth: { userId: "u2" } } as unknown as RouteContext,
    );
    const answer = await res.json();
    return [res.status, answer.error ?? answer.data];
  };
  return { state, saved, send, look, restore, restored };
}

Deno.test("purchase: checked at Google, stored once, confirmed, token not kept", async () => {
  const t = setup();
  assertEquals(await t.send(), [200, "paid"]);
  assertEquals(await t.send(), [200, "paid"]);
  assertEquals([t.saved.length, t.saved[0].ticker, t.state.consumed], [1, "MSFT", 2]);
  assertEquals(JSON.stringify(t.saved).includes('"tok"'), false);
});

Deno.test("purchase: another person's, another company's, canceled and unknown payments give nothing", async () => {
  // Used at Google and unknown here: the ID that had it deleted its data.
  assertEquals(await setup({ ...paid, consumed: true }).send(undefined, "u2"), [409, "purchase_mismatch"]);
  assertEquals(await setup().send({ ticker: "NVDA", purchase_token: "tok" }), [409, "purchase_mismatch"]);
  assertEquals(await setup({ ...paid, accountId: undefined }).send(), [409, "purchase_mismatch"]);
  assertEquals(await setup({ ...paid, state: "canceled" }).send(), [402, "purchase_not_valid"]);
  const unknown = setup({ ...paid, state: "canceled" });
  await unknown.send();
  assertEquals([unknown.saved.length, unknown.state.consumed], [0, 0]);
  const taken = setup();
  taken.state.owner = "u9";
  // Paid by this ID and moved to another one since (restore). It stays there, and Google hears that it was used:
  // else Google gives the money back after three days and the Deep Dive is gone.
  assertEquals(await taken.send(), [409, "purchase_mismatch"]);
  assertEquals([taken.saved.length, taken.state.consumed], [0, 1]);
});

Deno.test("purchase: a payment still on its way waits, and gives nothing yet", async () => {
  const t = setup({ ...paid, state: "pending" });
  assertEquals(await t.send(), [202, "pending"]);
  assertEquals([t.saved.length, t.state.consumed], [0, 0]);
});

Deno.test("purchase: Google down is 503; a failed confirmation is finished by the next call", async () => {
  assertEquals(await setup(new Error("net")).send(), [503, "purchase_check_unavailable"]);
  const t = setup();
  t.state.consumeFails = true;
  assertEquals(await t.send(), [503, "purchase_check_unavailable"]);
  t.state.consumeFails = false;
  assertEquals(await t.send(), [200, "paid"]);
  assertEquals([t.saved.length, t.state.consumed], [1, 1]);
});

Deno.test("purchase: bad input is 422, sales switched off is 503", async () => {
  const t = setup();
  assertEquals((await t.send({ ticker: "?", purchase_token: "tok" }))[0], 422);
  assertEquals((await t.send({ ticker: "MSFT" }))[0], 422);
  t.state.open = false;
  assertEquals(await t.send(), [503, "sales_closed"]);
});

Deno.test("Google Play client: reads the purchase, 404 is unknown, other errors throw", async () => {
  const calls: string[] = [];
  const client = (status: number, body: unknown = {}) =>
    playStore("com.x", { get: () => Promise.resolve("t") }, (url, init) => {
      calls.push(`${init?.method} ${url.split("/v3/")[1]}`);
      return Promise.resolve(new Response(JSON.stringify(body), { status }));
    });
  const google = {
    purchaseState: 0,
    consumptionState: 0,
    obfuscatedExternalAccountId: "u1",
    obfuscatedExternalProfileId: "MSFT",
    orderId: "GPA.1",
    purchaseTimeMillis: String(Date.parse(paid.purchasedAt)),
  };
  assertEquals(await client(200, google).find("deep_dive", "a/b"), paid);
  assertEquals((await client(200, {}).find("deep_dive", "a"))?.state, "canceled");
  assertEquals((await client(200, { ...google, purchaseState: 2 }).find("deep_dive", "a"))?.state, "pending");
  assertEquals(await client(404).find("deep_dive", "a"), undefined);
  await client(200).consume("deep_dive", "a");
  assertEquals([calls[0], calls.at(-1)], [
    "GET applications/com.x/purchases/products/deep_dive/tokens/a%2Fb",
    "POST applications/com.x/purchases/products/deep_dive/tokens/a:consume",
  ]);
  let thrown = false;
  await client(500).find("deep_dive", "a").catch(() => thrown = true);
  assertEquals(thrown, true);
});

Deno.test("offer: what the buying screen says, only while Deep Dives are for sale", async () => {
  const t = setup();
  assertEquals(await t.look("msft"), [200, preview]);
  assertEquals(await t.look("ZZZZ"), [404, "no_numbers"]);
  assertEquals(await t.look("DOWN"), [503, "sec_unavailable"]);
  assertEquals(await t.look("NOPE"), [403, "deep_dive_not_available"]);
  assertEquals(await t.look("MSFT", "period=2009-FY"), [403, "deep_dive_not_available"]);
  assertEquals((await t.look("not a ticker"))[0], 422);
  t.state.open = false;
  assertEquals(await t.look("MSFT"), [503, "sales_closed"]);
});

Deno.test("purchase: BRK-B and BRK.B are one company, whatever the app sent to Google", async () => {
  for (const profileId of ["BRK-B", "BRK.B", "brk-b"]) {
    for (const ticker of ["BRK-B", "BRK.B"]) {
      const t = setup({ ...paid, profileId });
      assertEquals(await t.send({ ticker, purchase_token: "tok" }), [200, "paid"]);
      assertEquals(t.saved[0].ticker, "BRK.B");
    }
  }
});

const ORDER = "GPA.1234-5678-9012-34567";

Deno.test("restore: the order number moves the payment, and every other case gives the agreed answer", async () => {
  const t = setup();
  assertEquals(await t.restore({ order_number: ` ${ORDER.toLowerCase()} `, ticker: "msft" }), [200, {
    ticker: "MSFT",
    period: null,
    status: "paid",
  }]);
  assertEquals(t.restored, [[ORDER, "MSFT", "u2"]]);
  assertEquals(await t.restore({ order_number: ORDER, ticker: "BRK-B" }), [404, "purchase_not_found"]);
  assertEquals(t.restored[1][1], "BRK.B");
  assertEquals(await t.restore({ order_number: ORDER, ticker: "KO" }), [409, "purchase_moved_too_often"]);
  assertEquals(await t.restore({ order_number: ORDER, ticker: "PEP" }), [409, "deep_dive_running"]);
  // Its Deep Dive is finished: the app opens that one.
  assertEquals(await t.restore({ order_number: ORDER, ticker: "NVDA" }), [200, {
    ticker: "NVDA",
    period: "2025-FY",
    status: "paid",
    report_id: "report-1",
  }]);
});

Deno.test("restore: a mistyped number costs no try, too many tries and closed sales stop before the lookup", async () => {
  const t = setup();
  for (const order_number of [undefined, 7, "", "GPA.1", ORDER + "1", ORDER + "..0"]) {
    assertEquals((await t.restore({ order_number, ticker: "MSFT" }))[0], 422);
  }
  assertEquals((await t.restore({ order_number: ORDER, ticker: "?" }))[0], 422);
  assertEquals(t.state.tries, 0);
  t.state.maxTries = 0;
  assertEquals(await t.restore({ order_number: ORDER, ticker: "MSFT" }), [429, "rate_limited"]);
  // Sales switched off again: the way back to a payment stays open. Without a Play key nothing was ever sold.
  t.state.open = false;
  assertEquals(await t.restore({ order_number: ORDER, ticker: "MSFT" }), [429, "rate_limited"]);
  t.state.hasPlay = false;
  assertEquals(await t.restore({ order_number: ORDER, ticker: "MSFT" }), [503, "sales_closed"]);
  assertEquals(t.restored.length, 0);
});

Deno.test("restore: the order number is never logged", async () => {
  const lines: string[] = [];
  const [log, error] = [console.log, console.error];
  console.log = console.error = (...args: unknown[]) => void lines.push(args.map(String).join(" "));
  try {
    const t = setup();
    for (const ticker of ["MSFT", "KO", "ZZZZ"]) await t.restore({ order_number: ORDER, ticker });
  } finally {
    [console.log, console.error] = [log, error];
  }
  assertEquals(lines.some((l) => l.includes("Deep Dive payment moved")), true);
  assertEquals(lines.some((l) => l.includes("5678")), false);
});

Deno.test("purchase: the period Google was told must be the one in the request", async () => {
  const t = setup({ ...paid, profileId: "MSFT|2025-FY" });
  const send = (period?: unknown) => t.send({ ticker: "MSFT", period, purchase_token: "tok" });
  assertEquals(await send("2024-FY"), [409, "purchase_mismatch"]);
  assertEquals(await send(), [409, "purchase_mismatch"]);
  assertEquals(await send("2025"), [422, "validation_failed"]);
  assertEquals(t.saved.length, 0);
  assertEquals(await send("2025-fy"), [200, "paid"]);
  assertEquals([t.saved[0].ticker, t.saved[0].period], ["MSFT", "2025-FY"]);
  // An app without periods.
  const plain = setup();
  assertEquals(await plain.send({ ticker: "MSFT", period: "2025-FY", purchase_token: "tok" }), [
    409,
    "purchase_mismatch",
  ]);
  assertEquals(await plain.send(), [200, "paid"]);
  assertEquals(plain.saved[0].period, undefined);
  assertEquals(await setup({ ...paid, profileId: "MSFT|soon" }).send(), [409, "purchase_mismatch"]);
});

Deno.test("offer: the period is passed on, a malformed one is 422", async () => {
  const t = setup();
  assertEquals(await t.look("MSFT", "period=2025-FY"), [200, { ...preview, period: "2025-FY" }]);
  assertEquals((await t.look("MSFT", "period=2025"))[0], 422);
});

Deno.test("purchase: a second one for what the person has, or for what is not sold, is neither kept nor confirmed", async () => {
  const t = setup();
  t.state.refused = "You already have this Deep Dive.";
  assertEquals(await t.send(), [409, "already_paid"]);
  // Two phones at the same moment: only the store sees it.
  t.state.refused = undefined;
  t.state.second = true;
  assertEquals(await t.send(), [409, "already_paid"]);
  assertEquals([t.saved.length, t.state.consumed], [0, 0]);
  // The one that is kept already is not a second one, however often it is sent.
  t.state.second = false;
  assertEquals(await t.send(), [200, "paid"]);
  t.state.refused = "You already have this Deep Dive.";
  assertEquals(await t.send(), [200, "paid"]);
});

Deno.test("purchase: one that never reached us goes to the ID that has the token, once", async () => {
  const t = setup();
  assertEquals(await t.send(undefined, "u2"), [200, "paid"]);
  assertEquals([t.saved.map((p) => p.userId), t.state.consumed], [["u2"], 1]);
  assertEquals(await t.send(undefined, "u3"), [409, "purchase_mismatch"]);
  assertEquals(await t.send(undefined, "u1"), [409, "purchase_mismatch"]);
  assertEquals(t.saved.length, 1);
});

Deno.test("purchase: the ID it was moved to can confirm it at Google, also after sales were switched off", async () => {
  const t = setup();
  t.state.owner = "u2";
  assertEquals(await t.send(undefined, "u3"), [409, "purchase_mismatch"]);
  assertEquals(t.state.consumed, 0);
  t.state.open = false;
  assertEquals(await t.send(undefined, "u2"), [200, "paid"]);
  assertEquals([t.saved.length, t.state.consumed], [0, 1]);
});

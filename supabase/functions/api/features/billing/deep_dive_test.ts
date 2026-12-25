import { assertEquals } from "jsr:@std/assert@1.0.13";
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
  tests: { on: 1, unknown: 0 },
  currency: "USD",
  sales: 331.8e9,
  profit_per_100: 40,
  sales_before: { years: 10, value: 91.2e9 },
};

function setup(found: PlayPurchase | undefined | Error = paid) {
  const saved: Purchase[] = [];
  const state = { consumed: 0, consumeFails: false, open: true, owner: "" };
  const deps: DeepDivePurchaseDeps = {
    limit: noLimit,
    open: () => state.open,
    play: () => ({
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
        const known = saved.some((s) => s.tokenHash === p.tokenHash);
        if (!known) saved.push(p);
        return Promise.resolve(known ? "known" : "saved");
      },
      findUnused: () => Promise.resolve(undefined),
      createPaidJob: () => Promise.resolve(undefined),
      findPaidJob: () => Promise.resolve(undefined),
    }),
    preview: (ticker) => {
      if (ticker === "DOWN") return Promise.reject(new SecError(0));
      return Promise.resolve(ticker === "MSFT" ? preview : undefined);
    },
  };
  const send = async (body: unknown = { ticker: "msft", purchase_token: "tok" }, userId = "u1") => {
    const path = "/v1/purchases/deep-dive";
    const req = new Request(`http://x${path}`, { method: "POST", body: JSON.stringify(body) });
    const ctx = { req, path, params: {}, auth: { userId } } as unknown as RouteContext;
    const res = await deepDivePurchaseRoutes(deps)[0].handler(ctx);
    const answer = await res.json();
    return [res.status, answer.error ?? answer.data.status];
  };
  const look = async (ticker: string) => {
    const ctx = { req: new Request("http://x/"), params: { ticker }, auth: { userId: "u1" } };
    const res = await deepDivePurchaseRoutes(deps)[1].handler(ctx as unknown as RouteContext);
    const answer = await res.json();
    return [res.status, answer.error ?? answer.data];
  };
  return { state, saved, send, look };
}

Deno.test("purchase: checked at Google, stored once, confirmed, token not kept", async () => {
  const t = setup();
  assertEquals(await t.send(), [200, "paid"]);
  assertEquals(await t.send(), [200, "paid"]);
  assertEquals([t.saved.length, t.saved[0].ticker, t.state.consumed], [1, "MSFT", 2]);
  assertEquals(JSON.stringify(t.saved).includes('"tok"'), false);
});

Deno.test("purchase: another person's, another company's, canceled and unknown payments give nothing", async () => {
  assertEquals(await setup().send(undefined, "u2"), [409, "purchase_mismatch"]);
  assertEquals(await setup().send({ ticker: "NVDA", purchase_token: "tok" }), [409, "purchase_mismatch"]);
  assertEquals(await setup({ ...paid, accountId: undefined }).send(), [409, "purchase_mismatch"]);
  assertEquals(await setup({ ...paid, state: "canceled" }).send(), [402, "purchase_not_valid"]);
  const unknown = setup({ ...paid, state: "canceled" });
  await unknown.send();
  assertEquals([unknown.saved.length, unknown.state.consumed], [0, 0]);
  const taken = setup();
  taken.state.owner = "u9";
  assertEquals(await taken.send(), [409, "purchase_mismatch"]);
  assertEquals(taken.state.consumed, 0);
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
  assertEquals((await t.look("not a ticker"))[0], 422);
  t.state.open = false;
  assertEquals(await t.look("MSFT"), [503, "sales_closed"]);
});

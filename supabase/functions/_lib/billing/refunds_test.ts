import { assertEquals, assertRejects } from "jsr:@std/assert@1.0.13";
import { type PlayRefunds, playStore, type VoidedPurchase } from "./play.ts";
import { checkRefundsQuietly, type RefundDeps } from "./refunds.ts";

const google = (pages: Array<[number, unknown]>, seen: string[] = []) =>
  playStore("com.x", { get: () => Promise.resolve("t") }, (url) => {
    seen.push(url.split("/v3/")[1]);
    const [status, body] = pages[Math.min(seen.length, pages.length) - 1];
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });

Deno.test("refunds at Google: every page is read, an empty list is no refund", async () => {
  const seen: string[] = [];
  const found = await google([
    [200, {
      voidedPurchases: [{ purchaseToken: "a", orderId: "GPA.1", voidedReason: 1, voidedSource: 0 }],
      tokenPagination: { nextPageToken: "p/2" },
    }],
    [200, { voidedPurchases: [{ purchaseToken: "b" }, {}] }],
  ], seen).voided();
  assertEquals(found, [
    { token: "a", orderId: "GPA.1" },
    { token: "b", orderId: undefined },
    { token: undefined, orderId: undefined },
  ]);
  assertEquals(seen, [
    "applications/com.x/purchases/voidedpurchases",
    "applications/com.x/purchases/voidedpurchases?token=p%2F2",
  ]);
  assertEquals(await google([[200, {}]]).voided(), []);
  await assertRejects(() => google([[403, {}]]).voided());
  // A list that never ends is cut off.
  const endless: string[] = [];
  await google([[200, { tokenPagination: { nextPageToken: "again" } }]], endless).voided();
  assertEquals(endless.length, 20);
});

function setup(play: PlayRefunds | undefined, open = true) {
  const days = new Set<string>();
  const marked: VoidedPurchase[][] = [];
  const alarms: string[] = [];
  const state = { now: new Date("2026-12-28T06:00:00Z") };
  const deps: RefundDeps = {
    open: () => open,
    play: () => play,
    claimDay: (now) => {
      const day = now.toISOString().slice(0, 10);
      const first = !days.has(day);
      days.add(day);
      return Promise.resolve(first);
    },
    mark: (voided) => {
      marked.push(voided);
      return Promise.resolve(voided.length);
    },
    alarm: (problem) => {
      alarms.push(problem.key);
      return Promise.reject(new Error("no signal"));
    },
    now: () => state.now,
  };
  return { deps, marked, days, state, alarms };
}

Deno.test("the timer reads refunds once a day, only while sales are on and the Play key is set", async () => {
  const seen: string[] = [];
  const t = setup(google([[200, { voidedPurchases: [{ purchaseToken: "a" }] }]], seen));
  await checkRefundsQuietly(t.deps);
  await checkRefundsQuietly(t.deps);
  assertEquals([seen.length, t.marked.length], [1, 1]);
  t.state.now = new Date("2026-12-29T06:00:00Z");
  await checkRefundsQuietly(t.deps);
  assertEquals([seen.length, t.marked.length], [2, 2]);

  for (const off of [setup(undefined), setup(google([[200, {}]]), false)]) {
    await checkRefundsQuietly(off.deps);
    assertEquals([off.days.size, off.marked.length], [0, 0]);
  }
});

Deno.test("a failure at Google marks nothing and never reaches the timer", async () => {
  const refused = setup(google([[500, {}]]));
  await checkRefundsQuietly(refused.deps);
  assertEquals(refused.marked.length, 0);
  // The owner is told, and an alarm that cannot be sent stops nothing either.
  assertEquals(refused.alarms, ["refunds:2026-12-28"]);
  // The day could not be claimed: no alarm, because every timer call would send it again.
  const locked = setup(google([[200, {}]]));
  locked.deps.claimDay = () => Promise.reject(new Error("database"));
  await checkRefundsQuietly(locked.deps);
  assertEquals(locked.alarms, []);
  const down = setup({ voided: () => Promise.reject(new Error("net")) });
  await checkRefundsQuietly(down.deps);
  assertEquals(down.marked.length, 0);
});

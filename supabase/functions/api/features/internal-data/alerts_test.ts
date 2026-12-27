// Alert evaluators: kill switch, contrarian, freshness, earnings preview, cross-name, weekly digest.
// Each test covers the happy path, inbox rows while push is disabled, a rerun (no duplicates) and paging.
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { deliverAlert } from "../../../_lib/evaluators/alerts.ts";
import type { EmailSender, PushSender } from "../../../_lib/evaluators/push_port.ts";
import { addUser, earnings, post, price, recordingPush, rule, setup, snapshot } from "./test_support.ts";

const KS = "/internal/notifications/kill-switch/evaluate";

Deno.test("kill switch: inbox row with push disabled, rerun adds nothing", async () => {
  const { store } = setup();
  addUser(store, "u1", { device: true });
  store.rules.push(rule("r1", "u1", "AAPL"));
  store.prices.push(price("AAPL", 90));
  const res = await post(KS, { as_of: "2026-11-20" });
  assertEquals(res.status, 200);
  assertEquals([res.body.evaluated, res.body.matched, res.body.attempted, res.body.delivered], [1, 1, 0, 0]);
  assertEquals(res.body.trigger_key, "daily:2026-11-20");
  assertEquals(res.body.next_cursor, null);
  assertEquals(store.alerts.length, 1);
  assertEquals(store.alerts[0].notificationType, "kill_switch");
  assertEquals(store.alerts[0].deliveryState, "not_sent");

  const again = await post(KS, { as_of: "2026-11-20" });
  assertEquals([again.body.evaluated, again.body.matched, again.body.skipped], [0, 0, 1]);
  assertEquals(store.alerts.length, 1);
  assertEquals(store.evaluations.length, 1);
});

Deno.test("delivery state says what happened to the push, and the inbox row is always written", async () => {
  // [device tokens the user has, how many of them the provider fails, expected]
  const cases: Array<[number, number, string]> = [
    [0, 0, "not_sent"],
    [2, 0, "sent"],
    [2, 1, "partial_failure"],
    [2, 2, "failed"],
  ];
  for (const [devices, failed, expected] of cases) {
    const push: PushSender = {
      mode: "test",
      send: (targets) =>
        Promise.resolve({
          attempted: targets.length,
          delivered: targets.length - failed,
          failed,
          skipped: 0,
          invalidTargets: [],
        }),
    };
    const { store } = setup({ push });
    addUser(store, "u1");
    for (let i = 0; i < devices; i++) {
      store.devices.push({ userId: "u1", installationId: `inst-${i}`, deviceToken: `tok-${i}` });
    }
    store.rules.push(rule("r1", "u1", "AAPL"));
    store.prices.push(price("AAPL", 90));
    const res = await post(KS, { as_of: "2026-11-20" });
    assertEquals([res.body.matched, res.body.attempted, res.body.failed], [1, devices, failed]);
    assertEquals(store.alerts.map((a) => a.deliveryState), [expected]);
  }
});

Deno.test("kill switch: alerts once per episode, and again after the condition clears", async () => {
  let now = new Date("2026-11-20T15:00:00.000Z");
  const { store } = setup({ now: () => now });
  addUser(store, "u1");
  store.rules.push(rule("r1", "u1", "AAPL"));
  store.prices.push(price("AAPL", 90));
  await post(KS, { as_of: "2026-11-20" });
  assertEquals(store.alerts.length, 1);
  assertEquals(store.alerts[0].title, "AAPL: warning line crossed");
  assertEquals(store.alerts[0].body, "The AAPL share price moved 10.0% since your Deep Dive.");
  assertEquals(store.alerts[0].reasonText, "The price moved 10.0%, past the warning line of 5.0%.");

  // Still met on the next day: no new alert, and no new row (D-1).
  now = new Date("2026-11-23T15:00:00.000Z");
  const still = await post(KS, { as_of: "2026-11-23" });
  assertEquals([still.body.matched, still.body.skipped, still.body.still_met], [0, 0, 1]);
  assertEquals(store.alerts.length, 1);
  assertEquals(store.evaluations.map((e) => e.outcome), ["matched"]);

  // The price recovers, then falls again: a new episode alerts again.
  now = new Date("2026-11-24T15:00:00.000Z");
  store.prices.push(price("AAPL", 99, "2026-11-24"));
  assertEquals((await post(KS, { as_of: "2026-11-24" })).body.matched, 0);
  now = new Date("2026-11-25T15:00:00.000Z");
  store.prices.push(price("AAPL", 90, "2026-11-25"));
  assertEquals((await post(KS, { as_of: "2026-11-25" })).body.matched, 1);
  assertEquals(store.alerts.length, 2);
});

Deno.test("kill switch: no price means skipped, fixtures match other signal types", async () => {
  const { store } = setup();
  addUser(store, "u1");
  store.rules.push(rule("r1", "u1", "AAPL"));
  store.rules.push(rule("r2", "u1", "MSFT", { signalType: "news_sentiment", anchorPrice: undefined }));
  const res = await post(KS, {
    as_of: "2026-11-20",
    fixtures: [{ ticker: "msft", signal_type: "sentiment", reason_text: "Bad news." }],
  });
  assertEquals([res.body.evaluated, res.body.matched, res.body.skipped], [2, 1, 1]);
  assertEquals(store.alerts[0].reasonText, "Bad news.");
  // Nothing was found out about the first line, so nothing is kept (D-1).
  assertEquals(store.evaluations.map((e) => e.ruleId), ["r2"]);
});

Deno.test("kill switch: a line nobody watches is recorded once, as not watched", async () => {
  const { store } = setup();
  addUser(store, "u1");
  store.rules.push(rule("r1", "u1", "AAPL"));
  store.rules.push(rule("r2", "u1", "AAPL", { signalType: "custom", anchorPrice: undefined }));
  store.rules.push(rule("r3", "u1", "AAPL", { signalType: "sec_filing", anchorPrice: undefined }));
  store.prices.push(price("AAPL", 99));
  for (const as_of of ["2026-11-20", "2026-11-23"]) {
    const res = await post(KS, { as_of });
    assertEquals([res.body.evaluated, res.body.matched, res.body.skipped, res.body.not_watched], [
      1,
      0,
      2,
      2,
    ]);
  }
  const rows = (id: string) =>
    store.evaluations.filter((e) => e.ruleId === id).map((e) => `${e.outcome} ${e.reasonCode}`);
  assertEquals(rows("r1"), ["not_matched kill_switch_no_match", "not_matched kill_switch_no_match"]);
  assertEquals([rows("r2"), rows("r3")], [["skipped not_watched"], ["skipped not_watched"]]);
  assertEquals(
    store.evaluations.find((e) => e.ruleId === "r2")?.reasonText,
    "Thesis does not watch this warning line. Check it yourself.",
  );
  assertEquals(store.alerts.length, 0);
});

Deno.test("kill switch: an unresolved thesis on its first day gives the Deep Dive age", async () => {
  const { store } = setup();
  addUser(store, "u1");
  store.rules.push(rule("r1", "u1", "AAPL", { signalType: "thesis_state", anchorPrice: undefined }));
  // 14.08 days before 2026-11-20 12:00Z: the first day the monitor calls it unresolved.
  store.snapshots.push(
    snapshot("u1", "AAPL", { state: "unresolved", lastDeepDiveAt: "2026-11-06T10:00:00.000Z" }),
  );
  const res = await post(KS, { as_of: "2026-11-20" });
  assertEquals(res.body.matched, 1);
  assertEquals(store.alerts[0].reasonText, "Your Deep Dive is 14 days old.");
});

Deno.test("kill switch: pages by user with next_cursor", async () => {
  const { store } = setup();
  for (const id of ["u1", "u2", "u3"]) {
    addUser(store, id);
    store.rules.push(rule(`r-${id}`, id, "AAPL"));
  }
  store.prices.push(price("AAPL", 90));
  const p1 = await post(KS, { as_of: "2026-11-20", limit: 2 });
  assertEquals(p1.body.evaluated, 2);
  assertEquals(p1.body.next_cursor, "u2");
  const p2 = await post(KS, { as_of: "2026-11-20", limit: 2, cursor: "u2" });
  assertEquals(p2.body.evaluated, 1);
  assertEquals(p2.body.next_cursor, null);
  assertEquals(store.alerts.length, 3);
});

Deno.test("kill switch: push sender is used when wired", async () => {
  const push = recordingPush();
  const { store } = setup({ push });
  addUser(store, "u1", { device: true });
  store.rules.push(rule("r1", "u1", "AAPL"));
  store.prices.push(price("AAPL", 90));
  const res = await post(KS, { as_of: "2026-11-20" });
  assertEquals([res.body.attempted, res.body.delivered], [1, 1]);
  assertEquals(push.sent.length, 1);
  await post(KS, { as_of: "2026-11-20" });
  assertEquals(push.sent.length, 1);
});

Deno.test("contrarian: fires once per anchor, deactivates it, expires old anchors", async () => {
  const { store } = setup();
  addUser(store, "u1");
  const anchor = {
    userId: "u1",
    signalValue: "positive" as const,
    anchorPrice: 100,
    anchoredAt: "2026-11-01T00:00:00Z",
    isActive: true,
  };
  store.anchors.push({ ...anchor, id: "a1", ticker: "AAPL", expiresAt: "2026-12-31T00:00:00Z" });
  store.anchors.push({ ...anchor, id: "a2", ticker: "MSFT", expiresAt: "2026-11-01T00:00:00Z" });
  store.prices.push(price("AAPL", 94));
  const url = "/internal/notifications/contrarian/evaluate";
  const res = await post(url, { as_of: "2026-11-20" });
  assertEquals([res.body.fired, res.body.expired_count], [1, 1]);
  assertEquals(store.alerts.length, 1);
  assertEquals(store.anchors.every((a) => !a.isActive), true);
  const again = await post(url, { as_of: "2026-11-20" });
  assertEquals(again.body.fired, 0);
  assertEquals(store.alerts.length, 1);
});

Deno.test("freshness decay: stale names only, once per state, empty user_ids means everyone", async () => {
  const { store } = setup();
  addUser(store, "u1");
  addUser(store, "u2");
  addUser(store, "u3");
  store.snapshots.push(
    snapshot("u1", "AAPL", {
      freshnessState: "stale",
      freshnessScore: 0.3,
      lastDeepDiveAt: "2026-10-01T12:00:00.000Z",
    }),
  );
  store.snapshots.push(snapshot("u1", "MSFT", { freshnessState: "triggered", freshnessScore: 0.2 }));
  // A fired kill switch has its own alert, so a user with only a triggered name gets no freshness alert.
  store.snapshots.push(snapshot("u3", "TSLA", { freshnessState: "triggered", freshnessScore: 0.2 }));
  const url = "/internal/notifications/freshness-decay";
  // Nothing published since the Deep Dive: a new one would say the same (D-6).
  store.companyDates.set("AAPL", { newestReportAt: "2026-07-31T20:00:00.000Z", resultsDates: [] });
  assertEquals((await post(url, { as_of: "2026-11-19" })).body.fired, 0);
  store.companyDates.set("AAPL", { newestReportAt: "2026-10-30T20:00:00.000Z", resultsDates: [] });
  const res = await post(url, { as_of: "2026-11-20", user_ids: [] });
  assertEquals([res.body.evaluated, res.body.fired], [3, 1]);
  assertEquals(store.alerts[0].context.ticker, "AAPL");
  assertEquals(store.alerts[0].title, "Your AAPL Deep Dive is 50 days old");
  assertEquals(store.alerts[0].body, "Get a new Deep Dive to bring it up to date.");
  const again = await post(url, { as_of: "2026-11-20" });
  assertEquals(again.body.fired, 0);
  // The next days, with the same state and the same Deep Dive: no reminder.
  assertEquals((await post(url, { as_of: "2026-11-21" })).body.fired, 0);
  assertEquals((await post(url, { as_of: "2026-11-25" })).body.fired, 0);
  assertEquals(store.alerts.length, 1);
  const filtered = await post(url, { as_of: "2026-11-26", user_ids: ["u2"] });
  assertEquals(filtered.body.evaluated, 0);
});

Deno.test("earnings preview: free users plus war room fallback users, stable per session date", async () => {
  const { store } = setup();
  addUser(store, "free1", { tickers: ["AAPL"] });
  addUser(store, "pro1", { tier: "PRO", tickers: ["AAPL"] });
  addUser(store, "pro2", { tier: "PRO", tickers: ["AAPL"] });
  store.calendar.push(earnings("e1", "AAPL", "2026-11-23"));
  const url = "/internal/notifications/earnings-preview";
  const res = await post(url, { as_of: "2026-11-20", fallback_user_ids: ["pro1"], user_ids: ["pro1"] });
  assertEquals(res.status, 200);
  assertEquals(res.body.fallback_user_count, 1);
  assertEquals(store.alerts.map((a) => a.userId).sort(), ["free1", "pro1"]);
  assertEquals(store.alerts[0].context.ticker, "AAPL");
  await post(url, { as_of: "2026-11-20", user_ids: ["pro1"] });
  assertEquals(store.alerts.length, 2);
  // The old body key (user_ids) still works on its own.
  await post(url, { as_of: "2026-11-20", user_ids: ["pro2"] });
  assertEquals(store.alerts.length, 3);
});

Deno.test("earnings preview: fallback users only on the first page", async () => {
  const { store } = setup();
  addUser(store, "a", { tickers: ["AAPL"] });
  addUser(store, "b", { tickers: ["AAPL"] });
  addUser(store, "p", { tier: "PRO", tickers: ["AAPL"] });
  store.calendar.push(earnings("e1", "AAPL", "2026-11-23"));
  const url = "/internal/notifications/earnings-preview";
  const p1 = await post(url, { as_of: "2026-11-20", limit: 1, fallback_user_ids: ["p"] });
  assertEquals(p1.body.next_cursor, "a");
  const p2 = await post(url, { as_of: "2026-11-20", limit: 1, fallback_user_ids: ["p"], cursor: "a" });
  assertEquals(p2.body.next_cursor, "b");
  assertEquals(store.alerts.map((x) => x.userId).sort(), ["a", "b", "p"]);
});

Deno.test("cross-name: Pro user with the target on the watchlist gets one alert per trigger key", async () => {
  const { store } = setup();
  addUser(store, "pro", { tier: "PRO", tickers: ["NVDA"] });
  addUser(store, "free", { tickers: ["NVDA"] });
  const rel = {
    sourceTicker: "TSM",
    targetTicker: "NVDA",
    relationshipType: "supplier" as const,
    confidence: 0.9,
    state: "active" as const,
    sourceReportId: "r1",
    promptVersion: "v1",
    evidenceText: "Supplier.",
    rationale: "TSM makes NVDA chips.",
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
  };
  store.relationships.set("rel-pro", { ...rel, relationshipId: "rel-pro", userId: "pro" });
  store.relationships.set("rel-free", { ...rel, relationshipId: "rel-free", userId: "free" });
  store.relationships.set("rel-low", { ...rel, relationshipId: "rel-low", userId: "pro", confidence: 0.5 });
  const url = "/internal/notifications/cross-name/evaluate";
  const body = { as_of: "2026-11-20", fixtures: [{ source_ticker: "tsm", signal_type: "price_move_pct" }] };
  const res = await post(url, body);
  assertEquals([res.body.evaluated, res.body.matched, res.body.suppressed], [2, 1, 1]);
  assertEquals(store.alerts.length, 1);
  assertEquals(store.alerts[0].userId, "pro");
  const again = await post(url, body);
  assertEquals([again.body.matched, again.body.suppressed], [0, 2]);
  assertEquals(store.alerts.length, 1);
  assertEquals((await post(url, { ...body, confidence_threshold: 0.1 })).body.confidence_threshold, 0.7);
});

Deno.test("weekly digest: Sunday only, inbox + email per Pro user, rerun sends nothing", async () => {
  const mails: string[] = [];
  const email: EmailSender = {
    mode: "test",
    send: (targets) => {
      for (const t of targets) mails.push(t.userId);
      return Promise.resolve({ attempted: targets.length, delivered: targets.length, failed: 0, skipped: 0 });
    },
  };
  const { store } = setup({ email });
  addUser(store, "pro", { tier: "PRO", tickers: ["AAPL"] });
  addUser(store, "free", { tickers: ["AAPL"] });
  const url = "/internal/notifications/weekly-digest";
  const friday = await post(url, { digest_date: "2026-11-20" });
  assertEquals(friday.body, {
    status: "skipped",
    digest_date: "2026-11-20",
    reason: "not_weekly_digest_day",
  });

  const res = await post(url, { digest_date: "2026-11-22" });
  assertEquals(res.status, 200);
  assertEquals([res.body.email_attempted, res.body.email_delivered, res.body.attempted], [1, 1, 0]);
  assertEquals(store.alerts.length, 1);
  assertEquals(store.alerts[0].context.digest_date, "2026-11-22");
  // No device, but the email arrived.
  assertEquals(store.alerts[0].deliveryState, "sent");
  assertEquals(mails, ["pro"]);

  const again = await post(url, { digest_date: "2026-11-22" });
  assertEquals([again.body.email_attempted, again.body.already_sent], [0, 1]);
  assertEquals(store.alerts.length, 1);
  assertEquals(mails.length, 1);
});

Deno.test("weekly digest: disabled email and push still write the inbox row", async () => {
  const { store } = setup();
  addUser(store, "pro", { tier: "PRO", device: true });
  const res = await post("/internal/notifications/weekly-digest", { digest_date: "2026-11-22", limit: 1 });
  assertEquals([res.body.total_attempted, res.body.total_failed], [0, 0]);
  assertEquals(res.body.next_cursor, "pro");
  assertEquals(store.alerts.length, 1);
  assertEquals(store.alerts[0].deliveryState, "not_sent");
  assert(String(store.alerts[0].body).includes("Market pressure is not available yet."));
});

Deno.test("weekly digest: the results of the week as Today expects them, and no old market pressure", async () => {
  const { store } = setup();
  addUser(store, "pro", { tier: "PRO", tickers: ["AAPL", "KO", "MSFT"] });
  const results = (...days: string[]) => ({ resultsDates: days.map((day) => `${day}T21:00:00.000Z`) });
  // 52 weeks after 28 and 29 January 2026: the 27th and the 28th.
  store.companyDates.set("MSFT", results("2026-10-28", "2026-07-29", "2026-04-29", "2026-01-28"));
  store.companyDates.set("AAPL", results("2026-10-29", "2026-07-30", "2026-04-30", "2026-01-29"));
  store.companyDates.set("KO", results("2026-10-27", "2026-07-28", "2026-04-28", "2026-02-10"));
  const url = "/internal/notifications/weekly-digest";
  await post(url, { digest_date: "2027-01-24" });
  await post(url, { digest_date: "2027-01-17" });
  assertEquals(store.alerts.map((a) => a.body), [
    "Market pressure is not available yet. You follow 3 companies. 2 companies are expected to show their results in the next 7 days.",
    "Market pressure is not available yet. You follow 3 companies. Thesis knows of no results day for them in the next 7 days.",
  ]);
});

Deno.test("an alert is stored before it is sent, so two runs at once tell a person once", async () => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => release = resolve);
  let sent = 0;
  const push: PushSender = {
    mode: "test",
    send: async (targets) => {
      sent += 1;
      await gate;
      return { attempted: targets.length, delivered: 1, failed: 0, skipped: 0, invalidTargets: [] };
    },
  };
  const { store, deps } = setup({ push });
  const input = {
    alertId: "one",
    userId: "u1",
    targets: [{ userId: "u1", installationId: "i", deviceToken: "t" }],
    notificationType: "filing_change" as const,
    route: "names" as const,
    title: "KO: Company news (8-K)",
    body: "Coca-Cola has published something new.",
    reasonCode: "new_filing",
    reasonText: "You follow it.",
    pushData: {},
    ledgerData: {},
  };
  const both = [deliverAlert(deps, input), deliverAlert(deps, input)];
  await new Promise((resolve) => setTimeout(resolve, 5));
  // On its way. A run that is cut off here leaves it as failed.
  assertEquals([sent, store.alerts.map((a) => a.deliveryState)], [1, ["failed"]]);
  release();
  assertEquals((await Promise.all(both)).map((r) => r.duplicate), [false, true]);
  assertEquals([sent, store.alerts.map((a) => a.deliveryState)], [1, ["sent"]]);

  // A sender that breaks down counts as a failed push.
  deps.push = { mode: "test", send: () => Promise.reject(new Error("net")) };
  const broken = await deliverAlert(deps, { ...input, alertId: "two" });
  assertEquals([broken.push.failed, store.alerts[1].deliveryState], [1, "failed"]);
});

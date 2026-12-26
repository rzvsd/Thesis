// Behaviour from apps/product-api/tests/m3-feedback.test.ts.
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { call, memoryDeps, OTHER_USER, USER } from "../../../_lib/research/testing.ts";
import type { UserFeedbackQueueRecord } from "../../../_lib/research/types.ts";
import {
  APP_MESSAGES_PER_HOUR,
  appFeedbackHandler,
  reportFeedbackHandler,
  subscriptionFeedbackHandler,
} from "./feedback.ts";

function deps() {
  const d = memoryDeps();
  d.store.reports.push({
    id: "rep-1",
    jobId: "job-1",
    type: "deep_dive",
    ticker: "aapl",
    schemaVersion: "2.0.0",
    artifactKey: "k",
    createdAt: "2026-11-01T00:00:00.000Z",
  });
  d.store.reportAccess.add(`${USER}:rep-1`);
  return d;
}

Deno.test("report feedback is queued with 202", async () => {
  const d = deps();
  const res = await call(reportFeedbackHandler(d), {
    method: "POST",
    path: "/v1/feedback/report",
    body: { report_id: "rep-1", code: "stale", source_surface: "report_detail", message: "  old data  " },
  });
  assertEquals(res.status, 202);
  assertEquals(res.body.data.status, "queued_for_review");
  assertEquals(res.body.data.triage_status, "new");
  assertEquals(res.body.data.route_status, "pending");
  const row = d.store.feedback[0];
  assertEquals(row.ticker, "AAPL");
  assertEquals(row.message, "old data");
  assertEquals(row.severity, "normal");
  assertEquals(row.userTier, "FREE");
  assertEquals(row.metadata.report_type, "deep_dive");
});

Deno.test("report feedback 422s and 404s", async () => {
  const d = deps();
  const h = reportFeedbackHandler(d);
  const cases: Array<[Record<string, unknown>, string]> = [
    [{ code: "stale", source_surface: "x" }, "report_id is required."],
    [
      { report_id: "rep-1", code: "meh", source_surface: "x" },
      "code must be one of: useful, confusing, generic, stale, bug_report, would_pay_yes, " +
      "would_pay_maybe, would_pay_no.",
    ],
    [
      { report_id: "rep-1", code: "stale", source_surface: "x".repeat(101) },
      "source_surface is required and must be at most 100 characters.",
    ],
    [
      { report_id: "rep-1", code: "stale", source_surface: "x", severity: "urgent" },
      "severity must be one of: normal, high, blocker.",
    ],
    [
      { report_id: "rep-1", code: "stale", source_surface: "x", message: "m".repeat(2001) },
      "message must be at most 2000 characters.",
    ],
  ];
  for (const [body, message] of cases) {
    const res = await call(h, { method: "POST", path: "/v1/feedback/report", body });
    assertEquals(res.status, 422);
    assertEquals(res.body.error_message, message);
  }
  const unknown = await call(h, {
    method: "POST",
    path: "/v1/feedback/report",
    body: { report_id: "nope", code: "stale", source_surface: "x" },
  });
  assertEquals(unknown.status, 404);
  assertEquals(unknown.body.error, "report_not_found");
  const foreign = await call(h, {
    method: "POST",
    path: "/v1/feedback/report",
    body: { report_id: "rep-1", code: "stale", source_surface: "x" },
    userId: OTHER_USER,
  });
  assertEquals(foreign.status, 404);
});

Deno.test("subscription feedback is queued with 202 and validates its code", async () => {
  const d = deps();
  d.store.tiers.set(USER, "PRO");
  const h = subscriptionFeedbackHandler(d);
  const ok = await call(h, {
    method: "POST",
    path: "/v1/feedback/subscription",
    body: { code: "cancel_price", source_surface: "paywall", severity: "high" },
  });
  assertEquals(ok.status, 202);
  assertEquals(d.store.feedback[0].feedbackType, "subscription");
  assertEquals(d.store.feedback[0].userTier, "PRO");
  const bad = await call(h, { method: "POST", path: "/v1/feedback/subscription", body: { code: "stale" } });
  assertEquals(bad.status, 422);
});

Deno.test("a message from Report a problem is stored with the app and Android version", async () => {
  const d = deps();
  const res = await call(appFeedbackHandler(d, () => new Date("2026-12-26T10:00:00.000Z")), {
    method: "POST",
    path: "/v1/feedback/app",
    body: {
      message: "  The chart is empty for KO.  ",
      app_version: "1.0.0 (1012)",
      os_version: "Android 16",
    },
  });
  assertEquals(res.status, 202);
  assertEquals(res.body.data.status, "queued_for_review");
  const row = d.store.feedback[0];
  assertEquals(row.feedbackType, "app");
  assertEquals(row.code, "message");
  assertEquals(row.message, "The chart is empty for KO.");
  assertEquals(row.sourceSurface, "settings");
  assertEquals(row.routeStatus, "not_applicable");
  assertEquals(row.reportId, undefined);
  assertEquals(row.metadata.app_version, "1.0.0 (1012)");
  assertEquals(row.metadata.os_version, "Android 16");
  assertEquals(row.createdAt, "2026-12-26T10:00:00.000Z");
  // The action log says that a message came, never what it said.
  const logged = d.store.audit.find((e) => e.eventType === "feedback.app_submitted");
  assertEquals(logged?.userId, USER);
  assertEquals(JSON.stringify(logged?.payload).includes("chart"), false);
});

Deno.test("a message needs words, and odd version labels are left out", async () => {
  const d = deps();
  const h = appFeedbackHandler(d);
  for (const body of [{}, { message: "   " }, { message: 7 }, { message: "m".repeat(2001) }]) {
    const res = await call(h, { method: "POST", path: "/v1/feedback/app", body });
    assertEquals(res.status, 422);
    assertEquals(res.body.error_message, "message is required and must be at most 2000 characters.");
  }
  const long = await call(h, {
    method: "POST",
    path: "/v1/feedback/app",
    body: { message: "hello", source_surface: "x".repeat(101) },
  });
  assertEquals(long.status, 422);
  assertEquals(d.store.feedback.length, 0);

  const ok = await call(h, {
    method: "POST",
    path: "/v1/feedback/app",
    body: { message: "hello", source_surface: 5, app_version: "<script>", os_version: "x".repeat(41) },
  });
  assertEquals(ok.status, 202);
  assertEquals(d.store.feedback[0].sourceSurface, "settings");
  assertEquals("app_version" in d.store.feedback[0].metadata, false);
  assertEquals("os_version" in d.store.feedback[0].metadata, false);
});

Deno.test("one person can send only a few messages an hour", async () => {
  const d = deps();
  let now = new Date("2026-12-26T10:00:00.000Z");
  const h = appFeedbackHandler(d, () => now);
  const send = (userId?: string) =>
    call(h, { method: "POST", path: "/v1/feedback/app", body: { message: "again" }, userId });
  for (let i = 0; i < APP_MESSAGES_PER_HOUR; i++) assertEquals((await send()).status, 202);
  const blocked = await send();
  assertEquals(blocked.status, 429);
  assertEquals(blocked.body.error, "rate_limited");
  // Someone else is not held back, and the hour passes.
  assertEquals((await send(OTHER_USER)).status, 202);
  now = new Date("2026-12-26T11:00:01.000Z");
  assertEquals((await send()).status, 202);
});

Deno.test("messages sent at the same moment cannot pass the hourly limit together", async () => {
  const d = deps();
  const h = appFeedbackHandler(d, () => new Date("2026-12-26T10:00:00.000Z"));
  const answers = await Promise.all(
    Array.from(
      { length: 12 },
      () => call(h, { method: "POST", path: "/v1/feedback/app", body: { message: "x" } }),
    ),
  );
  assertEquals(answers.filter((a) => a.status === 202).length, APP_MESSAGES_PER_HOUR);
  assertEquals(answers.filter((a) => a.status === 429).length, 12 - APP_MESSAGES_PER_HOUR);
  assertEquals(d.store.feedback.length, APP_MESSAGES_PER_HOUR);
});

Deno.test("would you pay: the answer is kept once per person and report, and nobody has to triage it", async () => {
  const d = deps();
  const answers = new Map<string, UserFeedbackQueueRecord>();
  const h = reportFeedbackHandler(d, (a) => Promise.resolve(void answers.set(a.id, a)));
  const ids: string[] = [];
  for (const code of ["would_pay_yes", "would_pay_maybe", "would_pay_no"]) {
    const res = await call(h, {
      method: "POST",
      path: "/v1/feedback/report",
      body: { report_id: "rep-1", ticker: "AAPL", code, source_surface: "deep_dive_end" },
    });
    assertEquals([res.status, res.body.data.status], [202, "queued_for_review"]);
    ids.push(res.body.data.feedback_id);
  }
  assertEquals([new Set(ids).size, answers.size, d.store.feedback.length], [1, 1, 0]);
  const last = answers.get(ids[0])!;
  assertEquals([last.code, last.triageStatus, last.routeStatus], [
    "would_pay_no",
    "resolved",
    "not_applicable",
  ]);
});

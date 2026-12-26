import { assertNewWords } from "../../testing/old_words.ts";
import { assertEquals } from "jsr:@std/assert@1.0.13";
import {
  dispatchFilingChangeAlerts,
  filingAlertEmailText,
  findPriorDeepDive,
  noopNotifier,
} from "./filing-alerts.ts";
import { FakeEffectsStore } from "./testing/fake_store.ts";
import { deepDiveFixture } from "./testing/report_fixture.ts";
import type { ReportRecord } from "../types.ts";
import type { AnalysisReport } from "../types.ts";
import type { FilingAlertNotifier } from "./types.ts";

const prior: ReportRecord = {
  id: "rpt_0",
  jobId: "job_0",
  type: "deep_dive",
  ticker: "AAPL",
  schemaVersion: "2.0",
  artifactKey: "reports/rpt_0.json",
  fingerprint: "AAPL|2.0|2026Q2",
  createdAt: "2026-08-01T00:00:00.000Z",
  isCurrent: true,
};

const report = deepDiveFixture({
  signal: { value: "negative" },
  filing_intelligence: {
    latest_filing: { form: "10-Q", accession_number: "0000320193-26-000100" },
    top_changes: [" Revenue fell ", "", "Buyback paused", "Debt up", "Fourth"],
    memo: { what_changed: "ignored" },
  },
});

function depsFor(store: FakeEffectsStore, notifier: FilingAlertNotifier = noopNotifier) {
  return {
    store,
    notifier,
    readReport: () => Promise.resolve(deepDiveFixture({ signal: { value: "positive" } }) as AnalysisReport),
    now: () => new Date("2026-11-20T13:00:00.000Z"),
  };
}

Deno.test("findPriorDeepDive only looks for deep dives with a ticker", async () => {
  const store = new FakeEffectsStore();
  store.priorReport = prior;
  assertEquals(await findPriorDeepDive(store, report), prior);
  assertEquals(await findPriorDeepDive(store, deepDiveFixture({ ticker: undefined })), undefined);
});

Deno.test("noopNotifier: every follower gets an inbox row marked not_sent, with or without a device", async () => {
  const store = new FakeEffectsStore();
  store.watchlists.set("u1", ["AAPL"]);
  store.watchlists.set("u2", ["aapl "]);
  store.watchlists.set("u3", ["MSFT"]);
  store.pushTargets = [{ userId: "u1", installationId: "i1", deviceToken: "t1" }];
  await dispatchFilingChangeAlerts(depsFor(store), { report, prior });

  assertEquals(store.alerts.length, 2);
  const [first, second] = store.alerts;
  assertEquals(first.userId, "u1");
  assertEquals(first.deliveryState, "not_sent");
  assertEquals(second.userId, "u2");
  assertEquals(second.deliveryState, "not_sent");
  assertEquals(first.title, "AAPL published its quarterly report (10-Q)");
  assertNewWords([first.title, first.body, first.reasonText], "New report alert");
  assertEquals(first.body, "4 things changed since the last Deep Dive (Q3 FY26).");
  assertEquals(
    first.detailBody,
    "- Revenue fell\n- Buyback paused\n- Debt up\n- The last Deep Dive was positive about the company. This one is negative.",
  );
  assertEquals(first.context, {
    ticker: "AAPL",
    report_id: "rpt_1",
    filing_form: "10-Q",
    filing_period: "2026Q3",
    filing_accession: "0000320193-26-000100",
  });
  assertEquals(first.id.startsWith("filing_"), true);

  // Second run: the ledger id is stable, so nothing is sent or written twice.
  await dispatchFilingChangeAlerts(depsFor(store), { report, prior });
  assertEquals(store.alerts.length, 2);
});

Deno.test("dispatchFilingChangeAlerts respects disabled preference and sends email/push payloads", async () => {
  const store = new FakeEffectsStore();
  store.watchlists.set("u1", ["AAPL"]);
  store.watchlists.set("u2", ["AAPL"]);
  store.preferences.set("u2", [{ type: "filing_change", enabled: false }]);
  store.tiers.set("u1", "PRO");
  store.emailTargets = [{ userId: "u1", email: "x@example.com" }];
  store.pushTargets = [{ userId: "u1", installationId: "i1", deviceToken: "t1" }];
  const sent: string[] = [];
  const notifier: FilingAlertNotifier = {
    sendPush: (targets, payload) => {
      sent.push(`push:${payload.data.reason_code}`);
      return Promise.resolve({ delivered: 1, failed: 0, invalidTargets: targets });
    },
    sendEmail: (_targets, payload) => {
      sent.push(`email:${payload.headers?.["List-Unsubscribe"]}`);
      return Promise.resolve({ delivered: 1, failed: 0 });
    },
    emailUnsubscribeUrl: (userId) => `https://api.example/unsub?u=${userId}`,
  };
  await dispatchFilingChangeAlerts(depsFor(store, notifier), { report, prior });
  assertEquals(sent, ["push:new_filing", "email:<https://api.example/unsub?u=u1>"]);
  assertEquals(store.invalidatedDevices, ["u1:i1"]);
  assertEquals(store.alerts.map((alert) => [alert.userId, alert.deliveryState]), [["u1", "sent"]]);
});

Deno.test("filing alert delivery state counts push and email together", async () => {
  // [push delivered, push failed, email delivered, email failed, expected]
  const cases: Array<[number, number, number, number, string]> = [
    [1, 0, 0, 0, "sent"],
    [1, 0, 0, 1, "partial_failure"],
    [0, 1, 1, 0, "partial_failure"],
    [0, 1, 0, 1, "failed"],
    [0, 0, 0, 0, "not_sent"],
  ];
  for (const [pushOk, pushBad, mailOk, mailBad, expected] of cases) {
    const store = new FakeEffectsStore();
    store.watchlists.set("u1", ["AAPL"]);
    store.emailTargets = [{ userId: "u1", email: "x@example.com" }];
    store.pushTargets = [{ userId: "u1", installationId: "i1", deviceToken: "t1" }];
    const notifier: FilingAlertNotifier = {
      sendPush: () => Promise.resolve({ delivered: pushOk, failed: pushBad, invalidTargets: [] }),
      sendEmail: () => Promise.resolve({ delivered: mailOk, failed: mailBad }),
    };
    await dispatchFilingChangeAlerts(depsFor(store, notifier), { report, prior });
    assertEquals(store.alerts.map((alert) => alert.deliveryState), [expected]);
  }
});

Deno.test("dispatchFilingChangeAlerts skips same or older periods and never throws", async () => {
  const store = new FakeEffectsStore();
  store.watchlists.set("u1", ["AAPL"]);
  await dispatchFilingChangeAlerts(depsFor(store), {
    report: deepDiveFixture({ historical_context: { latest_period: "2026Q2" } }),
    prior,
  });
  await dispatchFilingChangeAlerts(depsFor(store), { report, prior: undefined });
  await dispatchFilingChangeAlerts(depsFor(store), {
    report,
    prior: { ...prior, fingerprint: "AAPL|2.0|LATEST_UNKNOWN" },
  });
  // The fourth quarter stands in the same report as the year.
  await dispatchFilingChangeAlerts(depsFor(store), {
    report: deepDiveFixture({ historical_context: { latest_period: "2025-Q4" } }),
    prior: { ...prior, fingerprint: "AAPL|2.1|2025-FY" },
  });
  assertEquals(store.alerts.length, 0);

  store.listUsersWithWatchlist = () => Promise.reject(new Error("db down"));
  await dispatchFilingChangeAlerts(depsFor(store), { report, prior });
});

Deno.test("filingAlertEmailText shows changes to PRO and the headline to FREE", () => {
  const change = {
    ticker: "AAPL",
    reportId: "r",
    form: "10-Q",
    period: "2026Q3",
    filingKey: "k",
    title: "AAPL published its quarterly report (10-Q)",
    body: "1 thing changed since the last Deep Dive (Q3 FY26).",
    changes: ["Revenue fell"],
  };
  assertEquals(filingAlertEmailText(change, undefined, true).includes("- Revenue fell"), true);
  const free = filingAlertEmailText(change, "https://u", false);
  assertEquals(free.includes("Open Thesis to see what changed."), true);
  assertEquals(free.endsWith("Stop all Thesis notification emails: https://u"), true);
});

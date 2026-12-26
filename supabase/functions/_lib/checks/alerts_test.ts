import { assertEquals } from "jsr:@std/assert@1.0.13";
import { makeDeps } from "../evaluators/deps.ts";
import type { PushSender } from "../evaluators/push_port.ts";
import { MemoryEvaluatorStore } from "../evaluators/store_memory.ts";
import type { CompanySecRow } from "../sec/store.ts";
import { assertNewWords } from "../testing/old_words.ts";
import { alertChecks, seenPeriod } from "./alerts.ts";
import { check, figuresOf, memoryChecks } from "./testing.ts";

const JUNE = figuresOf("2026-06-30", "2026-07-28", { operating_margin: [45, 46] });
const SEPTEMBER = figuresOf("2026-09-30", "2026-10-28", { operating_margin: [38.2, 45] });
const MARGIN = [check("operating_margin", "above", 40)];

function setup() {
  let now = "2026-10-29T12:00:00Z";
  const evaluators = new MemoryEvaluatorStore();
  const pushed: Array<{ to: string; title: string; data: Record<string, string> }> = [];
  const push: PushSender = {
    mode: "test",
    send: (targets, payload) => {
      for (const t of targets) pushed.push({ to: t.userId, title: payload.title, data: payload.data ?? {} });
      return Promise.resolve({
        attempted: targets.length,
        delivered: targets.length,
        failed: 0,
        skipped: 0,
        invalidTargets: [],
      });
    },
  };
  for (const id of ["ana", "off"]) {
    evaluators.users.push({ id, email: `${id}@device.thesis.invalid`, verified: true });
    evaluators.devices.push({ userId: id, installationId: `i-${id}`, deviceToken: `t-${id}` });
  }
  const off = { userId: "off", type: "filing_change", enabled: false };
  evaluators.preferences.push(off as never);
  const { rows, store } = memoryChecks(() => now.slice(0, 10));
  const clock = () => new Date(now);
  const deps = { checks: store, alerts: makeDeps(evaluators, { push, now: clock }), now: clock };
  return { deps, store, rows, pushed, evaluators, off, at: (time: string) => void (now = time) };
}

Deno.test("checks alert: once, and only for a newer period than the one the person has seen", async () => {
  const t = setup();
  await t.store.save("ana", "MSFT", MARGIN, "2026-06-30");
  // The report is out, its numbers are not there yet.
  assertEquals(await alertChecks(t.deps, "MSFT", JUNE), 0);
  assertEquals(await alertChecks(t.deps, "MSFT", undefined), 0);

  assertEquals(await alertChecks(t.deps, "MSFT", SEPTEMBER), 1);
  assertEquals(await alertChecks(t.deps, "MSFT", SEPTEMBER), 0);
  assertEquals(t.pushed.map((p) => [p.to, p.title]), [["ana", "MSFT: your check does not hold"]]);
  assertEquals([t.pushed[0].data.deep_link, t.pushed[0].data.reason_code], [
    "thesis://name/MSFT",
    "checks_result",
  ]);
  const [alert] = t.evaluators.alerts;
  assertEquals([alert.notificationType, alert.reasonCode, alert.route], [
    "filing_change",
    "checks_result",
    "names",
  ]);
  assertEquals([alert.body, alert.context.ticker], ["Operating margin was 38.2%, below your 40%.", "MSFT"]);
  assertNewWords([alert.reasonText], "why the person gets it");

  // Told, but the note of it was lost: the fixed alert id still stops a second one.
  t.rows.get("ana MSFT")!.seen = "2026-06-30";
  assertEquals(await alertChecks(t.deps, "MSFT", SEPTEMBER), 0);
  assertEquals([t.pushed.length, t.rows.get("ana MSFT")!.seen], [1, "2026-09-30"]);
});

Deno.test("checks alert: saved on the newest results, so nothing is told", async () => {
  const t = setup();
  await t.store.save("ana", "MSFT", MARGIN, "2026-09-30");
  assertEquals(await alertChecks(t.deps, "MSFT", SEPTEMBER), 0);
});

Deno.test("checks alert: saved while the SEC could not be read, only results from after that day count", async () => {
  const t = setup();
  await t.store.save("ana", "MSFT", MARGIN, null);
  assertEquals(await alertChecks(t.deps, "MSFT", SEPTEMBER), 0);
  assertEquals(t.rows.get("ana MSFT")!.seen, "2026-09-30");

  t.at("2026-10-20T12:00:00Z");
  await t.store.save("ana", "MSFT", MARGIN, null);
  t.at("2026-10-29T12:00:00Z");
  assertEquals(await alertChecks(t.deps, "MSFT", SEPTEMBER), 1);
});

Deno.test("checks alert: switched off means none, and none for old results after switching it on", async () => {
  const t = setup();
  await t.store.save("off", "MSFT", MARGIN, "2026-06-30");
  assertEquals(await alertChecks(t.deps, "MSFT", SEPTEMBER), 0);
  t.at("2026-11-02T12:00:00Z");
  assertEquals(await alertChecks(t.deps, "MSFT", SEPTEMBER), 0);
  t.off.enabled = true;
  assertEquals(await alertChecks(t.deps, "MSFT", SEPTEMBER), 0);
  assertEquals(t.pushed, []);
});

Deno.test("checks: which results count as seen when a person saves", () => {
  const report = { accession: "a", form: "10-Q", title: "", accepted_at: "", period_end: null, url: "" };
  const row = { checks: JUNE, filings: [report], numbersAccession: "a" } as unknown as CompanySecRow;
  assertEquals(seenPeriod({ row, stale: false }), "2026-06-30");
  assertEquals(seenPeriod({ row, stale: true }), null);
  // A newer report is out and its numbers could not be read.
  assertEquals(seenPeriod({ row: { ...row, numbersAccession: "older" }, stale: false }), null);
  assertEquals(seenPeriod({ row: { ...row, checks: null }, stale: false }), null);
  assertEquals(seenPeriod({ stale: false }), null);
});

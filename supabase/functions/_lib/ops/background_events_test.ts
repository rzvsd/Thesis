// "Active" on the owner's page must not count what a job writes about a person (numbers.ts). This runs the real
// steps of a finished Deep Dive and fails when one of them writes a line that BACKGROUND_EVENTS does not hold.
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { applyCompletionEffects } from "../jobs/effects/apply.ts";
import { noopNotifier } from "../jobs/effects/filing-alerts.ts";
import { FakeEffectsStore } from "../jobs/effects/testing/fake_store.ts";
import { deepDiveFixture } from "../jobs/effects/testing/report_fixture.ts";
import type { EffectsDeps } from "../jobs/effects/types.ts";
import { BACKGROUND_EVENTS } from "./numbers.ts";

const base = { requestId: "req_1", route: "/internal/jobs/job_1/complete", userId: "u1" };

function deps(store: FakeEffectsStore, close: number | undefined): EffectsDeps {
  return {
    store,
    latestClose: () => Promise.resolve(close),
    notifier: noopNotifier,
    readReport: () => Promise.resolve(undefined),
    now: () => new Date("2026-12-28T13:00:00.000Z"),
  };
}

Deno.test("every line a finished Deep Dive writes about a person is a background line", async () => {
  const written = new Set<string>();
  const collect = (store: FakeEffectsStore) => {
    for (const audit of store.audits) if (audit.userId) written.add(audit.eventType);
  };

  // The full path: a follower, with a price.
  const full = new FakeEffectsStore();
  full.watchlists.set("u1", ["AAPL"]);
  full.tiers.set("u1", "PRO");
  await applyCompletionEffects(deps(full, 190), {
    ...base,
    report: deepDiveFixture(),
    includeMonitorSnapshot: true,
  });
  collect(full);

  // No price: the anchor is skipped.
  const noPrice = new FakeEffectsStore();
  await applyCompletionEffects(deps(noPrice, undefined), {
    ...base,
    report: deepDiveFixture(),
    includeMonitorSnapshot: false,
  });
  collect(noPrice);

  // Too few conditions: the rules are skipped.
  const fewRules = new FakeEffectsStore();
  await applyCompletionEffects(deps(fewRules, 190), {
    ...base,
    report: deepDiveFixture({
      signal: { value: "no_signal" },
      kill_switch_conditions: [{ condition_text: "x", rationale: "y" }],
      name_relationships: [],
    }),
    includeMonitorSnapshot: false,
  });
  collect(fewRules);

  // The test itself must have seen the lines it is about.
  for (
    const expected of ["contrarian.anchor_created", "contrarian.anchor_skipped", "kill_switch.rules_skipped"]
  ) {
    assert(written.has(expected), `${expected} was not written`);
  }
  assertEquals([...written].filter((type) => !BACKGROUND_EVENTS.includes(type)), []);
});

import { assertAlmostEquals, assertEquals } from "jsr:@std/assert@1.0.13";
import { computeMonitorFreshness, summarizeMonitorState } from "./monitor.ts";
import { deepDiveFixture } from "./testing/report_fixture.ts";

const asOf = "2026-11-20T12:00:00.000Z";
const daysAgo = (days: number) => new Date(Date.parse(asOf) - days * 86_400_000).toISOString();

Deno.test("computeMonitorFreshness: fresh report is current with full score", () => {
  const result = computeMonitorFreshness({
    asOfIso: asOf,
    lastDeepDiveAt: asOf,
    materialEventsCount: 0,
    unreviewedEventsCount: 0,
  });
  assertEquals(result.freshnessState, "current");
  assertEquals(result.freshnessScore, 1);
  assertEquals(result.freshnessReason, "Your Deep Dive is up to date.");
});

Deno.test("computeMonitorFreshness: aging, stale and no baseline", () => {
  const aging = computeMonitorFreshness({
    asOfIso: asOf,
    lastDeepDiveAt: daysAgo(20),
    materialEventsCount: 1.9,
    unreviewedEventsCount: 1,
  });
  assertEquals(aging.freshnessState, "aging");
  assertEquals(aging.materialEventsCount, 1);
  assertEquals(aging.freshnessReason, "Your Deep Dive is 20 days old and 1 new event arrived since.");
  assertAlmostEquals(aging.freshnessScore, 1 - (20 / 90) * 0.55 - (1 / 6) * 0.35, 1e-9);

  const stale = computeMonitorFreshness({
    asOfIso: asOf,
    lastDeepDiveAt: daysAgo(50),
    materialEventsCount: 0,
    unreviewedEventsCount: 0,
  });
  assertEquals(stale.freshnessState, "stale");
  assertEquals(stale.freshnessReason, "Your Deep Dive is 50 days old and out of date.");

  const eventsStale = computeMonitorFreshness({
    asOfIso: asOf,
    lastDeepDiveAt: daysAgo(1),
    materialEventsCount: 3,
    unreviewedEventsCount: 3,
  });
  assertEquals(eventsStale.freshnessReason, "3 new events arrived since your Deep Dive.");

  const none = computeMonitorFreshness({
    asOfIso: asOf,
    lastDeepDiveAt: "not a date",
    materialEventsCount: -2,
    unreviewedEventsCount: 0,
    fallbackReason: "fallback",
  });
  assertEquals(none.freshnessState, "stale");
  assertEquals(none.freshnessReason, "fallback");
  assertEquals(none.lastDeepDiveAt, undefined);
  assertEquals(none.materialEventsCount, 0);
  assertAlmostEquals(none.freshnessScore, 0.45, 1e-9);
});

Deno.test("computeMonitorFreshness: recent kill-switch trigger wins", () => {
  const triggered = computeMonitorFreshness({
    asOfIso: asOf,
    lastDeepDiveAt: asOf,
    materialEventsCount: 0,
    unreviewedEventsCount: 0,
    killSwitchTriggeredAt: daysAgo(3),
  });
  assertEquals(triggered.freshnessState, "triggered");
  assertEquals(
    triggered.freshnessReason,
    "A warning line was crossed recently, and 1 new event arrived since your Deep Dive.",
  );
  assertAlmostEquals(triggered.freshnessScore, 0.8, 1e-9);

  const old = computeMonitorFreshness({
    asOfIso: asOf,
    lastDeepDiveAt: asOf,
    materialEventsCount: 0,
    unreviewedEventsCount: 0,
    killSwitchTriggeredAt: daysAgo(30),
  });
  assertEquals(old.freshnessState, "current");
});

Deno.test("summarizeMonitorState covers each state", () => {
  assertEquals(summarizeMonitorState(deepDiveFixture({ generated_at: asOf }), asOf), {
    state: "improved",
    reason: "The latest Deep Dive is positive about this company.",
    score: 0.7,
  });
  assertEquals(
    summarizeMonitorState(deepDiveFixture({ generated_at: daysAgo(20) }), asOf).state,
    "unresolved",
  );
  // It says which one it is: too old, made from old numbers, or little to go on.
  assertEquals(
    [
      { generated_at: daysAgo(20) },
      { generated_at: asOf, trust_metadata: { freshness_state: "stale" } },
      { generated_at: asOf, signal: { value: "no_signal" } },
    ].map((over) => summarizeMonitorState(deepDiveFixture(over), asOf).reason),
    [
      "The Deep Dive is too old to say if the story still holds up.",
      "The numbers in the Deep Dive are too old to say if the story still holds up.",
      "The Deep Dive has too little to go on to say if the story holds up.",
    ],
  );
  assertEquals(
    summarizeMonitorState(
      deepDiveFixture({ generated_at: asOf, trust_metadata: { contradictions: [{}] } }),
      asOf,
    ).reason,
    "Some facts support the story and some speak against it.",
  );
  assertEquals(
    summarizeMonitorState(
      deepDiveFixture({ generated_at: asOf, signal: { value: "neutral" }, confidence: { score: 3 } }),
      asOf,
    ),
    {
      state: "intact",
      reason: "The latest numbers still support the story.",
      score: 1,
    },
  );
  const drifted = summarizeMonitorState(
    deepDiveFixture({
      generated_at: asOf,
      signal: { value: "neutral" },
      trust_metadata: { thesis_drift: { summary: "Margins Weakened" } },
    }),
    asOf,
  );
  assertEquals(drifted.state, "weakened");
  assertEquals(drifted.reason, "The latest numbers support the story less than before.");
  // A first Deep Dive that is negative has nothing before it: the sentence must not say "than before".
  const negative = summarizeMonitorState(
    deepDiveFixture({ generated_at: asOf, signal: { value: "negative" }, trust_metadata: {} }),
    asOf,
  );
  assertEquals(negative.state, "weakened");
  assertEquals(negative.reason, "The latest Deep Dive is negative about this company.");
  assertEquals(
    summarizeMonitorState(
      deepDiveFixture({
        generated_at: asOf,
        signal: { value: "positive" },
        confidence: {},
        trust_metadata: { thesis_drift: { status: "unavailable" } },
      }),
      asOf,
    ),
    {
      state: "intact",
      reason: "The latest numbers still support the story.",
      score: 0.5,
    },
  );
});

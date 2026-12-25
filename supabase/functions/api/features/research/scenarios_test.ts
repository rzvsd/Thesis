// Behaviour from apps/product-api/tests/ph5-m7-scenario-stress.test.ts.
import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { call, memoryDeps, OTHER_USER, USER } from "../../../_lib/research/testing.ts";
import { scenarioRunCreateHandler, scenarioRunGetHandler, scenarioTemplatesHandler } from "./scenarios.ts";

Deno.test("scenario routes are Pro only", async () => {
  const deps = memoryDeps();
  for (
    const [h, opts] of [
      [scenarioTemplatesHandler(deps), { path: "/v1/scenarios/templates" }],
      [scenarioRunCreateHandler(deps), { method: "POST", path: "/v1/scenarios/runs", body: {} }],
      [scenarioRunGetHandler(deps), { path: "/v1/scenarios/runs/x", params: { id: "x" } }],
    ] as const
  ) {
    const res = await call(h, opts);
    assertEquals(res.status, 403);
    assertEquals(res.body.feature, "scenario_stress");
  }
});

Deno.test("scenario templates list the five active templates in order", async () => {
  const deps = memoryDeps();
  deps.store.tiers.set(USER, "PRO");
  const res = await call(scenarioTemplatesHandler(deps), { path: "/v1/scenarios/templates" });
  assertEquals(res.status, 200);
  assertEquals(res.body.data.length, 5);
  assertEquals(res.body.data[0].scenario_id, "rates_higher_for_longer");
  assertEquals(Object.keys(res.body.data[0]).sort(), [
    "active",
    "created_at",
    "hypothesis",
    "scenario_id",
    "shock",
    "summary",
    "title",
    "updated_at",
  ]);
  const dollar = res.body.data.find((t: { scenario_id: string }) => t.scenario_id === "usd_up_10");
  assertEquals([dollar.shock.min, dollar.shock.max, dollar.shock.default], [1, 40, 10]);
});

Deno.test("scenario run: create then read it back; other users get 404", async () => {
  const deps = memoryDeps();
  deps.store.tiers.set(USER, "PRO");
  deps.store.tiers.set(OTHER_USER, "PRO");
  deps.store.watchlists.set(USER, ["NVDA", "AMD", "MSFT", "KO"]);
  const created = await call(scenarioRunCreateHandler(deps), {
    method: "POST",
    path: "/v1/scenarios/runs",
    body: { scenario_id: "ai_hype_burst", as_of: "2026-11-20" },
  });
  assertEquals(created.status, 200);
  const run = created.body.data.run;
  assertEquals(run.as_of, "2026-11-20");
  assertEquals(run.total_names, 4);
  assertEquals(run.route, {
    open_tab: "research",
    scenario_id: "ai_hype_burst",
    scenario_run_id: run.scenario_run_id,
  });
  assert(created.body.data.impacts.every((i: { route: { ticker: string } }) => i.route.ticker));

  const get = scenarioRunGetHandler(deps);
  const read = await call(get, {
    path: `/v1/scenarios/runs/${run.scenario_run_id}`,
    params: { id: run.scenario_run_id },
  });
  assertEquals(read.status, 200);
  assertEquals(read.body.data.run.scenario_run_id, run.scenario_run_id);
  assertEquals(read.body.data.impacts.length, created.body.data.impacts.length);

  const other = await call(get, {
    path: `/v1/scenarios/runs/${run.scenario_run_id}`,
    params: { id: run.scenario_run_id },
    userId: OTHER_USER,
  });
  assertEquals(other.status, 404);
  assertEquals(other.body.error, "scenario_run_not_found");
});

Deno.test("scenario run: chosen companies and size; the summary says the size only when it is not the usual", async () => {
  const deps = memoryDeps();
  deps.store.tiers.set(USER, "PRO");
  deps.store.watchlists.set(USER, ["NVDA", "AMD", "MSFT", "KO"]);
  const run = async (more: Record<string, unknown>) => {
    const res = await call(scenarioRunCreateHandler(deps), {
      method: "POST",
      path: "/v1/scenarios/runs",
      body: { scenario_id: "ai_hype_burst", ...more },
    });
    return { status: res.status, run: res.body.data?.run, impacts: res.body.data?.impacts, body: res.body };
  };
  // A name you do not follow can be asked for too, once.
  const chosen = await run({ tickers: ["nvda", "NVDA", "ORCL"], shock: 100 });
  assertEquals([chosen.status, chosen.run.total_names], [200, 2]);
  assertEquals(chosen.impacts.every((i: { ticker: string }) => ["NVDA", "ORCL"].includes(i.ticker)), true);
  assert(chosen.run.summary.includes("You set it to 100% of three years."));

  const usual = await run({ shock: 50 });
  assertEquals([usual.run.total_names, usual.run.summary.includes("You set it")], [4, false]);

  const letter = (n: number) => String.fromCharCode(65 + n);
  const many = Array.from({ length: 51 }, (_, i) => `A${letter(i % 26)}${letter(Math.floor(i / 26))}`);
  for (
    const bad of [
      { shock: 0 },
      { shock: "50" },
      { shock: null },
      { tickers: [] },
      { tickers: "NVDA" },
      {
        tickers: ["NVDA", 7],
      },
      { tickers: ["not a ticker"] },
      { tickers: many },
    ]
  ) {
    const res = await run(bad);
    assertEquals([res.status, res.body.error], [422, "validation_failed"], JSON.stringify(bad));
  }
});

Deno.test("scenario run: bad scenario_id or as_of is 422, inactive template is 404", async () => {
  const deps = memoryDeps();
  deps.store.tiers.set(USER, "PRO");
  const h = scenarioRunCreateHandler(deps);
  const bad = await call(h, { method: "POST", path: "/v1/scenarios/runs", body: { scenario_id: "nope" } });
  assertEquals(bad.status, 422);
  assertEquals(bad.body.error, "validation_failed");
  const badDate = await call(h, {
    method: "POST",
    path: "/v1/scenarios/runs",
    body: { scenario_id: "usd_up_10", as_of: "20-11-2026" },
  });
  assertEquals(badDate.status, 422);
  deps.store.templates.find((t) => t.templateId === "usd_up_10")!.isActive = false;
  const inactive = await call(h, {
    method: "POST",
    path: "/v1/scenarios/runs",
    body: { scenario_id: "usd_up_10" },
  });
  assertEquals(inactive.status, 404);
  assertEquals(inactive.body.error, "scenario_not_found");
});

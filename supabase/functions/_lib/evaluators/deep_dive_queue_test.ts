import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { jobsDeepDiveQueue } from "./deep_dive_queue.ts";
import { parseBuildTickers } from "../jobs/service.ts";
import { fakeDeps } from "../jobs/testdata/fakes.ts";

Deno.test("war room refresh: a ticker outside the build list creates no job and dispatches nothing", async () => {
  const { deps, runner } = fakeDeps();
  deps.config = { ...deps.config, buildTickers: parseBuildTickers(undefined) };
  const queue = jobsDeepDiveQueue(() => deps);
  const refused = await queue.queueRefresh({
    userId: "u1",
    ticker: "MSFT",
    createdAt: "2026-11-25T12:00:00Z",
  });
  assertEquals(refused, undefined);
  assertEquals(runner.dispatched, []);
  const queued = await queue.queueRefresh({
    userId: "u1",
    ticker: "AAPL",
    createdAt: "2026-11-25T12:00:00Z",
  });
  assert(queued?.id);
  assertEquals(runner.dispatched.length, 1);
});

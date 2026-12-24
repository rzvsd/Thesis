import assert from "node:assert/strict";
import test from "node:test";

import { isFreeOpenRouterModel, loadConfig, type LiveProviderAttempt } from "../src/config";
import { FREE_BACKUP_MODELS, withFreeBackups, withoutFailedModels } from "../src/free-models";
import { callsOfThisRun, recordLlmCallFailure, trackDeepDiveLlmUsage } from "../src/llm-usage";

const openrouter = (model: string): LiveProviderAttempt => ({ provider: "openrouter", model });

test("every backup model is a free one", () => {
  assert.ok(FREE_BACKUP_MODELS.length > 0);
  assert.ok(FREE_BACKUP_MODELS.every(isFreeOpenRouterModel));
});

test("a free OpenRouter model is followed by the free backups, each once", () => {
  assert.deepEqual(withFreeBackups([openrouter("a/b:free")]).map((a) => a.model), ["a/b:free", ...FREE_BACKUP_MODELS]);
  const chosen = `openrouter:${FREE_BACKUP_MODELS[1]}`;
  assert.deepEqual(
    withFreeBackups([openrouter(chosen)]).map((a) => a.model),
    [chosen, ...FREE_BACKUP_MODELS.filter((_, i) => i !== 1)]
  );
});

test("a paid model or another provider gets no backups", () => {
  const paid: LiveProviderAttempt[] = [openrouter("openai/gpt-5.4-mini"), { provider: "anthropic", model: "m" }];
  assert.deepEqual(withFreeBackups(paid), paid);
  assert.deepEqual(withFreeBackups([{ provider: "compatible", model: "x:free" }]).length, 1);
});

test("a model that is gone or too slow is dropped for the rest of the run, a busy one is not", () => {
  const [gone, slow, busy, good] = ["gone:free", "slow:free", "busy:free", "good:free"].map(openrouter);
  const calls = [
    { ...gone!, error: "HTTP 404: Provider returned error" },
    { ...slow!, error: "Dexter live runner timed out for provider openrouter" },
    { ...busy!, error: "HTTP 429: rate limited" },
    { ...good! }
  ];
  assert.deepEqual(withoutFailedModels([gone!, slow!, busy!, good!], calls), [busy, good]);
  assert.deepEqual(withoutFailedModels([gone!, slow!], calls), [gone]);
  assert.deepEqual(withoutFailedModels([gone!, good!], []), [gone, good]);
  assert.deepEqual(withoutFailedModels([], calls), []);
});

test("one run does not see the failed calls of another run", async () => {
  const config = loadConfig({});
  const failure = () =>
    recordLlmCallFailure("openrouter", "gone:free", { startedAt: "2026-12-24T14:00:00Z", latencyMs: 1 }, new Error("HTTP 404: gone"));
  await trackDeepDiveLlmUsage(config, {}, async () => {
    failure();
    assert.equal(callsOfThisRun().length, 1);
  });
  await trackDeepDiveLlmUsage(config, {}, async () => assert.equal(callsOfThisRun().length, 0));
  assert.deepEqual(callsOfThisRun(), []);
});

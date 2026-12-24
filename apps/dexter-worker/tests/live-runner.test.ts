import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import test from "node:test";

import { appRoot } from "../src/fs-roots";
import { usageFromFailedRun } from "../src/live-dexter";

/** Runs the real runner with one answer from a stand-in for the provider. */
function run(modelProvider: string, payload: unknown) {
  const preload = `globalThis.fetch = async () => Response.json(${JSON.stringify(payload)});`;
  return spawnSync(
    process.execPath,
    ["--import", `data:text/javascript,${encodeURIComponent(preload)}`, resolve(appRoot, "src", "live-runner.mjs")],
    {
      input: JSON.stringify({ query: "q", model: "m", modelProvider, maxIterations: 1 }),
      env: { ...process.env, OPENROUTER_API_KEY: "k", ANTHROPIC_API_KEY: "k" },
      encoding: "utf8"
    }
  );
}

const openRouter = (content: string, finish: string) => ({
  choices: [{ message: { role: "assistant", content }, finish_reason: finish }],
  usage: { prompt_tokens: 100, completion_tokens: 8000 }
});

test("a finished answer goes through", () => {
  const result = run("openrouter", openRouter("Revenue rose.", "stop"));
  assert.equal(result.status, 0, result.stderr);
  assert.equal((JSON.parse(result.stdout) as { answer: string }).answer, "Revenue rose.");
});

test("an answer cut off at the length limit is a failed call, and its tokens still count", () => {
  const cut = run("openrouter", openRouter("Revenue rose because of", "length"));
  assert.notEqual(cut.status, 0);
  assert.match(cut.stderr + cut.stdout, /cut off at the length limit/);
  assert.equal(usageFromFailedRun(cut.stdout)?.output_tokens, 8000);
  const anthropic = run("anthropic", {
    content: [{ type: "text", text: "Revenue rose because of" }],
    stop_reason: "max_tokens",
    usage: { input_tokens: 1, output_tokens: 1 }
  });
  assert.match(anthropic.stderr + anthropic.stdout, /cut off at the length limit/);
});

test("an empty answer still fails with its reason", () => {
  const empty = run("openrouter", openRouter("", "length"));
  assert.match(empty.stderr + empty.stdout, /Empty answer from the model \(finish_reason length/);
});

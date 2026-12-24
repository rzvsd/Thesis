import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { loadConfig } from "../../src/config";
import { runAnalysisPipeline } from "../../src/pipeline";
import { validateAnalysisReport } from "../../src/schema-validation";
import { writeSourcedSection } from "../../src/section-sources";
import { executableSectionDefinitions } from "../../src/sections";
import { FAST } from "../fact-pack/sec-samples";
import { sampleSec } from "./sample";

const definition = executableSectionDefinitions.find((entry) => entry.id === "debt_liquidity")!;
const source = { text: "- Cash: $700.0 million, against $600.0 million (up 16.7%)", credit: "Source: the reports." };
const GOOD = "The company held $700 million in cash at the end of the year, 16.7% more than a year before.";

function answers(...texts: string[]) {
  const prompts: string[] = [];
  return {
    prompts,
    ask: (prompt: string) => {
      prompts.push(prompt);
      const answer = texts[prompts.length - 1];
      return answer === undefined ? Promise.reject(new Error("no answer")) : Promise.resolve({ answer, tokenCount: 10 });
    }
  };
}

test("the AI gets the source, and the text says where its numbers come from", async () => {
  const ai = answers(`**${GOOD}**`);
  const { section, tokenCount } = await writeSourcedSection(definition, { ticker: "BOLT" }, source, ai.ask);
  assert.equal(ai.prompts.length, 1);
  assert.ok(ai.prompts[0]!.includes(source.text));
  assert.equal(section.status, "complete");
  assert.equal(section.body, `${GOOD}\n\nSource: the reports.`);
  assert.equal(tokenCount, 10);
});

test("a text with a figure from memory is written again", async () => {
  const ai = answers("The company held $900 million in cash.", GOOD);
  const { section, tokenCount } = await writeSourcedSection(definition, { ticker: "BOLT" }, source, ai.ask);
  assert.equal(ai.prompts.length, 2);
  assert.match(ai.prompts[1]!, /not in the SOURCE: \$900 million\./);
  assert.equal(section.body, `${GOOD}\n\nSource: the reports.`);
  assert.equal(tokenCount, 20);
});

test("a figure that is still wrong is cut with its sentence, also when the second call fails", async () => {
  for (const ai of [answers("x $1.", `${GOOD} Debt was $1.2 billion.`), answers(`${GOOD} Debt was $1.2 billion.`)]) {
    const { section } = await writeSourcedSection(definition, { ticker: "BOLT" }, source, ai.ask);
    assert.equal(section.status, "complete");
    assert.equal(section.body, `${GOOD}\n\nSource: the reports.`);
  }
});

test("without a source the AI is not asked, and a text with nothing left is not shown", async () => {
  const silent = answers();
  const none = await writeSourcedSection(definition, { ticker: "BOLT" }, undefined, silent.ask);
  assert.equal(none.section.status, "data_unavailable");
  assert.equal(silent.prompts.length, 0);
  const invented = answers("Debt was $1.2 billion.", "Debt was $1.3 billion.");
  const cut = await writeSourcedSection(definition, { ticker: "BOLT" }, source, invented.ask);
  assert.equal(cut.section.status, "data_unavailable");
  assert.doesNotMatch(cut.section.body, /1\.3/);
});

// A real run with a stand-in for the AI: it answers with the first amount of the source it was given, or, without
// a source, with a figure from "memory".
function fakeAi(): string {
  const path = join(mkdtempSync(join(tmpdir(), "fake-ai-")), "runner.js");
  writeFileSync(
    path,
    `#!${process.execPath}
let input = "";
process.stdin.on("data", (part) => { input += part; });
process.stdin.on("end", () => {
  const { query } = JSON.parse(input);
  const source = query.split("SOURCE\\n")[1];
  const amount = source ? (source.match(/\\$[\\d.]+ (?:b|m)illion/) || ["a lot"])[0] : "$77.7 billion";
  const answer = "The amount that matters most here is " + amount + ", as the newest report of the company shows in its tables.";
  process.stdout.write(JSON.stringify({ answer, iterations: 1, token_count: 5 }));
});
`
  );
  chmodSync(path, 0o755);
  return path;
}

function realRun(env: Record<string, string>) {
  const config = loadConfig({
    ...process.env,
    DEXTER_FIXTURE_MODE: "false",
    DEXTER_FACT_PACK: "on",
    PRODUCT_API_INTERNAL_BASE_URL: "http://127.0.0.1:9",
    PRICE_SERVICE_BASE_URL: "http://127.0.0.1:9",
    ...env
  });
  return runAnalysisPipeline(
    {
      request_id: "r1",
      type: "deep_dive",
      ticker: "BOLT",
      job_id: "j1",
      requested_at: "2026-03-01T12:00:00.000Z",
      options: {}
    },
    config,
    { factPack: { secFetch: sampleSec(8), build: { clientOptions: FAST } } }
  );
}

test("a real run writes all six texts from the company's reports", async () => {
  const report = await realRun({
    DEXTER_BUN_BIN: fakeAi(),
    OPENROUTER_API_KEY: "k",
    DEXTER_OPENROUTER_MODEL: "x/y:free",
    DEXTER_PROVIDER_ORDER: "openrouter"
  });
  assert.deepEqual(validateAnalysisReport(report), []);
  for (const { id } of executableSectionDefinitions) {
    const section = report.sections.find((entry) => entry.section_id === id);
    assert.equal(section?.status, "complete", id);
    assert.doesNotMatch(section?.body ?? "", /77\.7/, id);
    assert.match(section?.body ?? "", /\n\nSource: the company's /, id);
  }
  assert.match(report.sections.find((s) => s.section_id === "quarter_over_quarter_changes")!.body, /\$1\.80 billion/);
});

test("a real run with the AI off keeps the numbers, makes no AI call and names no other company", async () => {
  // No key and a program that does not exist: an AI call, or a check that an engine is set, would fail the run.
  const report = await realRun({
    DEXTER_AI_CALLS: "false",
    DEXTER_BUN_BIN: "/no/such/program",
    OPENROUTER_API_KEY: "",
    DEXTER_OPENROUTER_MODEL: ""
  });
  assert.deepEqual(validateAnalysisReport(report), []);
  assert.ok((report as { fact_pack?: { annual: unknown[] } }).fact_pack!.annual.length > 0);
  for (const { id } of executableSectionDefinitions) {
    assert.equal(report.sections.find((entry) => entry.section_id === id)?.status, "data_unavailable", id);
  }
  assert.deepEqual(report.name_relationships ?? [], []);
  assert.deepEqual(
    report.kill_switch_conditions?.map((entry) => entry.signal_type),
    ["price_move_pct", "earnings_event", "sec_filing", "guidance_revision"]
  );
});

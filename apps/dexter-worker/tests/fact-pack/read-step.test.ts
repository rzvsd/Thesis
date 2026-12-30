import assert from "node:assert/strict";
import test from "node:test";

import { loadConfig } from "../../src/config";
import { runFactPackStep } from "../../src/fact-pack/step";
import { TENK_HTML, sampleSec } from "../section-sources/sample";
import { FAST } from "./sec-samples";

const PAID = "In 2025, the Company paid $900 million to the IRS as a tax deposit, included in cash from operating activities.";
const HTML = TENK_HTML.replace("<div>Liquidity", `<div>${PAID}</div><div>Liquidity`);

async function run(reportReader?: { key: string; model: string }, broken = false) {
  let asked = 0;
  const aiFetch: typeof fetch = (_url, init) => {
    asked += 1;
    const { messages } = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
    const about = { shows: "cash", effect: "-", what: "tax deposit paid" };
    const content = messages[0]!.content.includes('{"claims"')
      ? { claims: [{ n: 1, year: true, ...about, kind: "tax", part_of: null }] }
      : { events: [{ quote: PAID, amount: "$900 million", year_end: "2025-12-31", ...about }], sells: [] };
    return Promise.resolve(
      Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }], usage: { cost: 0.001 } }, broken ? { status: 400 } : {})
    );
  };
  const pack = await runFactPackStep(
    { ticker: "BOLT", jobId: "job-1" },
    { factPackEnabled: true, secUserAgent: "Tests checks@tests.invalid", ...(reportReader ? { reportReader } : {}) },
    { build: { clientOptions: FAST }, secFetch: sampleSec(8, HTML), aiFetch }
  );
  return { pack: pack!, asked };
}

test("reading: an event in the yearly report is in the pack with the report's own sentence", async () => {
  const { pack } = await run({ key: "k", model: "m" });
  assert.deepEqual(
    pack.reading?.events.map((one) => [one.year_end, one.amount, one.shows, one.kind, one.quote]),
    [["2025-12-31", 900e6, "cash", "tax", PAID]]
  );
  assert.equal(pack.reading?.reports.length, 1);
});

test("reading: switched off nothing is asked, and an AI that does not answer leaves the pack as it was", async () => {
  const off = await run();
  assert.deepEqual([off.asked, off.pack.reading], [0, undefined]);
  const broken = await run({ key: "k", model: "m" }, true);
  assert.ok(broken.asked > 0);
  assert.equal(broken.pack.reading, undefined);
  // Such a Deep Dive is not sold (DECISIONS D40).
  assert.deepEqual([off.pack.reading_failed, broken.pack.reading_failed], [undefined, true]);
  assert.equal(broken.pack.annual.length, 2);
});

test("reading: it is on only with the switch, a key and leave to use a paid model", () => {
  const paid = { OPENROUTER_API_KEY: "k", DEXTER_OPENROUTER_MODEL: "maker/model" };
  const reader = (env: Record<string, string>) => loadConfig(env as NodeJS.ProcessEnv).reportReader;
  assert.equal(reader(paid), undefined);
  assert.equal(reader({ ...paid, DEXTER_ALLOW_PAID_MODELS: "true" }), undefined);
  assert.equal(reader({ ...paid, DEXTER_READ_REPORTS: "true" }), undefined);
  assert.deepEqual(reader({ ...paid, DEXTER_READ_REPORTS: "true", DEXTER_ALLOW_PAID_MODELS: "true" }), { key: "k", model: "maker/model" });
});

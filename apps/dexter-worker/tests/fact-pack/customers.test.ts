import assert from "node:assert/strict";
import test from "node:test";

import { readCustomers } from "../../src/fact-pack/customers";
import { ingestBodyFromPack } from "../../src/fact-pack/ingest";
import { mapAnnualFacts } from "../../src/fact-pack/companyfacts";
import { runFactPackStep } from "../../src/fact-pack/step";
import { TENK_HTML, TENK_URL, sampleFacts, sampleSec } from "../section-sources/sample";
import { FAST } from "./sec-samples";

const CONTACT = "Tests checks@tests.invalid";
const SAYS = (words: string) => TENK_HTML.replace("<div>Liquidity", `<div>${words}</div><div>Liquidity`);

async function run(html: string | number, agent: string | undefined = CONTACT) {
  const sec = sampleSec(8, html);
  const asked: string[] = [];
  const sent: string[] = [];
  const pack = await runFactPackStep(
    { ticker: "BOLT", jobId: "job-1" },
    { factPackEnabled: true, secUserAgent: agent, financialsIngestUrl: "https://api.test", financialsIngestToken: "token" },
    {
      build: { clientOptions: FAST },
      ingestFetch: (_url, init) => {
        sent.push(String(init?.body));
        return Promise.resolve(new Response("{}", { status: 200 }));
      },
      secFetch: (url, init) => {
        if (url === TENK_URL) asked.push(url);
        return sec(url, init);
      }
    }
  );
  return { pack: pack!, asked, sent: sent.join() };
}

test("customers: the share in the newest yearly report is in the pack and goes to the server with its year", async () => {
  const { pack, sent } = await run(SAYS("One customer accounted for 22% of our total net sales in 2025."));
  assert.deepEqual(pack.customers, { status: "found", period_end: "2025-12-31", shares: [22] });
  const sharesOf = (body: { snapshots: Array<{ period: string; data: Record<string, number> }> }) =>
    body.snapshots.map((year) => [
      year.period,
      year.data.largest_customer_percent,
      year.data.largest_customer_percent_before
    ]);
  assert.deepEqual(sharesOf(JSON.parse(sent)), [["2024-FY", undefined, undefined], ["2025-FY", 22, undefined]]);
  const withBefore = { ...pack, customers: { ...pack.customers!, before: 12 } };
  assert.deepEqual(sharesOf(ingestBodyFromPack(withBefore)).at(-1), ["2025-FY", 22, 12]);
});

test("customers: a report that says there is none, one that says nothing, and one that cannot be read", async () => {
  const none = await run(SAYS("No single customer accounted for more than 10% of our total net sales in 2025, 2024 or 2023."));
  assert.deepEqual(none.pack.customers, { status: "none" });
  assert.ok(!none.sent.includes("largest_customer"));
  assert.deepEqual((await run(TENK_HTML)).pack.customers, { status: "unknown" });
  const refused = await run(403);
  assert.deepEqual(refused.pack.customers, { status: "unknown" });
  assert.equal(refused.pack.annual.length, 2);
});

test("customers: without a contact address no report is asked for", async () => {
  const { pack, asked } = await run(SAYS("One customer accounted for 22% of our total net sales in 2025."), "Thesis (contact@example.com)");
  assert.deepEqual([pack.customers, asked], [{ status: "unknown" }, []]);
});

test("customers: a report that never comes costs only its own time", async () => {
  const { pack } = await run(TENK_HTML);
  const late = await readCustomers(pack, {
    timeBoxMs: 30,
    clientOptions: {
      ...FAST,
      userAgent: CONTACT,
      fetchImpl: (_url, init) =>
        new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))))
    }
  });
  assert.deepEqual(late, { status: "unknown" });
});

test("unsold goods and unpaid bills: the newest three years, each from the balance sheet at the year's end", () => {
  const facts = sampleFacts(8);
  const at = (values: Array<[string, number]>) => ({
    units: {
      USD: values.map(([end, val]) => ({
        end, val, accn: "0000999001-26-000001", fy: 2025, fp: "FY", form: "10-K", filed: "2026-02-10"
      }))
    }
  });
  facts.facts["us-gaap"]!.InventoryNet = at([["2024-12-31", 300], ["2025-12-31", 410]]);
  facts.facts["us-gaap"]!.AccountsReceivableNetCurrent = at([["2024-12-31", 200], ["2025-12-31", 260]]);
  assert.deepEqual(
    mapAnnualFacts(facts).annual.map((year) => [year.fiscal_year, year.inventory, year.receivables]),
    [[2024, 300, 200], [2025, 410, 260]]
  );
});

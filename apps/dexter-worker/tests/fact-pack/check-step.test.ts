import assert from "node:assert/strict";
import test from "node:test";

import { filing, pageHtml } from "../../../../supabase/functions/_lib/figure_check/testdata.ts";
import { mapAnnualFacts } from "../../src/fact-pack/companyfacts";
import { mapQuarterFacts } from "../../src/fact-pack/quarters";
import { runFactPackStep } from "../../src/fact-pack/step";
import { CIK, accession, sampleFacts, sampleSec } from "../section-sources/sample";
import { FAST } from "./sec-samples";

const M = 1_000_000;
const CONTACT = "Tests checks@tests.invalid";
const PERIODS = "2025-12-31/12 2024-12-31/12";

/** The newest yearly report of the sample company, as it prints its statements. */
const PRINTED = (sales: string) =>
  filing(CIK, accession(7), [
    {
      name: "Consolidated Statements of Income",
      html: pageHtml(
        "Consolidated Statements of Income - USD ($) $ in Millions",
        PERIODS,
        `Net sales | ${sales}\nOperating income | 1,170 | 990\nNet income | 870 | 740`
      )
    },
    {
      name: "Consolidated Balance Sheets",
      html: pageHtml(
        "Consolidated Balance Sheets - USD ($) $ in Millions",
        "2025-12-31 2024-12-31",
        "Cash and cash equivalents | 700 | 600\nTotal assets | 5,600 | 5,200"
      )
    },
    {
      name: "Consolidated Statements of Cash Flows",
      html: pageHtml(
        "Consolidated Statements of Cash Flows - USD ($) $ in Millions",
        PERIODS,
        "Net cash provided by operating activities | 990 | 870\nPurchases of property, plant and equipment | (215) | (190)"
      )
    }
  ]);

function run(options: { agent?: string; pages?: Record<string, string>; status?: number; checkTimeBoxMs?: number; hang?: boolean }) {
  const data = sampleSec(8);
  const asked: string[] = [];
  const ingested: Array<Record<string, unknown>> = [];
  const pages = options.pages ?? {};
  const step = runFactPackStep(
    { ticker: "BOLT", jobId: "job-1" },
    {
      factPackEnabled: true,
      secUserAgent: options.agent,
      financialsIngestUrl: "https://api.test",
      financialsIngestToken: "token"
    },
    {
      checkTimeBoxMs: options.checkTimeBoxMs,
      build: { clientOptions: FAST },
      ingestFetch: (_url, init) => {
        ingested.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return Promise.resolve(new Response("{}", { status: 200 }));
      },
      secFetch: (url, init) => {
        if (!url.includes("/Archives/")) return data(url, init);
        asked.push(url);
        if (options.hang) {
          return new Promise((_, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          });
        }
        return Promise.resolve(
          pages[url] === undefined ? new Response("", { status: options.status ?? 404 }) : new Response(pages[url])
        );
      }
    }
  );
  return step.then((pack) => ({ pack: pack!, asked, ingested }));
}

test("check: the pack says which numbers the printed report confirms", async () => {
  const { pack, ingested } = await run({ agent: CONTACT, pages: PRINTED("5,470 | 4,800") });
  assert.equal(pack.check?.done, true);
  const status = (period: string, field: string) =>
    pack.check!.figures.find((one) => one.period === period && one.field === field)?.status;
  assert.deepEqual(
    ["revenue", "net_income", "operating_cash_flow", "free_cash_flow", "cash"].map((field) => status("2025-FY", field)),
    ["same", "same", "same", "worked_out", "same"]
  );
  assert.equal(status("2024-FY", "revenue"), "same");
  assert.equal(pack.check!.counts.left_out, 0);
  assert.equal(pack.check!.reports[0]!.accession, accession(7));
  assert.equal(ingested.length, 1);
});

test("check: a number that differs is gone before anything is made of it or sent on", async () => {
  const { pack, ingested } = await run({ agent: CONTACT, pages: PRINTED("5,900 | 4,800") });
  const year = pack.annual.at(-1)!;
  assert.deepEqual([year.revenue, year.left_out], [undefined, ["revenue"]]);
  assert.deepEqual(
    pack.check!.figures.filter((one) => one.status === "different" && one.period === "2025-FY")
      .map((one) => [one.field, one.ours, one.printed]),
    [["revenue", 5470 * M, 5900 * M]]
  );
  assert.ok(!JSON.stringify(ingested).includes("5470000000"));
});

test("check: without a contact address no report is asked for, and the pack is not called checked", async () => {
  for (const agent of [undefined, "Thesis (contact@example.com)"]) {
    const { pack, asked } = await run({ agent, pages: PRINTED("5,470 | 4,800") });
    assert.deepEqual([asked, pack.check?.done, pack.check?.why], [[], false, "no_contact_address"]);
    assert.equal(pack.check!.counts.checked, 0);
    assert.equal(pack.annual.at(-1)!.revenue, 5470 * M);
  }
});

test("check: a refusal by the SEC or a report that never comes leaves the pack unchecked", async () => {
  const refused = await run({ agent: CONTACT, status: 403 });
  assert.deepEqual([refused.pack.check?.done, refused.pack.check?.why], [false, "sec_refused"]);
  assert.equal(refused.asked.length, 1);
  const late = await run({ agent: CONTACT, hang: true, checkTimeBoxMs: 30 });
  assert.deepEqual([late.pack.check?.done, late.pack.check?.why], [false, "out_of_time"]);
  assert.equal(late.ingested.length, 1);
});

test("quarters: cash is the balance sheet line, without cash that is locked", () => {
  const facts = sampleFacts(7);
  const gaap = facts.facts["us-gaap"]!;
  const bank = gaap.CashAndCashEquivalentsAtCarryingValue!;
  delete gaap.CashAndCashEquivalentsAtCarryingValue;
  const add = (more: number) => ({
    units: { USD: bank.units.USD!.map((fact) => ({ ...fact, val: fact.val + more * M })) }
  });
  gaap.CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents = add(300);
  gaap.RestrictedCash = { units: { USD: bank.units.USD!.map((fact) => ({ ...fact, val: 300 * M })) } };
  const { quarters } = mapQuarterFacts(facts, mapAnnualFacts(facts), 9);
  assert.equal(quarters.at(-1)!.cash, 640 * M);
});

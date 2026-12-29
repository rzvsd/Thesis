import assert from "node:assert/strict";
import test from "node:test";

import { uncheckedBecause } from "../../../../supabase/functions/_lib/figure_check/check.ts";
import { buildFactPack } from "../../src/fact-pack/build";
import type { CompanyFactsJson } from "../../src/fact-pack/companyfacts";
import { buildSectionSources } from "../../src/section-sources/fact-sheet";
import { fetchFilingText, filingHtmlToText, readFilingText } from "../../src/section-sources/filing-text";
import { readBalances, readQuarters, revenueIsWhole } from "../../src/section-sources/quarters";
import { FAST } from "../fact-pack/sec-samples";
import { TENK_HTML, flow, sampleFacts, sampleSec } from "./sample";

const M = 1_000_000;

async function sources(quarters: number, html: string | null = TENK_HTML) {
  let companyFacts: CompanyFactsJson | null = null;
  const pack = await buildFactPack("BOLT", {
    onCompanyFacts: (facts) => { companyFacts = facts; },
    clientOptions: { ...FAST, fetchImpl: sampleSec(quarters) }
  });
  assert.ok(pack);
  const filingText = html === null ? null : readFilingText(html, quarters === 8 ? "10-K" : "10-Q");
  return buildSectionSources({ pack, companyFacts, filingText });
}

test("a fourth quarter is the year minus its first nine months, and cash flows come out of the year so far", () => {
  const quarters = readQuarters(sampleFacts(8), "USD");
  assert.ok(quarters?.previous && quarters.yearAgo);
  assert.deepEqual([quarters.latest.start, quarters.latest.end], ["2025-10-01", "2025-12-31"]);
  assert.equal(quarters.latest.values.revenue, 1800 * M);
  assert.equal(quarters.latest.values.gross_profit, 720 * M);
  assert.equal(quarters.latest.values.operating_cash_flow, 350 * M);
  assert.equal(quarters.latest.values.free_cash_flow, 280 * M);
  assert.equal(quarters.latest.derived, true);
  assert.equal(quarters.previous.values.revenue, 1320 * M);
  assert.equal(quarters.previous.end, "2025-09-30");
  assert.equal(quarters.yearAgo.values.revenue, 1500 * M);
  // Earnings per share are never worked out.
  assert.equal(quarters.latest.values.eps_diluted, undefined);
});

test("a quarter from a 10-Q has its own numbers, and earnings per share only against the same report", () => {
  const quarters = readQuarters(sampleFacts(7), "USD");
  assert.equal(quarters?.latest.end, "2025-09-30");
  assert.equal(quarters?.latest.values.revenue, 1320 * M);
  assert.equal(quarters?.latest.values.eps_diluted, 0.67);
  assert.equal(quarters?.yearAgo?.values.eps_diluted, 0.6);
  assert.equal(quarters?.previous?.values.eps_diluted, undefined);
});

test("after a restatement no fourth quarter is worked out, in that year or the next", () => {
  const facts = sampleFacts(8);
  const revenue = facts.facts["us-gaap"]!.RevenueFromContractWithCustomerExcludingAssessedTax!.units.USD!;
  // The 10-K for 2025 shows 2024 without a business that was sold; no report shows its nine months that way.
  for (const fact of revenue) {
    if (fact.start === "2024-01-01" && fact.end === "2024-12-31" && fact.fy === 2025) fact.val = 4300 * M;
  }
  const quarters = readQuarters(facts, "USD");
  assert.equal(quarters?.latest.values.revenue, undefined);
  assert.equal(quarters?.yearAgo?.values.revenue, undefined);
  assert.equal(quarters?.yearAgo?.values.net_income, 250 * M);
  assert.equal(quarters?.latest.values.net_income, 310 * M);

  // The same when the first nine months were restated too: nothing says it was for the same reason.
  for (const fact of revenue) {
    if (fact.start === "2024-01-01" && fact.end === "2024-09-30" && fact.fy === 2025) fact.val = 3000 * M;
  }
  assert.equal(readQuarters(facts, "USD")?.latest.values.revenue, undefined);
});

test("when the newest report counts the year-ago quarter in a new way, the quarter before is not compared", () => {
  const facts = sampleFacts(7);
  const revenue = facts.facts["us-gaap"]!.RevenueFromContractWithCustomerExcludingAssessedTax!.units.USD!;
  for (const fact of revenue) {
    if (fact.start === "2024-07-01" && fact.end === "2024-09-30" && fact.fy === 2025) fact.val = 1000 * M;
  }
  const quarters = readQuarters(facts, "USD");
  assert.equal(quarters?.yearAgo?.values.revenue, 1000 * M);
  assert.equal(quarters?.previous?.values.revenue, undefined);
});

test("no 10-Q or 10-K in the facts means no quarters", () => {
  const facts: CompanyFactsJson = { cik: 1, entityName: "X", facts: { "ifrs-full": {} } };
  assert.equal(readQuarters(facts, "EUR"), null);
  assert.equal(readBalances(facts, "EUR", []), null);
});

test("a quarter's profit for common shares is the profit only when other owners explain the difference", () => {
  const facts = sampleFacts(7);
  const names = facts.facts["us-gaap"]!;
  const all = names.NetIncomeLoss!.units.USD!;
  const as = (change: number) => ({ units: { USD: all.map((fact) => ({ ...fact, val: fact.val + change * M })) } });
  const profit = all.find((fact) => fact.start === "2025-07-01" && fact.end === "2025-09-30")!.val;
  delete names.NetIncomeLoss;
  names.ProfitLoss = as(0);
  names.NetIncomeLossAvailableToCommonStockholdersBasic = as(-20);
  assert.equal(readQuarters(facts, "USD")?.latest.values.net_income, profit);
  names.NetIncomeLossAttributableToNoncontrollingInterest = {
    units: { USD: all.map((fact) => ({ ...fact, val: 20 * M })) }
  };
  assert.equal(readQuarters(facts, "USD")?.latest.values.net_income, profit - 20 * M);
});

test("a bank's fees are not taken for its revenue", () => {
  const facts = sampleFacts(8);
  const year = {
    period_end: "2025-12-31",
    revenue: 5470 * M,
    concepts: { revenue: "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax" }
  };
  assert.equal(revenueIsWhole(facts, "USD", year), true);
  facts.facts["us-gaap"]!.InterestIncomeExpenseNet = { units: { USD: flow([900, 900, 900, 900, 900, 900, 900, 900]) } };
  assert.equal(revenueIsWhole(facts, "USD", year), false);
  assert.equal(revenueIsWhole(facts, "USD", { ...year, concepts: { revenue: "us-gaap:Revenues" } }), true);
});

test("each of the six texts gets its own source", async () => {
  const all = await sources(8);
  assert.deepEqual([...all.keys()].sort(), [
    "acquisitions_major_events",
    "debt_liquidity",
    "management_commentary",
    "quarter_over_quarter_changes",
    "revenue_margin_analysis",
    "year_over_year_changes"
  ]);
  const text = (id: string) => all.get(id)?.text ?? "";
  assert.match(text("quarter_over_quarter_changes"), /Revenue: \$1\.80 billion, against \$1\.32 billion \(up 36\.4%\)/);
  assert.match(text("quarter_over_quarter_changes"), /worked out from the reports/);
  assert.match(text("year_over_year_changes"), /Net income: \$310\.0 million, against \$250\.0 million \(up 24\.0%\)/);
  assert.match(text("year_over_year_changes"), /Full fiscal year 2025 \(ended 31 December 2025\) against fiscal year 2024/);
  assert.match(text("revenue_margin_analysis"), /Fiscal year 2025: revenue \$5\.47 billion \(up 14\.0%\), gross margin 40\.6%/);
  assert.match(text("debt_liquidity"), /Borrowings \(without leases\): \$1\.80 billion, against \$1\.90 billion \(down 5\.3%\)/);
  assert.match(text("debt_liquidity"), /Borrowings are \$900\.0 million more than cash and these investments/);
  assert.match(text("debt_liquidity"), /repay \$250 million of notes/);
  assert.match(text("acquisitions_major_events"), /6 October 2025: signed an important agreement; completed buying/);
  assert.match(text("acquisitions_major_events"), /acquisition of Nut Works for \$210 million/);
  assert.match(text("management_commentary"), /higher demand for cordless drills/);
  assert.equal(
    all.get("management_commentary")?.credit,
    "Source: the company's own words in its 10-K filed on 13 February 2026."
  );
});

test("without the report's text the numbers stay, and management commentary has no source", async () => {
  const all = await sources(8, null);
  assert.equal(all.has("management_commentary"), false);
  assert.equal(all.size, 5);
});

test("after the number check the texts get no figure that is not in the pack", async () => {
  let companyFacts: CompanyFactsJson | null = null;
  const pack = (await buildFactPack("BOLT", {
    onCompanyFacts: (facts) => { companyFacts = facts; },
    clientOptions: { ...FAST, fetchImpl: sampleSec(8) }
  }))!;
  const text = (checked: typeof pack) => JSON.stringify([...buildSectionSources({ pack: checked, companyFacts, filingText: null })]);
  const before = text(pack);
  assert.match(before, /Revenue: \$1\.80 billion/);
  assert.match(before, /Short-term investments/);

  const without = <R extends object>(row: R, ...fields: string[]) =>
    Object.fromEntries(Object.entries(row).filter(([field]) => !fields.includes(field))) as R;
  const after = text({
    ...pack,
    check: uncheckedBecause("test"),
    annual: pack.annual.map((row) => without(row, "short_term_investments", "cash")),
    quarters: pack.quarters!.map((row) => without(row, "revenue", "short_term_investments", "cash"))
  });
  assert.doesNotMatch(after, /Revenue: \$1\.80 billion/);
  assert.doesNotMatch(after, /these investments|Short-term investments/);
  // What no report was asked about is not in the pack either.
  assert.doesNotMatch(after, /current assets/i);
});

test("the management discussion is the part itself, not the table of contents, the hidden facts or a pointer to it", () => {
  const text = readFilingText(TENK_HTML, "10-K");
  assert.match(text.discussion ?? "", /^Item 7\. ?Management's Discussion and Analysis of Financial Condition\nNet sales grew/);
  assert.doesNotMatch(text.discussion ?? "", /hidden|Interest rates|does not perform/);
  assert.match(text.discussion ?? "", /Cordless drills \$ 3,215 18 % \$ 2,725/);
  assert.match(text.liquidity ?? "", /^Liquidity and Capital Resources\nWe believe/);
  // What may happen is not an event.
  assert.equal(text.events.length, 1);
  // Read as a 10-Q there is no such part.
  assert.equal(readFilingText(TENK_HTML, "10-Q").discussion, undefined);
});

test("a filing that cannot be fetched gives no text and no error", async () => {
  const pack = await buildFactPack("BOLT", { clientOptions: { ...FAST, fetchImpl: sampleSec(8) } });
  assert.ok(pack);
  assert.equal(await fetchFilingText(pack, { ...FAST, fetchImpl: sampleSec(8, 404) }), null);
  assert.ok((await fetchFilingText(pack, { ...FAST, fetchImpl: sampleSec(8) }))?.discussion);
});

test("a line end in the source of a report does not cut a sentence", () => {
  assert.equal(filingHtmlToText("<p>We paid\n$24.8 million\r\n for eggs.</p>\n<p>It rained.</p>"), "We paid $24.8 million for eggs.\nIt rained.");
});

test("a report made like a PDF, each line a box with its own place, is read in whole paragraphs", () => {
  const gap = '<div style="display:inline-block;width:5px;white-space:pre"> </div>';
  const box = (top: number, left: number, words: string) =>
    `<div id="a${top}" style="position:absolute;font-family:'Times New Roman';left:${left}px;top:${top}px;">${words} </div>`;
  const page = [
    box(600, 66, `In${gap}2025 we settled the case`),
    box(615, 66, "and paid"),
    box(615, 130, `$24.8${gap}million.`),
    box(646, 66, "Net sales rose."),
    box(676, 66, "Net sales"),
    box(676, 400, "4,261"),
    box(692, 66, "Net income"),
    box(692, 400, "1,220")
  ].join("");
  const lines = filingHtmlToText(`<body>${page.repeat(30)}</body>`).split("\n");
  assert.deepEqual(lines.slice(0, 4), [
    "In 2025 we settled the case and paid $24.8 million.",
    "Net sales rose.",
    "Net sales 4,261",
    "Net income 1,220"
  ]);
});

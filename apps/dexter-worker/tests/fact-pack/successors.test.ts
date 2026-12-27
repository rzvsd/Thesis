import assert from "node:assert/strict";
import test from "node:test";

import { buildFactPack } from "../../src/fact-pack/build";
import type { CompanyFactsJson } from "../../src/fact-pack/companyfacts";
import { SEC_URLS } from "../../src/fact-pack/sec-client";
import type { SubmissionsJson } from "../../src/fact-pack/submissions";
import { filerOf, joinFacts, numberBefore } from "../../src/fact-pack/successors";
import { accession, sampleFacts, sampleSubmissions } from "../section-sources/sample";

const [NEW, OLD] = ["0002115436", "0000034088"];

/** The facts of the first quarters, or of the ones after them: like the two files of one company. */
function part(facts: CompanyFactsJson, isIn: (accn: string) => boolean): CompanyFactsJson {
  const cut = structuredClone(facts);
  for (const concept of Object.values(cut.facts["us-gaap"]!)) {
    for (const [unit, list] of Object.entries(concept.units)) concept.units[unit] = list.filter((fact) => isIn(fact.accn));
  }
  return cut;
}

test("successors: a company with a new number at the SEC keeps its history (Exxon, 2026)", async () => {
  // The last report stands under the new number, the one before it under both.
  const [last, both] = [accession(6), accession(5)];
  const all = sampleFacts(7);
  const older = part(all, (accn) => accn !== last);
  const newer = { ...part(all, (accn) => accn === last || accn === both), entityName: "Bolt Holdings Corp" };
  const listed = (isIn: (accn: string) => boolean, more: Partial<SubmissionsJson>): SubmissionsJson => {
    const { recent } = sampleSubmissions(7).filings!;
    const kept = recent!.accessionNumber!.flatMap((accn, k) => (isIn(accn) ? [k] : []));
    const columns = Object.entries(recent!).map(([name, column]) => [name, kept.map((k) => (column as string[])[k])]);
    return { cik: "1", ...more, filings: { recent: Object.fromEntries(columns) } };
  };
  const files: Record<string, unknown> = {
    [SEC_URLS.tickers]: { 0: { cik_str: Number(NEW), ticker: "XOM", title: "Bolt Holdings Corp" } },
    [SEC_URLS.submissions(NEW)]: listed((accn) => accn === last || accn === both, { name: "Bolt Holdings Corp", sic: "" }),
    [SEC_URLS.submissions(OLD)]: listed((accn) => accn !== last, { name: "Bolt Tools Inc.", sic: "2911" }),
    [SEC_URLS.companyFacts(NEW)]: newer,
    [SEC_URLS.companyFacts(OLD)]: older
  };
  const client = { requestCount: 0, getJson: async (url: string) => files[url] };
  const pack = await buildFactPack("XOM", { client: client as never });

  assert.equal(pack?.entity_name, "Bolt Holdings Corp");
  assert.equal(pack?.sic, "2911");
  assert.equal(pack?.latest_filing?.period_label, "2025-Q3");
  assert.deepEqual(pack?.quarters?.map((row) => row.revenue! / 1e6).slice(-7), [1000, 1100, 1200, 1500, 1100, 1250, 1320]);
  // Each report opens in the folder of the number it was filed under. No report stands there twice.
  const folders = pack!.filings.filter((one) => one.form !== "8-K").map((one) => /data\/(\d+)\//.exec(one.url!)![1]);
  assert.deepEqual(folders, ["2115436", "34088", "34088", "34088", "34088"].slice(0, folders.length));
  // The facts of the report in both files count once.
  assert.deepEqual(joinFacts(newer, older)!.facts["us-gaap"]!.Assets!.units.USD!.length, 7);
});

test("successors: other companies have one number", () => {
  assert.equal(numberBefore("0000320193"), undefined);
  assert.equal(filerOf(NEW, "0000034088-26-000045"), OLD);
  assert.equal(filerOf(NEW, "0002115436-26-000020"), NEW);
  assert.equal(filerOf("0000320193", "0000034088-26-000045"), "0000320193");
  assert.equal(joinFacts(null, null), null);
});

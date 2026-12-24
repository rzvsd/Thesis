// A made-up company with two fiscal years of 10-Qs and 10-Ks in the shape of SEC company facts, and its 10-K as HTML.
// Quarters end at the end of March, June, September and December; the fiscal year is the calendar year.
import type { CompanyFactsJson, XbrlFact } from "../../src/fact-pack/companyfacts";
import { SEC_URLS } from "../../src/fact-pack/sec-client";
import type { SubmissionsJson } from "../../src/fact-pack/submissions";
import { SEC, fakeSec } from "../fact-pack/sec-samples";

export const CIK = "0000999001";
const M = 1_000_000;

const QUARTERS = [
  ["2024-01-01", "2024-03-31"],
  ["2024-04-01", "2024-06-30"],
  ["2024-07-01", "2024-09-30"],
  ["2024-10-01", "2024-12-31"],
  ["2025-01-01", "2025-03-31"],
  ["2025-04-01", "2025-06-30"],
  ["2025-07-01", "2025-09-30"],
  ["2025-10-01", "2025-12-31"]
] as const;

const FILED = [
  "2024-05-01", "2024-08-01", "2024-11-01", "2025-02-14", "2025-05-01", "2025-08-01", "2025-11-03", "2026-02-13"
];
export const accession = (quarter: number) => `0000999001-${FILED[quarter]!.slice(2, 4)}-00000${quarter}`;

/** Facts the way reports give them: a 10-Q has the quarter (unless `onlyToDate`), the year so far and both a year
 *  before; a 10-K has only full years. */
export function flow(values: number[], options: { onlyToDate?: boolean; unit?: number } = {}): XbrlFact[] {
  const unit = options.unit ?? M;
  const out: XbrlFact[] = [];
  const sum = (from: number, to: number) => values.slice(from, to + 1).reduce((all, value) => all + value, 0);
  values.forEach((_, quarter) => {
    const yearly = quarter % 4 === 3;
    const add = (from: number, to: number) => {
      if (from < 0) return;
      out.push({
        start: QUARTERS[from]![0],
        end: QUARTERS[to]![1],
        val: sum(from, to) * unit,
        accn: accession(quarter),
        fy: 2024 + Math.floor(quarter / 4),
        fp: yearly ? "FY" : `Q${(quarter % 4) + 1}`,
        form: yearly ? "10-K" : "10-Q",
        filed: FILED[quarter]!
      });
    };
    const first = quarter - (quarter % 4);
    for (const back of [0, 4]) {
      if (!yearly && !options.onlyToDate && quarter > first) add(quarter - back, quarter - back);
      add(first - back, quarter - back);
    }
  });
  return out;
}

function instants(values: number[]): XbrlFact[] {
  return values.map((value, quarter) => ({
    end: QUARTERS[quarter]![1],
    val: value * M,
    accn: accession(quarter),
    fy: 2024 + Math.floor(quarter / 4),
    fp: quarter % 4 === 3 ? "FY" : `Q${(quarter % 4) + 1}`,
    form: quarter % 4 === 3 ? "10-K" : "10-Q",
    filed: FILED[quarter]!
  }));
}

const usd = (facts: XbrlFact[]) => ({ units: { USD: facts } });

/** quarters: how many of the eight quarters are reported. 8 ends with a 10-K, 7 with a 10-Q. */
export function sampleFacts(quarters = 8): CompanyFactsJson {
  const cut = (values: number[]) => values.slice(0, quarters);
  return {
    cik: 999001,
    entityName: "Bolt Tools Inc.",
    facts: {
      "us-gaap": {
        RevenueFromContractWithCustomerExcludingAssessedTax: usd(flow(cut([1000, 1100, 1200, 1500, 1100, 1250, 1320, 1800]))),
        CostOfRevenue: usd(flow(cut([600, 660, 720, 900, 650, 740, 780, 1080]))),
        OperatingIncomeLoss: usd(flow(cut([200, 220, 240, 330, 225, 255, 270, 420]))),
        NetIncomeLoss: usd(flow(cut([150, 160, 180, 250, 170, 190, 200, 310]))),
        NetCashProvidedByUsedInOperatingActivities: usd(flow(cut([180, 190, 200, 300, 200, 210, 230, 350]), { onlyToDate: true })),
        PaymentsToAcquirePropertyPlantAndEquipment: usd(flow(cut([40, 40, 50, 60, 45, 45, 55, 70]), { onlyToDate: true })),
        EarningsPerShareDiluted: { units: { "USD/shares": flow(cut([0.5, 0.53, 0.6, 0.83, 0.57, 0.63, 0.67, 1.03]), { unit: 1 }) } },
        CashAndCashEquivalentsAtCarryingValue: usd(instants(cut([500, 520, 540, 600, 610, 620, 640, 700]))),
        MarketableSecuritiesCurrent: usd(instants(cut([100, 100, 100, 150, 150, 150, 150, 200]))),
        AssetsCurrent: usd(instants(cut([1500, 1500, 1500, 1600, 1600, 1600, 1650, 1800]))),
        LiabilitiesCurrent: usd(instants(cut([1000, 1000, 1000, 1000, 1000, 1000, 1100, 1200]))),
        LongTermDebt: usd(instants(cut([2000, 2000, 2000, 1900, 1900, 1900, 1850, 1800]))),
        Assets: usd(instants(cut([5000, 5000, 5000, 5200, 5200, 5200, 5300, 5600])))
      }
    }
  };
}

export const TENK_URL = SEC_URLS.archive(CIK, accession(7), "bolt-20251231.htm");

export function sampleSubmissions(quarters = 8): SubmissionsJson {
  const reports = FILED.slice(0, quarters).map((filed, quarter) => ({
    accession: accession(quarter),
    filed,
    end: QUARTERS[quarter]![1] as string,
    form: quarter % 4 === 3 ? "10-K" : "10-Q",
    items: "",
    document: `bolt-${QUARTERS[quarter]![1].replace(/-/g, "")}.htm`
  }));
  const events = [
    { accession: "0000999001-25-000101", filed: "2025-06-10", end: "2025-06-09", form: "8-K", items: "5.02,9.01", document: "e1.htm" },
    { accession: "0000999001-25-000102", filed: "2025-10-06", end: "2025-10-03", form: "8-K", items: "1.01,2.01", document: "e2.htm" }
  ];
  const rows = [...reports, ...events].sort((a, b) => (a.filed < b.filed ? 1 : -1));
  return {
    cik: "999001",
    name: "Bolt Tools Inc.",
    filings: {
      recent: {
        accessionNumber: rows.map((row) => row.accession),
        filingDate: rows.map((row) => row.filed),
        reportDate: rows.map((row) => row.end),
        form: rows.map((row) => row.form),
        items: rows.map((row) => row.items),
        primaryDocument: rows.map((row) => row.document)
      }
    }
  };
}

const filler = Array.from(
  { length: 12 },
  (_, line) => `<div><span>We compare the year with the one before in this part, in paragraph number ${line + 1}, so that a reader can follow the results.</span></div>`
).join("\n");

/** The layout of a real 10-K: hidden facts, a table of contents, split words, amounts in a table in millions. */
export const TENK_HTML = `<html><head><title>10-K</title><style>.a{}</style></head><body>
<ix:header><ix:hidden><ix:nonNumeric>Item 7. Management's Discussion hidden 999</ix:nonNumeric></ix:hidden></ix:header>
<table><tr><td>Item 7.</td><td>Management&#8217;s Discussion and Analysis</td><td>21</td></tr>
<tr><td>Item 8.</td><td>Financial Statements and Supplementary Data</td><td>28</td></tr></table>
<div>Item 1A. Risk Factors</div><div>We may acquire a business that does not perform as we expect, see Part II, Item 7. Management&#8217;s Discussion and Analysis.</div>
<div>On October 3, 2025 we completed the acquisition of Nut Works for $210 million in cash, to widen our range.</div>
<div><span>Item 7.&#160;&#160;</span><span>Man</span><span>agement&#8217;s Discussion and Analysis of Financial Condition</span></div>
<div>Net sales grew because of higher demand for cordless drills and because of the purchase of Nut Works.</div>
${filler}
<table><tr><td>(dollars in millions)</td><td>2025</td><td>Change</td><td>2024</td></tr>
<tr><td>Cordless drills</td><td>$</td><td>3,215</td><td>18</td><td>%</td><td>$</td><td>2,725</td></tr></table>
<div>Liquidity and Capital Resources</div><div>We believe our cash is enough for the next 12 months. We plan to repay $250 million of notes in 2026.</div>
<div>Item 7A. Quantitative and Qualitative Disclosures About Market Risk</div><div>Interest rates.</div>
<div>Item 8. Financial Statements and Supplementary Data</div></body></html>`;

export const TICKERS = { "0": { cik_str: 999001, ticker: "BOLT", title: "Bolt Tools Inc." } };

/** SEC, answering for the sample company: JSON for the data files, HTML for the newest report. */
export function sampleSec(quarters = 8, html: string | number = TENK_HTML) {
  const routes: Record<string, unknown> = {
    [SEC.tickers]: TICKERS,
    [SEC.facts(CIK)]: sampleFacts(quarters),
    [SEC.submissions(CIK)]: sampleSubmissions(quarters)
  };
  const json = fakeSec(routes);
  return (input: string, init?: RequestInit): Promise<Response> => {
    if (!input.endsWith(".htm")) return json.fetch(input, init);
    return Promise.resolve(typeof html === "number" ? new Response("", { status: html }) : new Response(html));
  };
}

import { assertEquals } from "jsr:@std/assert@1.0.13";
import type { AnnualFacts } from "../reports/deep_dive_v2/fact_pack.ts";
import { floorOf, readPack } from "./pack.ts";

const rows: AnnualFacts[] = Array.from({ length: 8 }, (_, i) => ({
  fiscal_year: 2018 + i,
  period_end: `${2018 + i}-12-31`,
  accession: `a-${2018 + i}`,
  operating_cash_flow: 10e9,
}));
const PAYMENT =
  "In 2025, we paid $6.0 billion to the IRS as a tax deposit, included in cash from operating activities.";
const text = (year: number) => PAYMENT.replace("2025", String(year));
const quote = (year: number) => ({ quote: text(year), amount: "$6.0 billion", year_end: `${year}-12-31` });
const ask = (prompt: string): Promise<string> => {
  const year = [2025, 2022, 2019].find((one) => prompt.includes(text(one)))!;
  if (prompt.includes('"sells"')) {
    return Promise.resolve('{"sells":[],"customers":[],"hangs_on":[]}');
  }
  const about = { kind: "tax", shows: "cash", effect: "-", what: "tax deposit paid" };
  return Promise.resolve(
    prompt.includes('"claims"')
      ? JSON.stringify({ claims: [{ n: 1, ...about, year: true, part_of: null }] })
      : JSON.stringify({ events: [{ ...about, ...quote(year) }] }),
  );
};
const textOf = (accession: string) =>
  Promise.resolve({ text: text(Number(accession.slice(2))), url: `https://sec.test/${accession}.htm` });

Deno.test("only the newest yearly report is read, for the events of its three years", async () => {
  const opened: string[] = [];
  const read = await readPack({ ticker: "KO", annual: rows }, {
    textOf: (one) => (opened.push(one), textOf(one)),
    ask,
  });
  assertEquals(opened, ["a-2025"]);
  assertEquals(read?.reports.map((one) => one.period_end), ["2025-12-31"]);
  assertEquals(read?.years, [2023, 2024, 2025]);
  assertEquals(read?.events.map((one) => [one.year_end, one.amount, one.shows]), [[
    "2025-12-31",
    6e9,
    "cash",
  ]]);
  assertEquals(read?.reasons, []);
});

Deno.test("without the newest report, or an answer, there is no reading", async () => {
  const gone = () => Promise.reject(new Error("404"));
  assertEquals(await readPack({ ticker: "KO", annual: rows }, { textOf: gone, ask }), null);
  assertEquals(await readPack({ ticker: "KO", annual: [] }, { textOf, ask }), null);
  const silent = () => Promise.resolve(null);
  assertEquals(await readPack({ ticker: "KO", annual: rows }, { textOf, ask: silent }), null);
});

Deno.test("what matters is measured on the middle year, and a small company still has a floor", () => {
  assertEquals(floorOf(rows.slice(-3)), 500e6);
  assertEquals(floorOf([{ fiscal_year: 2025, period_end: "2025-12-31", operating_cash_flow: 2e6 }]), 1e6);
});

Deno.test("the quarterly report is read for the one-time events of its quarter and of the one a year before", async () => {
  const GAIN =
    "During the three months ended September 30, 2026, we recorded a gain of $4.0 billion on the settlement of a court case.";
  const quarters = [2025, 2026].map((fiscal_year) => ({
    label: `${fiscal_year}-Q3`,
    fiscal_year,
    fiscal_quarter: 3 as const,
    period_start: `${fiscal_year}-07-01`,
    period_end: `${fiscal_year}-09-30`,
    filed: `${fiscal_year}-10-20`,
    net_income: fiscal_year === 2025 ? 2e9 : 6e9,
  }));
  const pack = {
    ticker: "KO",
    annual: rows,
    quarters,
    latest_filing: { accession: "q-2026", period_label: "2026-Q3" } as never,
  };
  const asked: string[] = [];
  const both = (isSilent: boolean) => (prompt: string): Promise<string | null> => {
    const isQuarter = prompt.includes(GAIN);
    if (!isQuarter) return ask(prompt);
    asked.push(prompt);
    if (prompt.includes('"reasons"')) return Promise.resolve('{"reasons":[]}');
    if (isSilent) return Promise.resolve(null);
    const about = { kind: "court", shows: "profit", effect: "+", what: "gain on a settlement" };
    return Promise.resolve(
      prompt.includes('"claims"')
        ? JSON.stringify({ claims: [{ n: 1, ...about, year: true, part_of: null }] })
        : JSON.stringify({
          events: [{ ...about, quote: GAIN, amount: "$4.0 billion", year_end: "2026-09-30" }],
        }),
    );
  };
  const pages = (accession: string) =>
    accession === "q-2026" ? Promise.resolve({ text: GAIN, url: "https://sec.test/q" }) : textOf(accession);
  const read = await readPack(pack, { textOf: pages, ask: both(false) });
  assertEquals(read?.quarter?.events?.map((one) => [one.year_end, one.amount, one.kind, one.effect]), [
    ["2026-09-30", 4e9, "court", "+"],
  ]);
  // Asked about the two quarters, and about amounts of a quarter of the year's floor.
  const find = asked.find((one) => one.includes("one-time events"))!;
  assertEquals(find.includes("the three months ended 2025-09-30, the three months ended 2026-09-30"), true);
  assertEquals(find.includes("amounts below 125 million"), true);
  // The yearly events stay apart, and a quarter nobody could read to its end has none: the reasons still stand.
  assertEquals(read?.events.map((one) => one.year_end), ["2025-12-31"]);
  const half = await readPack(pack, { textOf: pages, ask: both(true) });
  assertEquals([half?.quarter?.report.period_end, half?.quarter?.events], ["2026-09-30", undefined]);
});

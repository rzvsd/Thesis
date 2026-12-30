// The whole reading: each report gives its own reasons, and the finished page is held against each (D40, D41).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import type { ReadablePack } from "./pack.ts";
import { readAndReview } from "./whole.ts";

const YEARLY =
  "In 2025, we recorded a gain of $5.0 billion on the sale of our stake in a television company.";
const QUARTERLY =
  "Net income decreased in the third quarter of 2026, primarily due to a gain of $4.0 billion on the sale of a radio company a year before.";
const pack: ReadablePack = {
  ticker: "T",
  annual: [{ fiscal_year: 2025, period_end: "2025-12-31", accession: "year", operating_cash_flow: 10e9 }],
  quarters: [2025, 2026].map((fiscal_year) => ({
    label: `${fiscal_year}-Q3`,
    fiscal_year,
    fiscal_quarter: 3,
    period_start: `${fiscal_year}-07-01`,
    period_end: `${fiscal_year}-09-30`,
    filed: `${fiscal_year}-10-20`,
    net_income: fiscal_year === 2025 ? 6e9 : 2e9,
  })),
  latest_filing: {
    accession: "quarter",
    form: "10-Q",
    filing_date: "2026-10-20",
    period_end: "2026-09-30",
    fiscal_year: 2026,
    fiscal_period: "Q3",
    period_label: "2026-Q3",
  } as ReadablePack["latest_filing"],
};

function run(gone = "", raises = "") {
  const asked: string[] = [];
  const ask = (prompt: string) => {
    asked.push(prompt);
    const about = { shows: "profit", effect: "+", what: "gain on a sale" };
    if (prompt.includes('"sells"')) return Promise.resolve('{"sells":[],"customers":[],"hangs_on":[]}');
    if (prompt.includes('"claims"')) {
      return Promise.resolve(
        JSON.stringify({ claims: [{ n: 1, year: true, kind: "sale", part_of: null, ...about }] }),
      );
    }
    if (prompt.includes('"objections"')) return Promise.resolve('{"objections":[{"n":1,"holds":true}]}');
    if (prompt.includes('"wrong"')) {
      const isRaised = raises !== "" && prompt.includes(raises);
      return Promise.resolve(
        JSON.stringify({ wrong: isRaised ? [{ n: 1, quote: QUARTERLY, why: "a gain" }] : [] }),
      );
    }
    if (prompt.includes('"picks"')) return Promise.resolve('{"picks":[{"n":1,"fits":true,"rank":1}]}');
    if (prompt.includes('"reasons"')) {
      return Promise.resolve(JSON.stringify({ reasons: [{ of: "profit", quote: QUARTERLY }] }));
    }
    const event = { quote: YEARLY, amount: "$5.0 billion", year_end: "2025-12-31" };
    return Promise.resolve(JSON.stringify({ events: [{ ...event, ...about }] }));
  };
  const textOf = (accession: string) =>
    Promise.resolve(
      accession === gone
        ? undefined
        : { text: accession === "quarter" ? QUARTERLY : YEARLY, url: `https://sec.test/${accession}` },
    );
  return readAndReview(pack, { ask, textOf }, ({ reading }) => ({
    year: [[`Profit rose (${reading.events.length} known).`]],
    quarter: [["Quarterly profit fell."]],
  })).then((reading) => ({ reading, asked }));
}

Deno.test("the quarterly report is read for the reasons of its own quarter", async () => {
  const { reading, asked } = await run();
  assertEquals(reading?.events.map((one) => [one.year_end, one.amount]), [["2025-12-31", 5e9]]);
  assertEquals(reading?.reasons, [{ of: "profit", span: "quarter", quote: QUARTERLY }]);
  assertEquals(reading?.quarter?.report.period_end, "2026-09-30");
  assertEquals(reading?.review?.objections, []);
  // The conclusions are made with the events in them, and each is asked about beside its own report only.
  const reviews = asked.filter((one) => one.includes('"wrong"'));
  assertEquals(reviews.map((one) => one.includes("(1 known)")).sort(), [false, true]);
  assertEquals(reviews.every((one) => one.includes("(1 known)") !== one.includes(QUARTERLY)), true);
});

Deno.test("an objection against the quarter counts, and an unread quarter leaves the page without a review", async () => {
  assertEquals(
    (await run("", "Quarterly profit fell.")).reading?.review?.objections.map((one) => one.conclusion),
    [
      "Quarterly profit fell.",
    ],
  );
  const unread = (await run("quarter")).reading;
  assertEquals([unread?.events.length, unread?.quarter, unread?.review], [1, undefined, undefined]);
  assertEquals((await run("year")).reading, null);
});

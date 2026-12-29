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

Deno.test("the newest yearly report and those three and six years before it are read", async () => {
  const opened: string[] = [];
  const read = await readPack({ ticker: "KO", annual: rows }, {
    textOf: (one) => (opened.push(one), textOf(one)),
    ask,
  });
  assertEquals(opened, ["a-2025", "a-2022", "a-2019"]);
  assertEquals(read?.reports.map((one) => one.period_end), ["2025-12-31", "2022-12-31", "2019-12-31"]);
  assertEquals(read?.years, [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]);
  assertEquals(read?.events.map((one) => [one.year_end, one.amount, one.shows]), [
    ["2019-12-31", 6e9, "cash"],
    ["2022-12-31", 6e9, "cash"],
    ["2025-12-31", 6e9, "cash"],
  ]);
});

Deno.test("an older report that cannot be opened leaves its years out; without the newest there is no reading", async () => {
  const without = (gone: string) =>
    readPack({ ticker: "KO", annual: rows }, {
      textOf: (one) => one === gone ? Promise.reject(new Error("404")) : textOf(one),
      ask,
    });
  assertEquals((await without("a-2022"))?.years, [2018, 2019, 2023, 2024, 2025]);
  assertEquals(await without("a-2025"), null);
  assertEquals(await readPack({ ticker: "KO", annual: [] }, { textOf, ask }), null);
  assertEquals(
    await readPack({ ticker: "KO", annual: rows }, { textOf, ask: () => Promise.resolve(null) }),
    null,
  );
});

Deno.test("what matters is measured on the middle year, and a small company still has a floor", () => {
  assertEquals(floorOf(rows.slice(-3)), 500e6);
  assertEquals(floorOf([{ fiscal_year: 2025, period_end: "2025-12-31", operating_cash_flow: 2e6 }]), 1e6);
});

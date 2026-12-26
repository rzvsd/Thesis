// The company is made up. The reader of the printed pages has its own tests in supabase/functions/_lib/figure_check.
import {
  assertEquals,
  assertRejects,
  assertStringIncludes,
} from "jsr:@std/assert@1.0.13";
import {
  balance,
  filing,
  income,
  pageHtml,
  reading,
} from "../../supabase/functions/_lib/figure_check/testdata.ts";
import type { CheckablePack } from "../../supabase/functions/_lib/figure_check/types.ts";
import { compare } from "./compare.ts";
import {
  type Built,
  checkCompany,
  newTally,
  periodsFor,
  summary,
} from "./deep_dives.ts";
import { companiesFor, topOf } from "./list.ts";
import type { Ours } from "./ours.ts";

const M = 1_000_000;
const YEARS = "2025-12-27/12 2024-12-28/12";

Deno.test("accuracy: the answers of the old table", () => {
  const pages = {
    ...income(
      YEARS,
      "Net revenue | 27,412 | 24,753\nCost of sales | 10,000 | 9,000\nOperating profit | (8,280) | 7,479\n" +
        "Provision for income taxes | (1,741) | (1,254)\nNet income | 6,835 | 6,946",
    ),
    ...balance(
      "2025-12-27 2024-12-28",
      "Total Assets | 107,399 | 99,467\nShort-term debt obligations | 6,861 | 7,082\n" +
        "Long-term debt obligations | 42,321 | 37,224\nDeferred income taxes | 3,000 | 3,000",
    ),
  };
  const answer = (
    figure: string,
    value: number | null,
    tag = "us-gaap:Tag",
  ) => {
    const ours: Ours = { figure, end: "2025-12-27", months: 12, value, tag };
    return compare(
      { ...ours, ...(figure === "debt_total" ? { months: null } : {}) } as Ours,
      pages,
      "USD",
    );
  };
  assertEquals(answer("revenue", 27_412.3 * M).answer, "same");
  assertEquals(answer("revenue", 27_413 * M).answer, "different");
  assertEquals(
    answer("revenue", 27_413 * M, "us-gaap:Other").answer,
    "wrong tag",
  );
  assertEquals(answer("operating_income", -8_280 * M).answer, "same");
  assertEquals(answer("revenue", null).answer, "we show nothing");
  assertEquals(answer("debt_total", 49_182 * M).answer, "same");
  assertEquals(answer("capex", 5 * M).answer, "not found by the tool");
  assertEquals(answer("capex", null).answer, "nothing to compare");
});

const LIST = {
  0: { cik_str: 10, ticker: "BIG" },
  1: { cik_str: 20, ticker: "TWO-A" },
  2: { cik_str: 20, ticker: "TWO-B" },
  3: { cik_str: 30, ticker: "THIRD" },
};

Deno.test("accuracy: companies by name or by their place on the SEC's list, each once", async () => {
  assertEquals(topOf(LIST, 2, 3).map((one) => one.ticker), ["TWO-A", "THIRD"]);
  const names = async (...words: string[]) =>
    (await companiesFor(words, () => Promise.resolve(LIST))).map((one) =>
      `${one.ticker} ${one.cik}`
    );
  assertEquals(await names("top:1-2"), ["BIG 10", "TWO-A 20"]);
  assertEquals(await names("AAPL", "THIRD"), ["AAPL 320193", "THIRD 30"]);
  await assertRejects(() => names("NOBODY"), Error, "NOBODY");
  const all = await companiesFor(
    [],
    () => Promise.reject(new Error("not needed")),
  );
  assertEquals(all.length > 50, true);
});

Deno.test("accuracy: five periods of a company, each once", () => {
  assertEquals(periodsFor(2025, "2026-Q2"), [
    "2026-Q2",
    "2025-FY",
    "2025-Q4",
    "2023-FY",
    "2024-Q2",
  ]);
  assertEquals(periodsFor(2025, "2025-FY"), [
    "2025-FY",
    "2025-Q4",
    "2023-FY",
    "2024-Q2",
  ]);
});

const ACCESSION = "0000000010-26-000001";
const PAGES = filing("10", ACCESSION, [
  {
    name: "Statements of Income",
    html: pageHtml(
      "Statements of Income - USD ($) $ in Millions",
      "2025-12-31/12 2024-12-31/12",
      "Net sales | 1,000 | 900\nNet income | 100 | 90",
    ),
  },
  {
    name: "Statements of Cash Flows",
    html: pageHtml(
      "Statements of Cash Flows - USD ($) $ in Millions",
      "2025-12-31/12 2024-12-31/12",
      "Net cash provided by operating activities | 200 | 180",
    ),
  },
]);

function pack(sales: number): CheckablePack {
  const year = (fiscal_year: number, values: Record<string, number>) => ({
    fiscal_year,
    period_end: `${fiscal_year}-12-31`,
    accession: fiscal_year === 2025 ? ACCESSION : "",
    form: "10-K",
    filing_date: "2026-02-01",
    ...values,
  });
  return {
    cik: "0000000010",
    currency: "USD",
    annual: [
      year(2024, {
        revenue: 900 * M,
        net_income: 90 * M,
        operating_cash_flow: 180 * M,
      }),
      year(2025, {
        revenue: sales * M,
        net_income: 100 * M,
        operating_cash_flow: 200 * M,
      }),
    ],
    latest_filing: {
      accession: ACCESSION,
      form: "10-K",
      filing_date: "2026-02-01",
      period_end: "2025-12-31",
      period_label: "2025-FY",
    },
  };
}

Deno.test("accuracy: a company is run as a sale would be, and the summary counts it", async () => {
  const tally = newTally();
  const read = reading(PAGES);
  const build =
    (sales: number) => (_: unknown, period?: string): Promise<Built> =>
      Promise.resolve(period ? null : { pack: pack(sales), restated: [] });
  const good = await checkCompany(
    { ticker: "BIG", cik: 10 },
    build(1000),
    tally,
    read,
  );
  assertEquals(good, [
    "BIG 2025-FY: delivered; 6 of 6 checked, 0 worked out, 0 left out; 1 reports",
  ]);
  const bad = await checkCompany(
    { ticker: "OFF", cik: 10 },
    build(950),
    tally,
    read,
  );
  assertStringIncludes(
    bad[0]!,
    "OFF 2025-FY: REFUSED different revenue 2025-FY;",
  );
  assertStringIncludes(
    bad[1]!,
    "different revenue 2025-FY: ours 950, printed 1,000 Net sales",
  );
  await checkCompany(
    { ticker: "NONE", cik: 10 },
    () => Promise.resolve(null),
    tally,
    read,
  );
  const end = summary(tally).join("\n");
  assertStringIncludes(end, "Deep Dives checked: 2. Delivered: 1. Refused: 1.");
  assertStringIncludes(
    end,
    'Refused with the rule "main": 1, "all": 1, "warn": 0.',
  );
  assertStringIncludes(end, "Refused, different: 1 (OFF 2025-FY)");
  assertStringIncludes(end, "No numbers at the SEC: NONE.");
});

Deno.test("accuracy: a report that cannot be opened is no pass", async () => {
  const tally = newTally();
  const closed = () =>
    Promise.reject(Object.assign(new Error("no"), { status: 403 }));
  const lines = await checkCompany(
    { ticker: "BIG", cik: 10 },
    (_, period) =>
      Promise.resolve(period ? null : { pack: pack(1000), restated: [] }),
    tally,
    closed,
  );
  assertStringIncludes(lines[0]!, "REFUSED not_checked");
  assertStringIncludes(
    summary(tally).join("\n"),
    "Refused, not_checked: sec_refused: 1 (BIG 2025-FY)",
  );
});

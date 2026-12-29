import { assertEquals } from "jsr:@std/assert@1.0.13";
import { checkPack, withoutDifferent } from "./check.ts";
import { hasContactAddress, loadReport, reportsFor } from "./reports.ts";
import type { CheckablePack, PackCheck } from "./types.ts";
import { filing, pageHtml, reading } from "./testdata.ts";

const M = 1e6;
const TITLE = "Statement - USD ($) $ in Millions";
const statements = (income: [string, string], balance: [string, string], cash: [string, string]) => [
  { name: "Consolidated Statements of Income", html: pageHtml(TITLE, ...income) },
  { name: "Consolidated Balance Sheets", html: pageHtml(TITLE, ...balance) },
  { name: "Consolidated Statements of Cash Flows", html: pageHtml(TITLE, ...cash) },
];

const YEARLY = filing(
  "1",
  "0000000001-26-000010",
  statements(
    [
      "2025-12-31/12 2024-12-31/12",
      `Total revenues | 1,000 | 900
     Net income | 100 | 90
     Diluted (in dollars per share) | 1.00 | 0.90`,
    ],
    ["2025-12-31 2024-12-31", "Cash and cash equivalents | 50 | 40\nTotal assets | 2,000 | 1,900"],
    [
      "2025-12-31/12 2024-12-31/12",
      "Net cash provided by operating activities | 200 | 180\nCapital expenditures | (60) | (50)",
    ],
  ),
);
const NINE_MONTHS = filing(
  "1",
  "0000000001-25-000030",
  statements(
    [
      "2025-09-30/3 2024-09-30/3 2025-09-30/9 2024-09-30/9",
      `Total revenues | 260 | 230 | 740 | 660
     Net income | 26 | 23 | 74 | 66
     Diluted (in dollars per share) | 0.26 | 0.23 | 0.74 | 0.66`,
    ],
    ["2025-09-30 2024-12-31", "Cash and cash equivalents | 45 | 40\nTotal assets | 1,950 | 1,900"],
    [
      "2025-09-30/9 2024-09-30/9",
      "Net cash provided by operating activities | 140 | 130\nCapital expenditures | (45) | (40)",
    ],
  ),
);
const FILES = { ...YEARLY, ...NINE_MONTHS };

const year = (fiscal_year: number, values: Record<string, number>, accession: string) => ({
  fiscal_year,
  period_end: `${fiscal_year}-12-31`,
  filing_date: `${fiscal_year + 1}-02-20`,
  form: "10-K",
  accession,
  ...values,
});
function pack(change: Partial<Record<"y2025" | "y2024" | "q4", Record<string, number>>> = {}): CheckablePack {
  return {
    cik: "0000000001",
    currency: "USD",
    annual: [
      year(2024, {
        revenue: 900 * M,
        net_income: 90 * M,
        eps_diluted: 0.9,
        operating_cash_flow: 180 * M,
        ...change.y2024,
      }, "0000000001-25-000010"),
      year(2025, {
        revenue: 1000.3 * M,
        net_income: 100 * M,
        eps_diluted: 1,
        operating_cash_flow: 200 * M,
        capex: 60 * M,
        free_cash_flow: 140 * M,
        cash: 50 * M,
        stock_comp: 7 * M,
        ...change.y2025,
      }, "0000000001-26-000010"),
    ],
    quarters: [{
      label: "2025-Q4",
      fiscal_year: 2025,
      fiscal_quarter: 4,
      period_start: "2025-10-01",
      period_end: "2025-12-31",
      filed: "2026-02-20",
      accession: "0000000001-26-000010",
      ...{ revenue: 260.3 * M, eps_diluted: 0.27, operating_cash_flow: 60 * M, ...change.q4 },
    }, {
      label: "2025-Q3",
      fiscal_year: 2025,
      fiscal_quarter: 3 as const,
      period_start: "2025-07-01",
      period_end: "2025-09-30",
      filed: "2025-10-25",
      accession: "0000000001-25-000030",
      ...{ revenue: 260 * M, net_income: 26 * M },
    }].reverse(),
    latest_filing: {
      accession: "0000000001-26-000010",
      form: "10-K",
      filing_date: "2026-02-20",
      period_end: "2025-12-31",
      period_label: "2025-FY",
    },
  };
}

const statusOf = (check: PackCheck, period: string, field: string) =>
  check.figures.find((one) => one.period === period && one.field === field)?.status;

Deno.test("check: every figure against the page it is printed on", async () => {
  const check = await checkPack(pack(), {
    read: reading(FILES),
    now: () => new Date("2026-03-01T10:00:00Z"),
  });
  assertEquals([check.done, check.checked_at], [true, "2026-03-01T10:00:00.000Z"]);
  assertEquals(check.reports.map((one) => [one.accession, one.form]), [
    ["0000000001-26-000010", "10-K"],
    ["0000000001-25-000030", "10-Q"],
  ]);
  const at = (period: string, field: string) => statusOf(check, period, field);
  // Printed in millions: 1,000.3 is 1,000.
  assertEquals([at("2025-FY", "revenue"), at("2024-FY", "net_income"), at("2025-Q3", "revenue")], [
    "same",
    "same",
    "same",
  ]);
  // The fourth quarter is the year minus nine months, free cash flow the cash minus the equipment.
  assertEquals(
    [at("2025-Q4", "revenue"), at("2025-Q4", "operating_cash_flow"), at("2025-Q4", "eps_diluted")],
    [
      "worked_out",
      "worked_out",
      "worked_out",
    ],
  );
  assertEquals(at("2025-FY", "free_cash_flow"), "worked_out");
  // Not on the statements.
  assertEquals(at("2025-FY", "stock_comp"), "not_found");
  // Three more than the pack came with: the cash of 2024 and of both quarters, from the balance sheets.
  assertEquals(check.counts, { shown: 20, checked: 19, worked_out: 4, left_out: 0 });
});

Deno.test("check: a figure that differs leaves the pack, and what is made of it too", async () => {
  const wrong = pack({ y2025: { operating_cash_flow: 230 * M, free_cash_flow: 170 * M, cash: 65 * M } });
  const check = await checkPack(wrong, { read: reading(FILES) });
  assertEquals(
    check.figures.filter((one) => one.status === "different").map((
      one,
    ) => [one.field, one.ours, one.printed]),
    [
      ["operating_cash_flow", 230 * M, 200 * M],
      ["free_cash_flow", undefined, undefined],
    ],
  );
  const clean = withoutDifferent(wrong, check);
  const row = clean.annual[1] as unknown as Record<string, unknown>;
  // Cash is not left out: the printed amount takes its place (DECISIONS D38).
  assertEquals([row.operating_cash_flow, row.free_cash_flow, row.cash, row.revenue], [
    undefined,
    undefined,
    50 * M,
    1000.3 * M,
  ]);
  assertEquals(row.left_out, ["operating_cash_flow", "free_cash_flow"]);
  assertEquals([clean.annual[0], clean.check], [{ ...wrong.annual[0]!, cash: 40 * M }, check]);
});

Deno.test("check: two figures that lead to the same older report open it once", async () => {
  const older = filing(
    "1",
    "0000000001-25-000010",
    statements(
      ["2024-12-31/12", "Total revenues | 900\nNet income | 90"],
      ["2024-12-31", "Cash and cash equivalents | 40\nInventories | 12\nAccounts receivable, net | 15"],
      ["2024-12-31/12", "Net cash provided by operating activities | 180"],
    ),
  );
  const check = await checkPack(pack({ y2024: { revenue: 700 * M, net_income: 70 * M } }), {
    read: reading({ ...FILES, ...older }),
  });
  const opened = check.reports.map((one) => one.accession);
  assertEquals([opened.includes("0000000001-25-000010"), opened.length], [true, new Set(opened).size]);
});

Deno.test("check: a main figure the report prints and we do not have is missing", async () => {
  const less = pack();
  delete (less.annual[1] as unknown as Record<string, unknown>).net_income;
  const check = await checkPack(less, { read: reading(FILES) });
  assertEquals(check.figures.find((one) => one.status === "missing"), {
    period: "2025-FY",
    field: "net_income",
    status: "missing",
    printed: 100 * M,
    label: "Net income",
  });
});

Deno.test("check: a figure given anew by a later report is held against that report", async () => {
  const again = filing(
    "1",
    "0000000001-26-000099",
    statements(
      ["2025-12-31/12", "Total revenues | 990\nNet income | 100"],
      ["2025-12-31", "Total assets | 2,000"],
      ["2025-12-31/12", "Net cash provided by operating activities | 200"],
    ),
  );
  const corrected = pack({ y2025: { revenue: 990 * M }, q4: { revenue: 250 * M } });
  const restated = [{
    figure_end: "2025-12-31",
    field: "revenue",
    accession: "0000000001-26-000099",
    form: "10-K/A",
    filed: "2026-04-01",
    period_end: "",
  }];
  const check = await checkPack(corrected, { read: reading({ ...FILES, ...again }), restated });
  assertEquals([statusOf(check, "2025-FY", "revenue"), check.reports[0]!.form], ["same", "10-K/A"]);
  // Where its words leave open which total is meant, or say nothing, the older report's amount still does not count.
  for (const second of ["Total net revenues", "Total revenues"]) {
    const open = filing(
      "1",
      "0000000001-26-000099",
      statements(
        ["2025-12-31/12", `Total revenues | 995\n${second} | 990\nNet income | 100`],
        ["2025-12-31", "Total assets | 2,000"],
        ["2025-12-31/12", "Net cash provided by operating activities | 200"],
      ),
    );
    // The profit of 98 makes the check open that report.
    const old = await checkPack(pack({ y2025: { net_income: 98 * M } }), {
      read: reading({ ...FILES, ...open }),
      restated: [{ ...restated[0]!, field: "net_income" }],
    });
    assertEquals([statusOf(old, "2025-FY", "revenue"), old.reports[0]!.form], ["not_found", "10-K/A"]);
    // We show none, and an older report has it: that is still a gap.
    const gap = pack({ y2025: { net_income: 98 * M } });
    delete (gap.annual[1] as { revenue?: number }).revenue;
    const none = await checkPack(gap, {
      read: reading({ ...FILES, ...open }),
      restated: [{ ...restated[0]!, field: "net_income" }],
    });
    assertEquals(statusOf(none, "2025-FY", "revenue"), "missing");
  }
  // That report cannot be opened: the figure stays open, it is not called wrong.
  const closed = await checkPack(corrected, { read: reading(FILES), restated });
  assertEquals(statusOf(closed, "2025-FY", "revenue"), "not_found");
  // Not known as corrected: it is wrong.
  const wrong = await checkPack(corrected, { read: reading(FILES) });
  assertEquals(statusOf(wrong, "2025-FY", "revenue"), "different");
});

Deno.test("check: nine months counted anew since are not taken from the year (DuPont, 2025)", async () => {
  // The next year's report gives 100 for the nine months of 2025 that were 140 before.
  const later = filing("1", "0000000001-26-000030", [{
    name: "Consolidated Statements of Cash Flows",
    html: pageHtml(
      TITLE,
      "2026-09-30/9 2025-09-30/9",
      "Net cash provided by operating activities | 120 | 100",
    ),
  }]);
  const check = async (ours: number) => {
    const older = pack({ q4: { operating_cash_flow: ours * M } });
    const last = {
      ...older.quarters!.at(-1)!,
      label: "2026-Q3",
      fiscal_year: 2026,
      fiscal_quarter: 3 as const,
    };
    const result = await checkPack({
      ...older,
      quarters: [...older.quarters!, {
        ...{ ...last, revenue: undefined, eps_diluted: undefined, operating_cash_flow: undefined },
        period_start: "2026-07-01",
        period_end: "2026-09-30",
        filed: "2026-10-25",
        accession: "0000000001-26-000030",
      }],
      latest_filing: {
        accession: "0000000001-26-000030",
        form: "10-Q",
        filing_date: "2026-10-25",
        period_end: "2026-09-30",
        period_label: "2026-Q3",
      },
    }, { read: reading({ ...FILES, ...later }) });
    return statusOf(result, "2025-Q4", "operating_cash_flow");
  };
  // The newest amounts on both sides fit ours. The old nine months do not make 60 right, nor do we call it wrong.
  assertEquals([await check(100), await check(60), await check(30)], [
    "worked_out",
    "not_found",
    "not_found",
  ]);
});

Deno.test("check: a cash page with a few amounts for the quarter alone (Union Pacific, Amphenol)", async () => {
  const check = async (words: string, ...quarter: string[]) => {
    const yearly = filing("1", "0000000001-26-000010", [{
      name: "Consolidated Statements of Cash Flows",
      html: pageHtml(
        TITLE,
        "2025-12-31/12 2024-12-31/12 2025-12-31/3",
        [
          "Net income | 100 | 90",
          `${words} | 200 | 180`,
          "Capital expenditures | (60) | (50)",
          "Shares bought | (9) | (8)",
        ]
          .map((line, k) => `${line} | ${quarter[k] ?? ""}`).join("\n"),
      ),
    }]);
    const asked = pack();
    asked.latest_filing!.period_label = "2025-Q4";
    const result = await checkPack(asked, { read: reading({ ...NINE_MONTHS, ...yearly }) });
    return statusOf(result, "2025-Q4", "operating_cash_flow");
  };
  const words = "Net cash provided by operating activities";
  // The quarter's column holds the profit only: the quarter is the year minus nine months.
  assertEquals(await check(words, "26"), "worked_out");
  // It is a full column, under words that say nothing: not confirmed by the sum of other reports, and not wrong either.
  assertEquals(await check(words, "26", "", "(15)", "(2)"), "not_found");
});

Deno.test("check: per-share values after a split, on the basis of the report they are from", async () => {
  const split = pack({ y2025: { eps_diluted: 0.1 }, y2024: { eps_diluted: 0.09 } });
  (split.annual[1] as { as_reported?: object }).as_reported = { eps_diluted: 1 };
  assertEquals(
    statusOf(await checkPack(split, { read: reading(FILES) }), "2025-FY", "eps_diluted"),
    "different",
  );
  const both = async (filed: string) => {
    split.quarter_splits = [{ ratio: 10, filed }];
    const check = await checkPack(split, { read: reading(FILES) });
    return ["2025-FY", "2024-FY"].map((period) => statusOf(check, period, "eps_diluted"));
  };
  assertEquals(await both("2026-04-20"), ["same", "same"]);
  // The report is from after the split: it prints the new shares, so ours is wrong. The older one was not opened.
  assertEquals(await both("2026-02-20"), ["different", "not_found"]);
});

Deno.test("check: without a contact address, or when the SEC says no, nothing counts as checked", async () => {
  const asked: string[] = [];
  const blocked = await checkPack(pack(), { read: reading(FILES, asked), blocked: "no_contact_address" });
  assertEquals([blocked.done, blocked.why, blocked.counts.checked, asked.length], [
    false,
    "no_contact_address",
    0,
    0,
  ]);

  const refused = await checkPack(pack(), {
    read: (url) => {
      asked.push(url);
      return Promise.reject(Object.assign(new Error("403"), { status: 403 }));
    },
  });
  // One question is enough to know.
  assertEquals([refused.done, refused.why, refused.counts.checked, asked.length], [
    false,
    "sec_refused",
    0,
    1,
  ]);

  const late = await checkPack(pack(), { read: reading(FILES), isOver: () => true });
  assertEquals([late.done, late.why], [false, "out_of_time"]);

  // The report itself could not be read, only the one before it.
  const other = await checkPack(pack(), { read: reading(NINE_MONTHS) });
  assertEquals([other.done, other.why, statusOf(other, "2025-Q3", "revenue")], [false, "no_pages", "same"]);

  assertEquals(
    ["", undefined, "Thesis research contact@example.com", "App (https://a.test)", "App name@company.test"]
      .map(
        hasContactAddress,
      ),
    [false, false, false, false, true],
  );
});

Deno.test("check: a report is looked up under the number it was filed with (Exxon, new number in 2026)", async () => {
  const asked: string[] = [];
  const read = (url: string) => Promise.resolve((asked.push(url), "<FilingSummary></FilingSummary>"));
  const rest = { form: "10-K", filed: "", period_end: "2025-12-31" };
  for (const accession of ["0000034088-26-000045", "0002115436-26-000020"]) {
    await loadReport(read, "0002115436", { accession, ...rest });
  }
  assertEquals(asked, [
    "https://www.sec.gov/Archives/edgar/data/34088/000003408826000045/FilingSummary.xml",
    "https://www.sec.gov/Archives/edgar/data/2115436/000211543626000020/FilingSummary.xml",
  ]);
});

Deno.test("check: at most ten reports, the one it is about first", () => {
  const many = pack();
  many.annual = Array.from({ length: 11 }, (_, k) => year(2015 + k, {}, `0000000001-${16 + k}-000010`));
  const wanted = reportsFor(many).map((one) => one.accession);
  assertEquals(wanted, [
    "0000000001-26-000010",
    "0000000001-25-000030",
    "0000000001-24-000010",
    "0000000001-22-000010",
    "0000000001-20-000010",
    "0000000001-18-000010",
    "0000000001-16-000010",
  ]);
  many.quarters = [];
  assertEquals(reportsFor(many).length <= 10, true);
});

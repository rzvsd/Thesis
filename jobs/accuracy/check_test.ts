// The page below has the shape of the SEC's rendered statement pages (R2.htm ...), cut to a few lines. The company is
// made up.
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { compare } from "./compare.ts";
import type { Ours } from "./ours.ts";
import { dayOf, findDebt, findFigure, numberOf, parsePage, statementOf } from "./statements.ts";

const row = (label: string, tag: string, ...values: string[]) =>
  `<tr class="re"><td class="pl"><a class="a" href="javascript:void(0);" onclick="Show.showAR( this, 'defref_${tag}', window );">${label}</a></td>${
    values.map((v) => `<td class="nump">${v}<span></span></td>`).join("")
  }</tr>`;
const part = (label: string) =>
  `<tr class="rh"><td class="pl"><strong>${label} [Member]</strong></td><td class="text">&#160;</td><td class="text">&#160;</td></tr>`;
const days = `<th class="th"><div>Dec. 27, 2025</div></th><th class="th"><div>Dec. 28, 2024</div></th>`;
const page = (title: string, head: string, ...rows: string[]) =>
  parsePage(
    `<table class="report" border="0"><tr><th class="tl" colspan="1" rowspan="2"><strong>${title}</strong></th>${head}</tr>${
      rows.join("")
    }</table>`,
  )!;

const income = page(
  "Consolidated Statement of Income - USD ($)<br> shares in Thousands, $ in Millions",
  `<th class="th" colspan="2">12 Months Ended</th></tr><tr>${days}`,
  row("Net revenue", "us-gaap_Revenues", "$ 27,412", "$ 24,753"),
  row("Cost of sales", "us-gaap_CostOfRevenue", "10,000", "9,000"),
  row("Operating profit", "us-gaap_OperatingIncomeLoss", "(8,280)", "7,479"),
  row(
    "Net income attributable to noncontrolling interests",
    "us-gaap_MinorityInterest",
    "55",
    "50",
  ),
  row(
    "Net income attributable to the company",
    "us-gaap_NetIncomeLoss",
    "6,835",
    "6,946",
  ),
  row("Sales and marketing", "us-gaap_SellingAndMarketingExpense", "900", "800"),
  row("Interest", "us-gaap_InterestExpense", "10", "9")
    .replace(
      '<td class="nump">',
      '<td class="th" style="border-bottom: 0px;"><sup></sup></td><td class="nump">',
    ),
  row("Provision for income taxes", "us-gaap_IncomeTaxExpenseBenefit", "(1,741)", "(1,254)"),
  row("Diluted", "us-gaap_EarningsPerShareDiluted", "$ 3.30", "$ 3.37"),
  row(
    "Diluted",
    "us-gaap_WeightedAverageNumberOfDilutedSharesOutstanding",
    "2,070,600",
    "2,058,300",
  ),
  part("Products"),
  row("Net revenue", "us-gaap_Revenues", "20,000", "19,000"),
);
const balance = page(
  "Consolidated Balance Sheet - USD ($) $ in Millions",
  days,
  row("Debt securities", "us-gaap_DebtSecurities", "5", "5"),
  row("Total Assets", "us-gaap_Assets", "107,399", "99,467"),
  row("Short-term debt obligations", "us-gaap_DebtCurrent", "6,861", "7,082"),
  row(
    "Long-term debt obligations",
    "us-gaap_LongTermDebtNoncurrent",
    "42,321",
    "37,224",
  ),
  row("Deferred income taxes", "us-gaap_DeferredTax", "3,000", "3,000"),
);
const pages = [income, balance];
const ours = (figure: string, value: number | null, tag = ""): Ours => ({
  figure,
  end: "2025-12-27",
  months: 12,
  value,
  tag,
});

Deno.test("accuracy: days, numbers and names of pages", () => {
  assertEquals([
    dayOf("Dec. 27, 2025"),
    dayOf("May 31, 2026"),
    dayOf("12 Months Ended"),
  ], [
    "2025-12-27",
    "2026-05-31",
    null,
  ]);
  assertEquals(["$ (1,234)", "0.05", "[1]", " ", "$ 3.30"].map(numberOf), [
    -1234,
    0.05,
    null,
    null,
    3.3,
  ]);
  assertEquals(
    [
      "CONSOLIDATED STATEMENTS OF COMPREHENSIVE INCOME",
      "CONSOLIDATED STATEMENTS OF OPERATIONS AND COMPREHENSIVE LOSS",
      "Consolidated Balance Sheets (Parenthetical)",
      "Consolidated Statements of Financial Condition",
      "Cash flows statements",
      "Consolidated Statements of Changes in Stockholders Equity",
    ].map(statementOf),
    [null, "income", null, "balance", "cash", null],
  );
});

Deno.test("accuracy: a figure is found by its words, in the page's own scale", () => {
  const find = (figure: string, end = "2025-12-27") => findFigure(pages, figure, end, 12)?.value;
  assertEquals(find("revenue"), 27_412e6);
  assertEquals(find("revenue", "2024-12-28"), 24_753e6);
  assertEquals(find("operating_income"), -8_280e6);
  assertEquals(find("net_income"), 6_835e6);
  assertEquals(find("eps_diluted"), 3.3);
  assertEquals(find("shares_diluted"), 2_070_600_000);
  assertEquals(find("capex"), undefined);
  // A quarter is not on a page of years, and neither is another year.
  assertEquals(findFigure(pages, "revenue", "2025-12-27", 3), null);
  assertEquals(find("revenue", "2023-12-30"), undefined);
});

Deno.test("accuracy: a line with an empty cell for a footnote is read", () => {
  assertEquals(income.skipped, 0);
  assertEquals(income.rows.find((r) => r.label === "Interest")?.values, [10, 9]);
});

Deno.test("accuracy: the debt is what the balance sheet lines add up to", () => {
  const debt = findDebt(pages, "2025-12-27")!;
  assertEquals([debt.value, debt.lines, debt.leases], [49_182e6, 2, false]);
});

Deno.test("accuracy: the answers", () => {
  const answer = (...args: Parameters<typeof ours>) => compare(ours(...args), pages).answer;
  assertEquals(answer("revenue", 27_412_300_000, "us-gaap:Revenues"), "same");
  assertEquals(answer("revenue", 27_413e6, "us-gaap:Revenues"), "different");
  assertEquals(
    answer("revenue", 25_800e6, "us-gaap:RevenueFromContractWithCustomer"),
    "wrong tag",
  );
  assertEquals(
    answer("debt_total", 46_351e6, "us-gaap:LongTermDebt"),
    "wrong tag",
  );
  assertEquals(answer("revenue", null), "we show nothing");
  assertEquals(answer("income_tax", 1_741_200_000), "same, printed with the other sign");
  assertEquals(answer("income_tax", 1_700e6), "different");
  assertEquals(answer("capex", 5e6), "not found by the tool");
  assertEquals(answer("capex", null), "nothing to compare");
});

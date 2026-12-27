import { assertEquals } from "jsr:@std/assert@1.0.13";
import { findFigure, type Pages } from "./find.ts";
import { balance, cash, income } from "./testdata.ts";

const YEAR = { end: "2025-12-31", months: 12, currency: "USD" };
const M = 1e6;
const found = (
  pages: Pages,
  figure: string,
  period: { end: string; months: number; currency: string } = YEAR,
) => findFigure(pages, figure, period).map((one) => one.value / (figure === "eps_diluted" ? 1 : M));
const isSure = (pages: Pages, figure: string) => findFigure(pages, figure, YEAR)[0]?.sure;

Deno.test("find: sales are the total, not the first line with the word", () => {
  const walmart = income(
    "2025-12-31/12",
    `Revenues:
     Net sales | 706,413
     Membership and other income | 6,750
     Total revenues | 713,163
     Cost of sales | 535,395`,
  );
  assertEquals([found(walmart, "revenue"), isSure(walmart, "revenue")], [[713_163], true]);
  // No line for it: sales without what they cost.
  assertEquals(found(walmart, "gross_profit"), [713_163 - 535_395]);
  const amex = income(
    "2025-12-31/12",
    `Total non-interest revenues | 54,881
     Net interest income | 17,348
     Total revenues net of interest expense | 72,229
     Total expenses | 53,186`,
  );
  assertEquals(found(amex, "revenue"), [72_229]);
  const services = income(
    "2025-12-31/12",
    "Net sales | 900\nService charges | 100\nTotal net sales and service charges | 1,000",
  );
  assertEquals(found(services, "revenue"), [1_000]);
  const oil = income("2025-12-31/12", "Sales | 900\nOther income | 9\nTotal sales and other income | 909");
  assertEquals(found(oil, "revenue"), [900]);
  const conoco = income(
    "2025-12-31/12",
    "Sales and other operating revenues | 58,944\nOther income | 2,604\nTotal revenues and other income | 61,548",
  );
  // Which of the two is meant, only the tag knows: Chevron's sales are the total.
  assertEquals([found(conoco, "revenue"), isSure(conoco, "revenue")], [[58_944, 61_548], false]);
  assertEquals(found(income("2025-12-31/12", "Consolidated sales revenue | 57,638"), "revenue"), [57_638]);
  const vertex = (lines: string) => found(income("2025-12-31/12", lines), "revenue");
  assertEquals(vertex("Product revenues, net | 12,001\nCost of sales | 1,651"), [12_001]);
  assertEquals(vertex("Product revenues, net | 90\nOther revenues | 10\nTotal revenues | 100"), [100]);
  // Lowe's prints everything again in parts of a hundred.
  const lowes = income(
    "2025-12-31/12",
    `Current Earnings:
     Net sales | 86,286
     Net earnings | 6,654
     Current Earnings (Percentages):
     Net sales | 100.00
     Expenses:
     Net earnings | 7.71`,
  );
  assertEquals([found(lowes, "revenue"), found(lowes, "net_income")], [[86_286], [6_654]]);
  const products = income("2025-12-31/12", "Net sales | 416,161\n> Products\nNet sales | 307,003");
  assertEquals(found(products, "revenue"), [416_161]);
});

Deno.test("find: a bank without a total has what it keeps of its interest and its other income, and is not sure", () => {
  const bank = income("2025-12-31/12", "Net interest income | 16,647\nTotal noninterest income | 11,893");
  assertEquals([found(bank, "revenue"), isSure(bank, "revenue")], [[28_540], false]);
});

Deno.test("find: profit is the company's own part", () => {
  const duke = income(
    "2025-12-31/12",
    `Net Income | 5,071
     Less: Net Income Attributable to NCI | 103
     Net Income | 4,968
     Less: Preferred Dividends | 56
     Net Income Available to Duke Energy Corporation Common Stockholders | 4,912`,
  );
  assertEquals([found(duke, "net_income"), isSure(duke, "net_income")], [[4_968], true]);
  const royalBank = income(
    "2025-12-31/12",
    `Net income | 20,369
     Net income attributable to:
     Shareholders | 20,362
     Non-controlling interests | 7
     Net income | 20,369
     Basic earnings per share (in dollars) | 14.10`,
  );
  assertEquals(found(royalBank, "net_income"), [20_362]);
  // Simon prints the total again on top of the comprehensive income: that is not the company's part.
  const simon = income(
    "2025-12-31/12",
    `CONSOLIDATED NET INCOME | 5,364
     Net income (loss) attributable to noncontrolling interests | 737
     Preferred dividends | 3
     NET INCOME ATTRIBUTABLE TO COMMON STOCKHOLDERS | 4,624
     BASIC AND DILUTED EARNINGS PER COMMON SHARE:
     Net income attributable to common stockholders - diluted (in dollars per share) | 14.17
     Consolidated Net Income | 5,364
     Comprehensive income attributable to common stockholders | 4,569`,
  );
  assertEquals([found(simon, "net_income"), isSure(simon, "net_income")], [[4_627, 4_624], false]);
  const partner = income(
    "2025-12-31/12",
    `Net income | 120
     Net income attributable to Partner Holdings | 20
     Net income attributable to common stockholders | 100`,
  );
  assertEquals([found(partner, "net_income"), isSure(partner, "net_income")], [[100], false]);
  const sap = income(
    "2025-12-31/12",
    `Profit after tax from continuing operations | 3,600
     Attributable to owners of parent | 3,634
     Attributable to non-controlling interests | (33)
     Profit (loss) after tax from discontinued operations | 2,363
     Profit after tax | 5,964
     Attributable to owners of parent | 6,139
     Attributable to non-controlling interests | (175)
     Earnings per share, basic (in Euro per share) | 5.26`,
  );
  assertEquals(found(sap, "net_income"), [6_139]);
  const both = income(
    "2025-12-31/12",
    "Net loss and comprehensive loss | (1,167)\nNet loss attributable to common stockholders, basic | (1,196)",
  );
  assertEquals(found(both, "net_income"), [-1_167]);
  const linde = income(
    "2025-12-31/12",
    `Net Income (Including Noncontrolling Interests) | 7,058
     Add: Noncontrolling interests | 160
     Net Income – Linde plc | 6,898`,
  );
  assertEquals([found(linde, "net_income"), isSure(linde, "net_income")], [[6_898], true]);
  const partners = income("2025-12-31/12", "Net income | 5,000\nNet income - general partner | 1");
  assertEquals(found(partners, "net_income"), [5_000]);
  const group = income("2025-12-31/12", "Net income | 5,000\nNet income - Alpha Group | 4,000");
  assertEquals([found(group, "net_income"), isSure(group, "net_income")], [[4_000], false]);
  const howmet = income(
    "2025-12-31/12",
    `Net income | 1,508
     Amounts Attributable to Howmet Aerospace Inc. Common Shareholders (J):
     Net income | 1,506`,
  );
  assertEquals(found(howmet, "net_income"), [1_508]);
  const bhp = income(
    "2025-12-31/12",
    "Profit after taxation | 11,143\nAttributable to non-controlling interests | 2,124\n" +
      "Attributable to BHP shareholders | 9,019",
  );
  assertEquals(found(bhp, "net_income"), [9_019]);
  // A trust, after which the profit is printed again below the profit per share: that is not what is left.
  const welltower = income(
    "2025-12-31/12",
    `Net income (loss) | 1,000
     Less: Net income (loss) attributable to noncontrolling interests | 60
     Net income (loss) attributable to common stockholders | 940
     Net income (loss) attributable to common stockholders (in dollars per share) | 1.40
     Net income (loss) | 1,000
     Total comprehensive income (loss) | 1,010`,
  );
  assertEquals(found(welltower, "net_income"), [940]);
  // Per-share lines with the words of the profit.
  const rtx = income(
    "2025-12-31/12",
    `Net income from continuing operations attributable to common shareowners | 5,216
     Net Income - Retained Earnings | 5,197
     Earnings (loss) per share attributable to common shareowners - diluted:
     Net income attributable to common shareowners | 3.50`,
  );
  assertEquals(found(rtx, "net_income"), [5_197]);
  const hsbc = income(
    "2025-12-31/12",
    `Profit for the year | 23,131
     Attributable to:
     – ordinary shareholders of the parent company | 21,102
     – other equity holders | 1,183
     – non-controlling interests | 846
     – profit for the year | 23,131`,
  );
  assertEquals([found(hsbc, "net_income").includes(22_285), isSure(hsbc, "net_income")], [true, false]);
  // The words on the SEC's page are not the ones the company printed.
  const western = income(
    "2025-12-31/12",
    `Net income (loss) from continuing operations | 1,643
     Net income (loss) from discontinued operations, net of taxes | 246
     Net income (loss) from continuing operations | 1,889`,
  );
  assertEquals([found(western, "net_income"), isSure(western, "net_income")], [[1_889], false]);
  assertEquals(
    found(income("2025-12-31/12", "Provision for income taxes | 690\nincome (loss) | 3,953"), "net_income"),
    [
      3_953,
    ],
  );
  // The words say it is a loss, so there are no brackets.
  const loss = income(
    "2025-12-31/12",
    "Net loss | 100\nNet loss per share:\nDiluted (in dollars per share) | 1.20",
  );
  assertEquals([found(loss, "net_income"), found(loss, "eps_diluted")], [[-100], [-1.2]]);
  assertEquals(found(income("2025-12-31/12", "Net loss | (100)"), "net_income"), [-100]);
  assertEquals(found(income("2025-12-31/12", "Net income (loss) | 100"), "net_income"), [100]);
});

Deno.test("find: profit per share, under its many headings", () => {
  const cases: Array<[string, number[]]> = [
    [
      "Assuming dilution:\nTotal (in dollars per share) | 11.17\nBasic:\nTotal (in dollars per share) | 11.36",
      [11.17],
    ],
    [
      "EARNINGS PER SHARE:\nDiluted (in dollars per share) | 18.21\n" +
      "WEIGHTED AVERAGE SHARES:\nDiluted (in shares) | 444",
      [18.21],
    ],
    // One amount for both (Exxon).
    ["Earnings (loss) per common share (in dollars per share) | 6.70", [6.7]],
    [
      "Earnings per share from continuing operations - assuming dilution (in dollars per share) | 6.94\n" +
      "Earnings per share from discontinued operations - assuming dilution (in dollars per share) | 0.42\n" +
      "Total earnings per share—assuming dilution (in dollars per share) | 7.36",
      [7.36],
    ],
    // Schwab's heading is no number of shares.
    [
      "Weighted-Average Common Shares Outstanding:\nDiluted (in shares) | 1,733\n" +
      "Earnings Per Common Shares Outstanding:\nDiluted (in USD per share) | 1.62",
      [1.62],
    ],
    // Constellation's average, and a whole number beside a year with cents (HCA).
    ["Earnings per average common share:\nDiluted (in dollars per share) | 7.40", [7.4]],
    ["Diluted earnings per share | 22\nDiluted earnings per share | 22", []],
    [
      "Less: Earning allocated to participating securities, diluted | 0\n" +
      "Earnings per share applicable to common shareholders:\nDiluted (usd per share) | 7.40",
      [7.4],
    ],
    // Sanofi, without and with the business it sold.
    [
      "Diluted earnings per share (in euros per share) | 4.03\n" +
      "Diluted earnings (loss) per share from discontinued operations | 2.34\n" +
      "Diluted earnings (loss) per share | 6.37",
      [6.37],
    ],
    ["Diluted earnings per share | 5.00\nCore diluted earnings per share | 5.60", []],
    ["Class A, diluted (in dollars per share) | 5.00\nClass B, diluted (in dollars per share) | 0.05", []],
    // Two amounts under the same words: nothing is said.
    ["Diluted (in dollars per share) | 1.00\nDiluted (in dollars per share) | 2.00", []],
  ];
  for (const [lines, eps] of cases) assertEquals(found(income("2025-12-31/12", lines), "eps_diluted"), eps);
  const hca = income("2024-12-31/12 2025-12-31/12", "Diluted earnings per share | 22 | 28.33");
  assertEquals(found(hca, "eps_diluted", { ...YEAR, end: "2024-12-31" }), [22]);
});

Deno.test("find: cash from operations holds the parts that were sold, and equipment is what was paid", () => {
  const honeywell = cash(
    "2025-12-31/12",
    `Net cash provided by operating activities from continuing operations | 6,075
     Net cash provided by operating activities from discontinued operations | 333
     Net cash provided by operating activities | 6,408
     Capital expenditures | (986)`,
  );
  assertEquals([found(honeywell, "operating_cash_flow"), isSure(honeywell, "operating_cash_flow")], [
    [6_408],
    true,
  ]);
  assertEquals(found(honeywell, "capex"), [986]);
  const ge = cash(
    "2025-12-31/12",
    "Adjustments to reconcile net income to net cash from operating activities | 5",
  );
  assertEquals(found(ge, "operating_cash_flow"), []);
  // The lines of others that go into it, and what is left after interest and tax.
  const unilever = cash(
    "2025-12-31/12",
    "Cash flow from operating activities | 11,561\nIncome tax paid | (2,135)\n" +
      "Net cash flow from operating activities | 9,426",
  );
  assertEquals([found(unilever, "operating_cash_flow"), isSure(unilever, "operating_cash_flow")], [
    [9_426],
    true,
  ]);
  const amd = cash(
    "2025-12-31/12",
    `Cash Provided by (Used in) Operating Activity, Continuing Operation | 6,493
     Cash Provided by (Used in) Operating Activity, Discontinued Operation | 1,216
     Cash Provided by (Used in) Operating Activity, Including Discontinued Operation, Total | 7,709`,
  );
  assertEquals([found(amd, "operating_cash_flow"), isSure(amd, "operating_cash_flow")], [[7_709], true]);
  assertEquals(
    found(cash("2025-12-31/12", "Change in cash from operating activities | 11,185"), "operating_cash_flow"),
    [11_185],
  );
  assertEquals(
    found(
      cash("2025-12-31/12", "Cash provided by operations - continuing operations | 13,971"),
      "operating_cash_flow",
    ),
    [13_971],
  );
  // The part that was sold stands under a heading of its own (AT&T).
  const att = cash(
    "2025-12-31/12",
    `Net Cash Provided by Operating Activities from Continuing Operations | 35,812
     Cash flows from Discontinued Operations:
     Cash (used in) provided by operating activities | (3,789)`,
  );
  assertEquals([found(att, "operating_cash_flow"), isSure(att, "operating_cash_flow")], [[35_812], false]);
  assertEquals(
    found(cash("2025-12-31/12", "Net cash used in operating activities | 200"), "operating_cash_flow"),
    [
      -200,
    ],
  );
  const both = "Net cash (used in) provided by operating activities | 200";
  assertEquals(found(cash("2025-12-31/12", both), "operating_cash_flow"), [200]);
});

Deno.test("find: a tax printed as something paid", () => {
  const boeing = income(
    "2025-12-31/12",
    `Earnings/(loss) before income taxes | 2,635
     Income tax (expense)/benefit | (397)
     Net earnings/(loss) | 2,238`,
  );
  assertEquals(found(boeing, "income_tax"), [397]);
});

Deno.test("find: equity without the part of others, cash without what is locked, all the lines of debt", () => {
  const at = balance(
    "2025-12-31",
    `Cash and cash equivalents (includes $5 of a subsidiary) | 18,234
     Restricted cash | 400
     Total Assets | 420,198
     Debt maturing within one year | 9,011
     Long-Term Debt | 127,089
     Deferred income taxes | 60,000
     Noncontrolling interest | 15,958
     Total stockholders’ equity | 126,491`,
  );
  assertEquals(found(at, "cash"), [18_234]);
  // The words leave open whether the total is meant.
  assertEquals(found(at, "equity"), [110_533, 126_491]);
  assertEquals(found(at, "total_assets"), [420_198]);
  const [debt] = findFigure(at, "debt_total", YEAR);
  assertEquals([debt!.value, debt!.sure, debt!.atLeast], [136_100 * M, false, true]);
  const exxon = balance(
    "2025-12-31",
    "ExxonMobil share of equity | 259,386\nNoncontrolling interests | 7,240\nTotal Equity | 266,626",
  );
  assertEquals([found(exxon, "equity"), isSure(exxon, "equity")], [[259_386], true]);
});

Deno.test("find: unsold goods and unpaid bills, not what is due later or to somebody else", () => {
  const nvidia = balance(
    "2025-12-31",
    "Accounts receivable, net | 38,466\nInventories | 21,403\nPrepaid expenses | 3,000\nOther assets | 9,000",
  );
  assertEquals([found(nvidia, "inventory"), isSure(nvidia, "inventory")], [[21_403], true]);
  assertEquals([found(nvidia, "receivables"), isSure(nvidia, "receivables")], [[38_466], true]);
  const apple = balance(
    "2025-12-31",
    `Accounts receivable, net | 39,777
     Vendor non-trade receivables | 33,180
     Inventories | 5,718
     Non-current inventories | 77
     Common stock | 93,568`,
  );
  assertEquals([found(apple, "receivables"), found(apple, "inventory")], [[39_777], [5_718]]);
  const lender = balance("2025-12-31", "Finance receivables, net | 90,000\nPreferred stock | 10");
  assertEquals([found(lender, "receivables"), found(lender, "inventory")], [[], []]);
});

Deno.test("find: the right column, by its length, its day and its currency", () => {
  const quarter = income("2025-09-30/3 2024-09-30/3 2025-09-30/9 2024-09-30/9", "Net sales | 1 | 2 | 3 | 4");
  const at = (end: string, months: number, currency = "USD") =>
    found(quarter, "revenue", { end, months, currency });
  assertEquals([at("2025-09-30", 3), at("2024-09-28", 9), at("2025-09-30", 12)], [[1], [4], []]);
  assertEquals(at("2025-09-30", 3, "EUR"), []);
  const taiwan = income(
    "2025-12-31/12/TWD 2025-12-31/12/USD",
    "NET REVENUE | 3,809,054 | 121,423",
    "Profit or loss $ in Millions, $ in Millions",
  );
  assertEquals(found(taiwan, "revenue", { ...YEAR, currency: "TWD" }), [3_809_054]);
});

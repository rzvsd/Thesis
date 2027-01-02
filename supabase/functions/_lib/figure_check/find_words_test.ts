// The companies' own words for the four main numbers, one company or two for each. The amounts are from their reports.
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { findFigure, type Pages } from "./find.ts";
import { cash, income, page } from "./testdata.ts";

const YEAR = { end: "2025-12-31", months: 12, currency: "USD" };
const M = 1_000_000;
// A line that leaves something open stands with "?" behind its amount.
const said = (pages: Pages, figure: string, unit = M) =>
  findFigure(pages, figure, YEAR).map((one) =>
    `${Math.round((one.value / unit) * 100) / 100}${one.sure ? "" : "?"}`
  );

Deno.test("find: words for the sales", () => {
  const cases: Array<[string, string[]]> = [
    // Elevance and Ameriprise print two totals: neither is sure.
    [
      "Premiums | 164,592\nTotal operating revenue | 197,584\nNet investment income | 2,029\nTotal revenues | 199,125",
      ["197584?", "199125?"],
    ],
    // Under the same words, or with one that cannot be read, nothing tells which one it is.
    ["Total revenues | 100\nTotal revenues | 1,000", []],
    ["Total revenue | 100\nTotal Revenues | 1,000", []],
    ["Net sales (1) to affiliates | 100", []],
    ["Railway operating revenues | 12,180", ["12180?"]],
    ["Net sales and operating revenues | 20,322\nCost of sales | 16,000", ["20322"]],
    ["Total income and other revenues | 2,378", ["2378?"]],
    ["Total service revenues and vehicle sales | 4,647", ["4647?"]],
    ["Net sales and other revenues | 9,911", ["9911"]],
    // What MPLX earns from leases is a part.
    [
      "Sales-type lease revenue | 540\nTotal revenues and other income | 12,998",
      ["12998?"],
    ],
    // ING and Lloyds, with the number of a note behind the words.
    ["Net interest income 20 | 14,563\nTotal income | 23,040", ["23040?"]],
    ["Total income | 23,040", []],
    ["Net interest income | 500\nTotal non-interest income | 300\nTotal net income | 200", ["800?"]],
  ];
  for (const [lines, amounts] of cases) {
    assertEquals(said(income("2025-12-31/12", lines), "revenue"), amounts);
  }
});

Deno.test("find: words for the profit", () => {
  const cases: Array<[string, string[]]> = [
    // American Tower's "basic" is the profit behind that figure per share, and "net loss (income)" has its sign.
    [
      "Net income | 2,628\nNet loss (income) attributable to noncontrolling interests | (98)\n" +
      "Net income attributable to American Tower Corporation common stockholders | 2,530",
      ["2530?"],
    ],
    [
      "Net income | 2,628\nNet (income) loss attributable to noncontrolling interests | (98)",
      ["2530?"],
    ],
    // Entergy's page adds the word for the total.
    [
      "Net Income (Loss), Including Portion Attributable to Noncontrolling Interest | 1,773\n" +
      "Preferred dividend requirements and net income attributable to noncontrolling interests | 15\n" +
      "Net Income (Loss) Available to Common Stockholders, Basic, Total | 1,758",
      ["1758?"],
    ],
    ["Net earnings | 2,300\nNet earnings common stockholders | 2,293", ["2300"]],
    // Dominion prints the profit per share under the same words.
    [
      "Net income attributable to Dominion Energy | 2,998\nNet income attributable to Dominion Energy | 3.45",
      ["2998"],
    ],
    ["Net income | 1,166\nNet income (in US dollars) | 1,166", ["1166"]],
    // Tenaris calls its shareholders their equity, and prints the total again.
    [
      "Income for the year | 1,973\nAttributable to:\nShareholders' equity | 1,933\n" +
      "Non-controlling interests | 40\nIncome for the year | 1,973",
      ["1933"],
    ],
    ["Owners of the parent | 1,292", ["1292?"]],
    // Elevance and Sun Life.
    [
      "Net income | 5,667\nNet loss (income) attributable to noncontrolling interests | (5)\nShareholders' net income | 5,662",
      [
        "5662",
      ],
    ],
    // Sempra takes the part of others off with a minus before it.
    [
      "Net income | 2,056\nEarnings attributable to noncontrolling interests | (222)\n" +
      "Earnings attributable to common shares | 1,796",
      ["2278?", "1834?", "1796?"],
    ],
    // JD.com repeats the total above its comprehensive income.
    [
      "Net income | 45\nNet income attributable to non-controlling interests | 4\nNet income | 45",
      ["41?"],
    ],
  ];
  for (const [lines, amounts] of cases) {
    assertEquals(said(income("2025-12-31/12", lines), "net_income"), amounts, lines);
  }
});

Deno.test("find: words for the cash from operations", () => {
  const cases: Array<[string, string[]]> = [
    ["Net operating cash | 3,452", ["3452"]],
    // Becton Dickinson prints no total, only what goes on: nothing is said.
    ["Net cash provided by continuing operating activities | 2,773", []],
    // A total that holds what was sold too.
    [
      "Net cash provided by continuing operating activities | 2,000\nNet cash provided by discontinued operating activities | 500\n" +
      "Net cash provided by operating activities | 2,500\nNet cash used for investing activities | (100)",
      ["2500"],
    ],
    ["Total Net Cash Flow from Operating Activities (1) | 34,800", ["34800"]],
    // nVent's total stands under the words of what goes on: the third line is the sum of the two above it.
    [
      "Net cash provided by (used for) operating activities of continuing operations | 649.0\n" +
      "Net cash provided by (used for) operating activities of discontinued operations | (183.8)\n" +
      "Net cash provided by (used for) operating activities of continuing operations | 465.2",
      ["465.2?"],
    ],
    // Cash used, printed without brackets, is below zero.
    [
      "Net cash used in operating activities of continuing operations | 100\n" +
      "Net cash used in operating activities of discontinued operations | 20\n" +
      "Net cash used in operating activities during the period | 120",
      ["-120?"],
    ],
    // It is not the sum: nothing tells which line is the whole, and nothing is said.
    [
      "Net cash provided by (used for) operating activities of continuing operations | 649.0\n" +
      "Net cash provided by (used for) operating activities of discontinued operations | (183.8)\n" +
      "Net cash provided by (used for) operating activities of continuing operations | 480.0",
      [],
    ],
    [
      "Cash flows from (used in) operations | 40,000\nCash flow from operating activities | 33,000",
      ["33000"],
    ],
  ];
  for (const [lines, amounts] of cases) {
    assertEquals(said(cash("2025-12-31/12", lines), "operating_cash_flow"), amounts, lines);
  }
});

Deno.test("find: words for the profit per share", () => {
  const cases: Array<[string, string[]]> = [
    // DoorDash and Cardinal Health call it a number of shares.
    [
      "Net loss per share attributable to common stockholders, diluted (in shares) | (1.42)\n" +
      "Weighted-average number of shares used to compute net loss per share, diluted (in shares) | 392,948",
      ["-1.42"],
    ],
    [
      "Earnings per common share attributable to Cardinal Health, Inc.:\nDiluted (in shares) | 2.38\n" +
      "Diluted (in shares) | 233,000",
      ["2.38"],
    ],
    ["Diluted earnings per share (continuing and discontinued) | 0.59", ["0.59"]],
    // NetEase prints it for one share and for the five that trade together in America.
    ["Net income per share, diluted | 10.50\nNet income per ADS, diluted | 52.50", ["10.5"]],
    ["Net income per ADS, diluted | 52.50", ["52.5"]],
    // Exelon names only what goes on, Baker Hughes only its Class A.
    ["Diluted earnings per average common share from continuing operations | 2.75", ["2.75?"]],
    ["> Common Class A\nDiluted income per Class A common share | 2.60", ["2.6?"]],
    // BHP's whole page stands under this heading.
    [
      "Continuing operations:\nProfit after taxation from Continuing and Discontinued operations | 11,143\n" +
      "Diluted earnings per ordinary share (cents) | 1.774",
      ["1.77?"],
    ],
    [
      "> Common Class A\nDiluted income per Class A common share | 2.60\n" +
      "> Common Class B\nDiluted income per Class B common share | 0.26",
      ["2.6?"],
    ],
    [
      "Income per share from continuing operations - diluted | 2.00\n" +
      "Loss per share from discontinued operations - diluted | (0.50)\nNet income per share | 1.50",
      ["1.5?"],
    ],
    [
      "Income per share from continuing operations:\nDiluted | 2.00\n" +
      "Loss per share from discontinued operations:\nDiluted | (0.50)\nNet income per share | 1.50",
      [],
    ],
    // Ingersoll Rand says "basic" twice.
    ["Basic earnings per share | 1.74\nBasic earnings per share | 1.73", ["1.73?"]],
    ["Basic earnings per share | 1.74\nBasic loss per share of a part | 0.10", []],
    ["Class A:\nEarnings per share, basic | 3.00\nClass B:\nEarnings per share, basic | 2.70", []],
  ];
  for (const [lines, amounts] of cases) {
    assertEquals(
      said({ income: page("Income - USD ($) $ in Millions", "2025-12-31/12", lines) }, "eps_diluted", 1),
      amounts,
      lines,
    );
  }
});

Deno.test("find: sales, profit and cash under a company's own words", () => {
  const sales: Array<[string, string[]]> = [
    // HF Sinclair, with the number of a note.
    ["Sales and other revenues (Note 4) | 26,869\nTotal cost of sales | 24,568", ["26869"]],
    // JFrog, Kymera and Mid-America Apartment: the one amount above the costs.
    ["Total subscription revenue | 531\nTotal cost of revenue | 123", ["531?"]],
    ["Collaboration revenue | 39\nResearch and development expenses | 300", ["39?"]],
    ["Rental and other property revenues | 2,209\nOperating expenses | 500", ["2209?"]],
    // Two amounts are two parts, and what a company earns on its money is no sales.
    ["Subscription revenue | 100\nSupport revenue | 50\nCost of revenue | 60", []],
    ["Subscription revenue | 100\nSupport revenue | 100\nCost of revenue | 60", []],
    ["Interest revenue | 100\nInterest expense | 60", []],
    ["Collaboration revenue | 39", []],
    // Brown-Forman: sales, the excise taxes, and what is left.
    ["Sales | 5,082\nExcise taxes | 1,154\nNet sales | 3,928\nCost of sales | 1,550", ["3928?"]],
    ["Sales | 5,082\nOther | 1,000\nNet sales | 3,928\nCost of sales | 1,550", []],
  ];
  for (const [lines, amounts] of sales) {
    assertEquals(
      said({ income: page("Income - USD ($) $ in Millions", "2025-12-31/12", lines) }, "revenue", M),
      amounts,
      lines,
    );
  }
  // Smith & Nephew.
  assertEquals(
    said(
      {
        income: page(
          "Income - USD ($) $ in Millions",
          "2025-12-31/12",
          "Profit before taxation | 779\nAttributable profit for the year | 625",
        ),
      },
      "net_income",
      M,
    ),
    ["625"],
  );
  // SQM prints the cash from its business before interest and tax, and after them.
  const twice = "Net cash generated from operating activities | 1,603\n" +
    "Net cash generated from (used in) operating activities | 1,274";
  assertEquals(
    said({ cash: page("Cash - USD ($) $ in Millions", "2025-12-31/12", twice) }, "operating_cash_flow", M),
    ["1274?"],
  );
});

Deno.test("find: the profit per share under a stale heading, in shares and without cents", () => {
  const eps = (lines: string, currency = "USD") =>
    findFigure(
      { income: page(`Income - ${currency} $ in Millions`, "2025-12-31/12", lines) },
      "eps_diluted",
      { ...YEAR, currency },
    ).map((one) => `${one.value}${one.sure ? "" : "?"}`);
  // The New York Times: the heading of the share counts still stands above it.
  assertEquals(
    eps(
      "Average number of common shares outstanding:\nDiluted (in shares) | 164,943\n" +
        "Diluted earnings per share attributable to common stockholders (in USD per share) | 2.09",
    ),
    ["2.09"],
  );
  // CACI.
  assertEquals(eps("Diluted earnings per share (in dollars per shares) | 24.16"), ["24.16"]);
  // Kaspi: tenge have no cents. In dollars such a line is a number of shares.
  const whole = "Earnings per share:\nBasic (KZT) | 5,631\nDiluted (KZT) | 5,592";
  assertEquals(eps(whole, "KZT"), ["5592?"]);
  assertEquals(eps("Earnings per share:\nDiluted | 5,592"), []);
  // With cents it is as sure as in dollars.
  assertEquals(eps("Earnings per share:\nDiluted | 2.35", "EUR"), ["2.35"]);
});

Deno.test("find: the software a company builds for itself, below its equipment, is a second reading", () => {
  const read = (lines: string) =>
    said({ cash: page("Cash - USD ($) $ in Millions", "2025-12-31/12", lines) }, "capex", M);
  // RingCentral: the equipment alone, and both lines together.
  assertEquals(
    read("Purchases of property and equipment | (30)\nCapitalized internal-use software | (63)"),
    ["30", "93?"],
  );
  // Doximity's words.
  assertEquals(
    read("Purchases of property and equipment | (1)\nInternal-use software development costs | (9)"),
    ["1", "10?"],
  );
  // Etsy's words, and Jack Henry's two lines.
  assertEquals(
    read("Purchases of property and equipment | (15)\nWebsite and app development | (39)"),
    ["15", "54?"],
  );
  assertEquals(
    read("Capital expenditures | (67)\nPurchased software | (4)\nComputer software developed | (184)"),
    ["67", "255?"],
  );
  // What software cost in the profit, or brought in, is no spending. Nor is a business that makes software.
  const not = [
    "Amortization of capitalized software | 12",
    "Proceeds from sale of software | 4",
    "Acquisition of software business, net of cash | (50)",
    // RingCentral's note below the statement: bought and not paid yet.
    "Equipment and capitalized internal-use software purchased and unpaid at period end | 6",
    "Stock-based compensation included in capitalized software development costs | 3",
  ];
  for (const line of not) {
    assertEquals(read(`Purchases of property and equipment | (30)\n${line}`), ["30"], line);
  }
  assertEquals(read("Purchases of property and equipment | (30)"), ["30"]);
});

Deno.test("find: the company's own part of the profit under four more wordings", () => {
  const read = (lines: string) =>
    said({ income: page("Income - USD ($) $ in Millions", "2025-12-31/12", lines) }, "net_income", M);
  // Antero Resources: "and comprehensive income" in the middle of every line.
  assertEquals(
    read(
      "Net income and comprehensive income including noncontrolling interests | 675\n" +
        "Less: net income and comprehensive income attributable to noncontrolling interests | 40\n" +
        "Net income and comprehensive income attributable to Antero Resources Corporation | 634",
    ),
    ["634"],
  );
  // Affiliated Managers.
  assertEquals(
    read(
      "Net income | 904\nNet income (non-controlling interests) | (187)\nNet income (controlling interest) | 717",
    ),
    ["717"],
  );
  // Old Republic.
  assertEquals(
    read(
      "Net Income (Loss), Including Portion Attributable to Noncontrolling Interest | 942\n" +
        "Net income to shareholders | 935",
    ),
    ["935"],
  );
  // Kinetik: the part of the unit holders is not the company's, and the total is not either.
  assertEquals(
    read(
      "Net income including noncontrolling interest | 526\n" +
        "Net income attributable to Common Unit limited partners | 348\n" +
        "Net income attributable to holders of Class A Common Stock | 178",
    ),
    ["178?"],
  );
});

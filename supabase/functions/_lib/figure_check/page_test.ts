import { assertEquals } from "jsr:@std/assert@1.0.13";
import { dayOf, type Listed, numberOf, pageList, parsePage, statementOf, statementsIn } from "./page.ts";
import { page, pageHtml } from "./testdata.ts";

Deno.test("page: days and numbers", () => {
  assertEquals(["Dec. 27, 2025", "May 31, 2026", "12 Months Ended"].map(dayOf), [
    "2025-12-27",
    "2026-05-31",
    null,
  ]);
  assertEquals(["$ (1,234)", "0.05", "[1]", " ", "$ 3.30", "€ 32,667.3"].map(numberOf), [
    -1234,
    0.05,
    null,
    null,
    3.3,
    32667.3,
  ]);
});

Deno.test("page: the scale of money and of shares, in the wording of today and of 2011", () => {
  const units = (title: string) => {
    const { unit, shareUnit, currency } = page(title, "2025-12-31/12", "Net sales | 1");
    return [unit, shareUnit, currency];
  };
  assertEquals(units("Income - USD ($) shares in Millions, $ in Millions"), [1e6, 1e6, "USD"]);
  assertEquals(units("Income - EUR (€) € in Millions"), [1e6, 1, "EUR"]);
  assertEquals(
    units("Income (USD $) In Millions, except Share data in Thousands, unless otherwise specified"),
    [
      1e6,
      1e3,
      null,
    ],
  );
  assertEquals(units("Income - USD ($)"), [1, 1, "USD"]);
  // Two currencies in two scales: no amount can be read.
  assertEquals(units("Income ¥ in Millions, $ in Thousands")[0], 0);
});

Deno.test("page: the currency is no word in brackets", () => {
  const currencyOf = (title: string) =>
    parsePage(pageHtml(title, "2025-12-31/12", "Net loss | (1)"))!.currency;
  assertEquals(
    ["STATEMENTS OF NET (LOSS) - USD ($)", "Income - CHF (SFr) SFr in Millions", "NET (LOSS)"].map(
      currencyOf,
    ),
    ["USD", "CHF", null],
  );
});

Deno.test("page: a line keeps the heading it stands under, and says when it cannot be read", () => {
  const parsed = page(
    "Income - USD ($) $ in Millions",
    "2025-12-31/12 2024-12-31/12",
    `Net income attributable to:
     Shareholders | 20,362 | 16,230
     > Bank
     Net income | 5 | 4`,
  );
  const [heading, own, part] = parsed.rows;
  assertEquals([heading!.values, own!.under, own!.values], [[null, null], "Net income attributable to:", [
    20362,
    16230,
  ]]);
  assertEquals([own!.part, part!.part], [false, true]);

  const html = pageHtml("Income - USD ($)", "2025-12-31/12 2024-12-31/12", "Net sales | 10 | 9");
  const less = parsePage(html.replace(/<td class="nump">9<span><\/span><\/td>/, ""))!;
  assertEquals([less.skipped, less.rows[0]!.unread, less.rows[0]!.values], [1, true, [null, null]]);
  // An empty cell for a footnote is no value.
  const footnote = parsePage(
    html.replace('<td class="nump">10', '<td class="th"><sup></sup></td><td class="nump">10'),
  )!;
  assertEquals([footnote.skipped, footnote.rows[0]!.values], [0, [10, 9]]);
});

Deno.test("page: which statement a page is, by its name", () => {
  const names: Record<string, string | null> = {
    "Consolidated Results of Operations for the Years Ended December 31": "income",
    "CONSOLIDATED STATEMENTS OF OPERATIONS AND COMPREHENSIVE LOSS": "income",
    "CONSOLIDATED STATEMENTS OF COMPREHENSIVE INCOME": null,
    "Income Taxes": null,
    "Net Income Per Common Share": null,
    "Consolidated Balance Sheets (Parenthetical)": null,
    "Consolidated Statements of Financial Condition": "balance",
    "Cash flow statement": "cash",
    "Consolidated Statements of Changes in Stockholders Equity": null,
    "Document and Entity Information": "cover",
  };
  assertEquals(
    Object.fromEntries(Object.keys(names).map((name) => [name, statementOf(name) as string | null])),
    names,
  );
});

Deno.test("page: the first statement of each kind, notes and subsidiaries left aside", () => {
  const list = (...names: string[]): Listed[] =>
    names.map((name, k) => ({ name, file: `R${k + 1}.htm`, number: k + 1, isStatement: null }));
  const picked = (...names: string[]) =>
    statementsIn(list(...names)).map(({ on, number }) => `${on} ${number}`);
  assertEquals(
    picked(
      "Cover",
      "Statements of Operations - American Airlines Group Inc.",
      "Balance Sheets - American Airlines Group Inc.",
      "Statements of Cash Flows - American Airlines Group Inc.",
      "Statements of Operations - American Airlines, Inc.",
      "Balance Sheets - American Airlines, Inc.",
    ),
    ["cover 1", "income 2", "balance 3", "cash 4"],
  );
  // ServiceNow has no income statement by another name.
  assertEquals(picked("Cover", "Balance Sheets", "Statements of Comprehensive Income"), [
    "cover 1",
    "income 3",
    "balance 2",
  ]);
  const [note] = pageList(
    "<Report a='1'><LongName>0009 - Disclosure - Results of Operations</LongName>" +
      "<ShortName>Results of Operations</ShortName><HtmlFileName>R9.htm</HtmlFileName></Report>" +
      "<Report><ShortName>Old page</ShortName><XmlFileName>R3.xml</XmlFileName></Report>",
  );
  assertEquals([note!.isStatement, statementsIn([note!])], [false, []]);
});

Deno.test("page: the footnotes below the lines are not lines", () => {
  const lines = "Profit of the period attributable to:\nEquity holders of AB InBev | 6,837";
  const html = pageHtml("Income Statement - USD ($) $ in Millions", "2025-12-31/12", lines).replace(
    "</table>",
    '<tr><td colspan="6"></td></tr><tr><td class="fn">[1]</td><td colspan="5">Restated.</td></tr></table>',
  );
  const read = parsePage(html)!;
  assertEquals([read.rows.length, read.skipped], [2, 0]);
});

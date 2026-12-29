import { assertEquals } from "jsr:@std/assert@1.0.13";
import { type Balance, readBalance } from "./balance.ts";
import { balance } from "./testdata.ts";

const DAY = "2025-12-31";
/** What the balance sheet of these lines says, in millions. */
function read(lines: string): Partial<Record<"cash" | "invested" | "debt", number>> & { all: Balance } {
  const all = readBalance(balance(DAY, lines).balance, DAY, "USD")!;
  const of = (one: { value: number } | undefined) => one && one.value / 1e6;
  return { cash: of(all.cash), invested: of(all.invested), debt: of(all.debt), all };
}
const figures = (lines: string) => {
  const { cash, invested, debt } = read(lines);
  return [cash, invested, debt];
};

const OWNERS = "Total shareholders' equity | 100\nTotal liabilities and shareholders' equity | 200";

// Coca-Cola, 2025.
const COCA_COLA = `Cash and cash equivalents | 10,270
Short-term investments | 3,602
Total Cash, Cash Equivalents and Short-Term Investments | 13,872
Marketable securities | 1,934
Trade accounts receivable, less allowances of $495 | 3,038
Inventories | 4,425
Prepaid expenses and other current assets | 2,433
Assets held for sale | 5,342
Total Current Assets | 31,044
Equity method investments | 20,235
Goodwill | 53,537
Total Assets | 104,816
Accounts payable and accrued expenses | 14,813
Loans and notes payable | 1,551
Current maturities of long-term debt | 1,822
Accrued income taxes | 525
Liabilities held for sale | 2,570
Total Current Liabilities | 21,281
Long-term debt | 42,119
Other noncurrent liabilities | 4,735
Deferred income tax liabilities | 2,406
Total Equity | 34,275
Total Liabilities and Equity | 104,816`;

Deno.test("balance: both lines of investments, and every line of debt (Coca-Cola)", () => {
  const { cash, invested, debt, all } = read(COCA_COLA);
  assertEquals([cash, invested, debt], [10270, 5536, 45492]);
  assertEquals(all.invested!.lines, ["Short-term investments", "Marketable securities"]);
  assertEquals([all.isDebtTied, all.hasDuePart, all.isUnsorted], [true, true, false]);
});

Deno.test("balance: investments inside the cash are not counted again (Target)", () => {
  const target = `Cash and cash equivalents | 5,488
Inventory | 12,304
Other current assets | 2,213
Total current assets | 20,005
Operating lease assets | 39,485
Total assets | 59,490
Accounts payable | 12,622
Accrued and other current liabilities | 6,478
Current portion of long-term debt and other borrowings | 2,130
Total current liabilities | 21,230
Long-term debt and other borrowings | 14,326
Noncurrent operating lease liabilities | 3,462
Other noncurrent liabilities | 4,307
Total noncurrent liabilities | 22,095
Total shareholders' investment | 16,165
Total liabilities and shareholders' investment | 59,490`;
  assertEquals(figures(target), [5488, 0, 16456]);
  assertEquals(read(target).all.isDebtTied, true);
});

Deno.test("balance: a debt printed only for the parts of the company is their sum (General Motors)", () => {
  const page = balance(
    DAY,
    `Cash and cash equivalents | 20,945
Marketable debt securities | 6,724
Accounts and notes receivable, net | 13,054
Inventories | 14,467
Other current assets | 8,312
Total current assets | 108,767
Property, net | 172,517
Total Assets | 281,284
Accounts payable (principally trade) | 23,919
Accrued liabilities | 33,754
Total current liabilities | 93,342
Pensions and other liabilities | 30,164
Total Liabilities | 218,116
Total Equity | 63,168
Total Liabilities and Equity | 281,284
> Automotive
Short-term debt and current portion of long-term debt | 656
Long-term debt | 15,591
> GM Financial
GM Financial receivables, net | 45,266
Short-term debt and current portion of long-term debt | 35,012
Long-term debt | 79,018`,
  ).balance!;
  const names: Array<[RegExp, string]> = [[/^Short-term debt/, "DebtCurrent"], [
    /^Long-term debt/,
    "LongTermDebt",
  ]];
  for (const row of page.rows) {
    row.tag = `us-gaap:${names.find(([label]) => label.test(row.label))?.[1] ?? row.label}`;
  }
  const { cash, invested, debt, isDebtTied, hasDuePart } = readBalance(page, DAY, "USD")!;
  assertEquals([cash, invested, debt].map((one) => one!.value / 1e6), [20945, 6724, 130277]);
  assertEquals([isDebtTied, hasDuePart], [true, true]);
});

Deno.test("balance: long-term debt that stands beside the owners, before the rest (NextEra)", () => {
  const nextEra = `Cash and cash equivalents | 600
Other | 6,808
Total current assets | 7,408
Goodwill | 110,283
TOTAL ASSETS | 117,691
Total common shareholders' equity | 37,005
Noncontrolling interests | 4,355
Total equity | 41,360
Redeemable noncontrolling interests | 487
Long-term debt | 37,543
Total capitalization | 79,390
Commercial paper | 2,516
Other short-term debt | 400
Current portion of long-term debt | 2,124
Accounts payable | 8,813
Total current liabilities | 13,853
Asset retirement obligations | 24,448
Total other liabilities and deferred credits | 24,448
TOTAL CAPITALIZATION AND LIABILITIES | 117,691`;
  assertEquals(figures(nextEra), [600, 0, 42583]);
});

Deno.test("balance: the parts of a printed total debt are debt, whatever they are called (Kinder Morgan)", () => {
  const kinder = `Cash and cash equivalents | 63
Restricted deposits | 46
Other current assets | 2,645
Total current assets | 2,754
Investments | 69,994
Total Assets | 72,748
Current portion of debt | 1,226
Accounts payable | 3,096
Total current liabilities | 4,322
Outstanding | 30,597
Debt fair value adjustments | 180
Total long-term debt | 30,777
Deferred income taxes | 5,200
Total Liabilities | 40,299
Total Stockholders' Equity | 32,449
Total Liabilities and Stockholders' Equity | 72,748`;
  assertEquals(figures(kinder), [63, 0, 32003]);
});

Deno.test("balance: what is no cash and no investment, though it sounds like it", () => {
  const lines = `Cash and cash equivalents | 20
Cash held in a fiduciary capacity | 30
Restricted cash | 5
Marketable securities | 10
Held for sale | 7
Loans held for sale | 8
Total current assets | 80
Investments | 120
Total assets | 200
Accounts payable | 40
Notes payable to suppliers and deferred revenue | 60
Total liabilities | 100
${OWNERS}`;
  assertEquals(figures(lines).slice(0, 2), [20, 10]);
});

Deno.test("balance: lines that do not add up to the printed total give no cash", () => {
  const lines = `Cash and cash equivalents | 20
Inventories | 30
Total current assets | 80
Total assets | 200
Long-term debt | 100
Total liabilities | 100
${OWNERS}`;
  assertEquals(figures(lines), [undefined, undefined, 100]);
});

Deno.test("balance: a page that is not split in short and long term gives its one plain line of cash", () => {
  const rest = `Real estate | 180\nTotal assets | 200\nMortgages payable | 60\nTerm loans, net | 40
Total liabilities | 100\n${OWNERS}`;
  const landlord = read(`Cash and cash equivalents | 20\n${rest}`);
  assertEquals([landlord.cash, landlord.invested, landlord.debt], [20, undefined, 100]);
  assertEquals(landlord.all.isUnsorted, true);
  assertEquals(read(`Cash and due from banks | 20\n${rest}`).cash, undefined);
});

Deno.test("balance: another day, another currency or no total give nothing", () => {
  const { balance: page } = balance(DAY, COCA_COLA);
  assertEquals(readBalance(page, "2024-12-31", "USD"), null);
  assertEquals(readBalance(undefined, DAY, "USD"), null);
  assertEquals(readBalance(balance(DAY, "Cash and cash equivalents | 20").balance, DAY, "USD"), null);
});

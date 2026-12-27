import { assertEquals } from "jsr:@std/assert@1.0.13";
import { parseAmount, parseHoldingsCsv, splitCsvLine } from "./holdings_csv.ts";

Deno.test("splitCsvLine handles quotes and escaped quotes", () => {
  assertEquals(splitCsvLine('AAPL, "1,000" ,"say ""hi"""'), ["AAPL", "1,000", 'say "hi"']);
  assertEquals(splitCsvLine(""), [""]);
});

Deno.test("parseAmount accepts broker formats and rejects negatives", () => {
  assertEquals(parseAmount("$1,234.50"), 1234.5);
  assertEquals(parseAmount(" "), undefined);
  assertEquals(parseAmount(undefined), undefined);
  assertEquals(parseAmount("-1"), null);
  assertEquals(parseAmount("abc"), null);
  assertEquals(parseAmount("12,34,567.5"), 1234567.5);
  for (const slip of ["1.5.5", "1.234.56", "1,5,5", "1.5,234", "1,,234"]) {
    assertEquals(parseAmount(slip), null, slip);
  }
});

Deno.test("parseHoldingsCsv reads header aliases in any order", () => {
  const parsed = parseHoldingsCsv("cost,QUANTITY,symbol\n1,2,AAPL\n\n");
  assertEquals(parsed, {
    ok: true,
    columns: { ticker: 2, shares: 1, cost_basis: 0 },
    rows: [{ line: 2, cells: ["1", "2", "AAPL"] }],
    decimal: ".",
  });
});

// The shares and cost of each row, or the reason why the file is refused.
function read(csv: string): unknown {
  const p = parseHoldingsCsv(csv);
  if (!p.ok) return p.errorMessage.slice(0, 42);
  return p.rows.map(({ cells }) =>
    [p.columns.shares, p.columns.cost_basis].map((i) => parseAmount(cells[i], p.decimal))
  );
}

Deno.test("a file with European numbers is read as its writer meant it (E-5)", () => {
  assertEquals(read('ticker,shares,cost\nAAPL,"10,5","170,20"\nMSFT,"2,75","1.234,50"'), [[10.5, 170.2], [
    2.75,
    1234.5,
  ]]);
  // Excel in most of Europe. The other cells say how to read 1,234 and 1.234.
  assertEquals(read("Symbol;Anzahl;Kaufkurs\r\nAAPL;10,5;170,20\r\nMSFT;1,234;1.234 \u20ac"), [
    [10.5, 170.2],
    [
      1.234,
      1234,
    ],
  ]);
  assertEquals(read("AAPL;10,5;170,20"), [[10.5, 170.2]]);
  assertEquals(read("AAPL\t10\t170,20"), [[10, 170.2]]);
  assertEquals(read("BRK.B;1'234.50;5"), [[1234.5, 5]]);
  // American files stay as they were.
  assertEquals(read('AAPL,"1,234",0.5\nMSFT,1.234,"$1,234,567.8"'), [[1234, 0.5], [1.234, 1234567.8]]);
  assertEquals(read("ticker,shares,cost,name\nAAPL,1,2,Apple, Inc.\nMSFT,3,,"), [[1, 2], [3, undefined]]);
});

Deno.test("a file that can be read in two ways is refused, not guessed (E-5)", () => {
  assertEquals(read("AAPL;1,234;5"), "Your file uses 1,234, which can be 1234 or");
  assertEquals(read("AAPL;1234;5\nMSFT;1,2340;5"), [[1234, 5], [1.234, 5]]);
  assertEquals(read('AAPL,"10,5",170.20'), "Your file writes some numbers as 10.5 and ");
  assertEquals(read("AAPL,10,5,170,20"), "Your file uses commas both between the col");
  assertEquals(read("ticker,shares,cost\nAAPL,10,5,170,20"), "Your file uses commas both between the col");
});

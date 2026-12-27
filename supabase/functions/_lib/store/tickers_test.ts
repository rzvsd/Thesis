import { assertEquals } from "jsr:@std/assert@1.0.13";
import {
  isCoveredTicker,
  isSupportedTicker,
  listCoveredTickers,
  normalizeTicker,
  searchText,
  searchTickers,
  supportedTickers,
} from "./tickers.ts";
import { NICKNAMES } from "./ticker_nicknames.ts";
import { cleanup, dbTest, insertCoverage, insertTicker, testSymbol } from "./profile_testdb.ts";

Deno.test("normalizeTicker trims, upper-cases and checks the pattern", () => {
  assertEquals(normalizeTicker(" brk.b "), "BRK.B");
  assertEquals(normalizeTicker("brk-b"), "BRK.B");
  assertEquals(normalizeTicker("A1"), undefined);
  assertEquals(normalizeTicker(""), undefined);
  assertEquals(normalizeTicker(7), undefined);
  assertEquals(normalizeTicker("ABCDEFGHIJKLM"), undefined);
});

dbTest("search ranks exact, then prefix, then name matches; skips unsupported and delisted", async () => {
  const base = testSymbol();
  const exact = base;
  const prefix = `${base}A`;
  const other = testSymbol();
  const hidden = `${base}B`;
  const delisted = `${base}C`;
  const symbols = [exact, prefix, other, hidden, delisted];
  try {
    await insertTicker(prefix);
    await insertTicker(exact);
    await insertTicker(other, { company: `Holding of ${base} Group`, exchange: "NYSE" });
    await insertTicker(hidden, { supported: false });
    await insertTicker(delisted, { status: "delisted" });
    const rows = await searchTickers(base.toLowerCase(), 25);
    assertEquals(rows.map((r) => r.symbol), [exact, prefix, other]);
    assertEquals(rows[2], { symbol: other, company_name: `Holding of ${base} Group`, exchange: "NYSE" });
    assertEquals((await searchTickers(base, 1)).length, 1);
    assertEquals(await searchTickers("  ", 25), []);

    assertEquals(await isSupportedTicker(exact.toLowerCase()), true);
    assertEquals(await isSupportedTicker(hidden), false);
    assertEquals(await isSupportedTicker(delisted), false);
    assertEquals(await supportedTickers([exact, hidden, delisted, "NOPE"]), new Set([exact]));
    assertEquals(await supportedTickers([]), new Set());
  } finally {
    await cleanup([], symbols);
  }
});

dbTest(
  "class shares resolve in either spelling; names match in any case; LIKE wildcards are literal",
  async () => {
    const base = testSymbol();
    const dotted = `${base.slice(0, 6)}.B`;
    try {
      await insertTicker(dotted, { company: `${base} Hathaway Inc`, exchange: "NYSE" });
      assertEquals((await searchTickers(`${base.slice(0, 6)}-b`, 25)).map((r) => r.symbol), [dotted]);
      assertEquals((await searchTickers(`${base.toLowerCase()} hathaway`, 25)).map((r) => r.symbol), [
        dotted,
      ]);
      assertEquals(await isSupportedTicker(`${base.slice(0, 6)}-B`), true);
      assertEquals(await supportedTickers([`${base.slice(0, 6)}-B`]), new Set([dotted]));
      assertEquals((await searchTickers("%", 25)).length, 0);
    } finally {
      await cleanup([], [dotted]);
    }
  },
);

dbTest("coverage counts success and partial only", async () => {
  const ok = testSymbol();
  const partial = testSymbol();
  const failed = testSymbol();
  try {
    await insertCoverage(ok, "success");
    await insertCoverage(partial, "partial", 2);
    await insertCoverage(failed, "failed");
    const list = await listCoveredTickers();
    assertEquals(list.includes(ok) && list.includes(partial), true);
    assertEquals(list.includes(failed), false);
    assertEquals(await isCoveredTicker(ok.toLowerCase()), true);
    assertEquals(await isCoveredTicker(partial), true);
    assertEquals(await isCoveredTicker(failed), false);
    assertEquals(await isCoveredTicker(testSymbol()), false);
  } finally {
    await cleanup([], [ok, partial, failed]);
  }
});

Deno.test("searchText compares without punctuation, accents and the kind of company", () => {
  const text = (q: string) => searchText(q)?.joined;
  assertEquals(searchText("$brk b"), { symbol: "BRK.B", words: "brk b", joined: "brkb" });
  assertEquals(searchText(" The Coca-Cola Company "), {
    symbol: "THE.COCA.COLA.COMPANY",
    words: "coca cola",
    joined: "cocacola",
  });
  assertEquals(["McDonald\u2019s", "AT&T", "S&P", "Est\u00e9e Lauder", "Inc"].map(text), [
    "mcdonalds",
    "atandt",
    "sandp",
    "esteelauder",
    "inc",
  ]);
  assertEquals(["", "  ", "$", "%", "_", "\u82f9\u679c"].map(text), Array(6).fill(undefined));
  // A key that nobody could type by accident, and none that every object has.
  for (const name of Object.keys(NICKNAMES)) assertEquals(text(name), name);
});

dbTest(
  "names: exact, then starts with, then a later word, then the rest; preferred shares last",
  async () => {
    // Zqxabcde stands for "Visa".
    const w = testSymbol().toLowerCase();
    const s = (tail: string) => `ZQY${w.slice(3, 6).toUpperCase()}${tail}`;
    const rows: Array<[string, string]> = [
      [s("A"), `Grupo Tele${w}, S.A.B.`],
      [s("B"), `Bank of ${w}land`],
      [s("C"), `${w}land Inc`],
      [s("D"), `${w} China Fund, Inc.`],
      [s("E"), `${w.toUpperCase()} Motor CORP/DE/`],
      [s("F"), `The ${w} Company, Inc. /NEW/`],
      [s("F.PA"), `The ${w} Company, Inc. /NEW/`],
    ];
    const order = ["F", "E", "D", "C", "B", "A", "F.PA"].map(s);
    try {
      for (const [symbol, company] of rows) await insertTicker(symbol, { company });
      const found = async (q: string) => (await searchTickers(q, 25)).map((r) => r.symbol);
      assertEquals(await found(w), order);
      assertEquals(await found(`$${s("a")}`), [s("A")]);
      assertEquals(await found(`${w.slice(0, 4)}-${w.slice(4)} motor`), [s("E")]);
    } finally {
      await cleanup([], rows.map(([symbol]) => symbol));
    }
  },
);

dbTest("nicknames find the company, also while the person is still typing", async () => {
  const name = `Alphabet Test ${testSymbol()}`;
  const known = (await searchTickers("GOOGL", 1)).some((r) => r.symbol === "GOOGL");
  if (!known) await insertTicker("GOOGL", { company: name });
  try {
    assertEquals((await searchTickers("Google", 5))[0].symbol, "GOOGL");
    assertEquals((await searchTickers("youtu", 5))[0].symbol, "GOOGL");
  } finally {
    if (!known) await cleanup([], ["GOOGL"]);
  }
});

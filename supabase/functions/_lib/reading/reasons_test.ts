// Why a figure moved, in the company's own words (DECISIONS D41): the AI points, fixed code decides what may stand.
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import {
  checkReason,
  isBeside,
  isOlder,
  isPlain,
  type Moved,
  movedIn,
  readReasons,
  telling,
} from "./reasons.ts";

const SALES =
  "Net sales increased 8% in 2025, primarily due to the acquisition of a shop chain, which added $6.4 billion.";
const OTHER =
  "Net sales also increased due to higher prices in our stores, partially offset by fewer visits of customers.";
const TEXT = [
  SALES,
  OTHER,
  "We expect net sales to increase in 2026 due to new stores and to higher prices in all regions.",
]
  .join("\n");
const MOVED: Moved[] = [{ of: "sales", words: "sales went up from 80 million to 86 million" }];

Deno.test("what moved is told with both figures, and small steps are not", () => {
  const before = {
    revenue: 100e6,
    operating_income: 20e6,
    net_income: 10e6,
    free_cash_flow: 5e6,
    inventory: 10e6,
  };
  const now = {
    revenue: 110e6,
    operating_income: 11e6,
    net_income: -3e6,
    free_cash_flow: 5.01e6,
    inventory: 15e6,
  };
  assertEquals(movedIn(now, before).map((one) => `${one.of}: ${one.words}`), [
    "sales: sales went up from 100 million to 110 million",
    "margin: the operating margin went down from 20.0% to 10.0% of sales, operating profit from 20 million to 11 million",
    "profit: net profit went down from 10 million to -3 million",
    "goods: inventories went up from 10 million to 15 million",
  ]);
  assertEquals(movedIn(now, null), []);
  assertEquals(movedIn({}, before), []);
  // Sales that are counted in another way since cannot be compared.
  assertEquals(movedIn({ ...now, recounted_since: 2025 }, before), []);
  // No reader is asked why a figure changed where no report gives both years (DECISIONS D43).
  assertEquals(
    movedIn(now, { ...before, unlinked: ["net_income"] }).map((one) => one.of),
    ["sales", "margin", "goods"],
  );
  // The shares are the average of the year, never the counts on two covers.
  const shares = (a: object, b: object) => movedIn(b, a).map((one) => one.words);
  assertEquals(shares({ shares_basic: 100e6 }, { shares_basic: 104e6 }), [
    "the average number of shares went up from 100 million to 104 million",
  ]);
  assertEquals(shares({ shares_outstanding: 149e6 }, { shares_outstanding: 235e6 }), []);
});

Deno.test("a sentence stands only if the report has it, it gives a cause, and it tells of the past", () => {
  const check = (quote: unknown, of: unknown = "sales") => checkReason({ of, quote }, TEXT, MOVED)?.quote;
  assertEquals(check(SALES.toLowerCase().replaceAll(",", "")), SALES);
  assertEquals(check("Net sales increased because we worked very hard in all our stores."), undefined);
  assertEquals(check(TEXT.split("\n")[2]), undefined);
  assertEquals(check(SALES, "profit"), undefined);
  assertEquals(check(SALES, "toString"), undefined);
  assertEquals(check(7), undefined);
  const alone = (line: string) => checkReason({ of: "sales", quote: line }, line, MOVED);
  assertEquals(alone("Net sales increased 8% in 2025 and were higher than in any other year."), undefined);
  assertEquals(
    alone("Adjusted operating income increased primarily due to higher net sales in stores."),
    undefined,
  );
  assertEquals(alone(`Net sales increased due to ${"many things and ".repeat(50)}more.`), undefined);
  // A piece from the middle of a sentence cannot be understood alone.
  assertEquals(checkReason({ of: "sales", quote: SALES.slice(10) }, TEXT, MOVED), undefined);
});

Deno.test("only paragraphs that explain are read, and each once", () => {
  assertEquals(
    telling(`${SALES}\n${SALES}\nWe have 400 stores and 90,000 people who work in them all year long.`),
    [SALES],
  );
});

type Votes = Array<Array<[boolean, number]>>;
function run(votes: Votes, quotes = [SALES, OTHER], moved = MOVED) {
  const asked: string[] = [];
  let vote = 0;
  const ask = (prompt: string) => {
    asked.push(prompt);
    if (!prompt.includes('"picks"')) {
      return Promise.resolve(JSON.stringify({ reasons: quotes.map((quote) => ({ of: "sales", quote })) }));
    }
    const picks = votes[vote++]?.map(([fits, rank], i) => ({ n: i + 1, fits, rank }));
    return Promise.resolve(picks ? JSON.stringify({ picks }) : null);
  };
  return readReasons("Shop (SHP)", TEXT, moved, ask).then((read) => ({
    quotes: read?.map((one) => one.quote),
    read,
    asked,
  }));
}

Deno.test("two of three have to pick a sentence, and the best one comes first", async () => {
  const yes: [boolean, number] = [true, 1],
    second: [boolean, number] = [true, 2],
    no: [boolean, number] = [false, 1];
  assertEquals((await run([[second, yes], [second, yes], [no, no]])).quotes, [OTHER, SALES]);
  assertEquals((await run([[yes, no], [yes, second], [no, no]])).quotes, [SALES]);
  assertEquals((await run([[no, yes], [no, no], [no, no]])).quotes, []);
  assertEquals((await run([[yes, yes], [], []])).quotes, []);
});

Deno.test("nothing moved: nobody is asked. Nobody answers: that is no reading", async () => {
  assertEquals((await run([], [], [])).asked.length, 0);
  assertEquals((await run([], [])).quotes, []);
  assertEquals((await run([])).read, null);
  assertEquals(await readReasons("Shop", TEXT, MOVED, () => Promise.resolve("no idea")), null);
});

Deno.test("the readers are told what moved and are not told who found a sentence", async () => {
  const { asked } = await run([[[true, 1]], [[true, 1]], [[true, 1]]]);
  assert(asked.length === 5);
  for (const prompt of asked) assertStringIncludes(prompt, MOVED[0]!.words);
});

Deno.test("a sentence with its own measure, or with an amount that has lost its unit, does not stand on the page", () => {
  for (
    const no of [
      "FCF* increased primarily due to higher net income.",
      "On a currency-neutral basis, Revenues decreased 5% primarily due to lower revenues in Greater China.",
      "Noncash charges in 2024 related to a goodwill impairment charge of $4,422 associated with our reporting unit.",
    ]
  ) assertEquals(isPlain(no), false, no);
  for (
    const yes of [
      "Primarily due to a gain of $9,566 million on the sale.",
      "We issued $209,721,000 of notes in 2025.",
      "Operating income fell due to a $5.7 billion goodwill impairment charge.",
    ]
  ) assertEquals(isPlain(yes), true, yes);
});

Deno.test("a sentence on gross profit is no reason for net profit, nine months none for a quarter", () => {
  const gross =
    "The increase in gross profit as a percentage of net sales primarily reflects favorable prices.";
  assertEquals(isBeside(gross, "profit", "quarter"), true);
  assertEquals(isBeside(gross, "margin", "quarter"), false);
  assertEquals(
    isBeside("Net income rose due to higher gross profit and lower tax.", "profit", "year"),
    false,
  );
  const nine =
    "Cash decreased in the nine months ended September 30, 2026, driven by changes in working capital.";
  assertEquals(isBeside(nine, "cash", "quarter"), true);
  assertEquals(isBeside(nine, "cash", "year"), false);
  assertEquals(isBeside(`In the third quarter and the ${nine.slice(22)}`, "cash", "quarter"), false);
  assertEquals(checkReason({ of: "profit", quote: gross }, gross, [{ of: "profit", words: "" }]), undefined);
});

Deno.test("a sentence on the change of the year before is no reason for this one", () => {
  const newest = { fiscal_year: 2025, period_end: "2025-12-31" };
  // Bunge: this compares 2024 with 2023.
  const older =
    "The decrease was partially offset by a $195 million gain, in 2024, on a sale, and 2023 impairment charges of $20 million.";
  assertEquals(isOlder(older, newest), true);
  assertEquals(isOlder("We recorded a loss of $3.4 billion in fiscal 2024.", newest), false);
  assertEquals(
    isOlder("A loss of $836 million in 2025 and income of $834 and $524 million in 2024 and 2023.", newest),
    false,
  );
  assertEquals(isOlder("Net sales rose due to higher prices.", newest), false);
  // A fiscal year that ends in January carries either name.
  assertEquals(
    isOlder("Sales grew in 2024 due to new stores.", { fiscal_year: 2025, period_end: "2026-01-31" }),
    false,
  );
  const profit: Moved[] = [{ of: "profit", words: "" }];
  const line = `Net income was lower. ${older.replace("The decrease", "The decrease in net income")}`;
  const raw = { of: "profit", quote: older.replace("The decrease", "The decrease in net income") };
  assertEquals(checkReason(raw, line, profit)?.of, "profit");
  assertEquals(checkReason(raw, line, profit, "year", newest), undefined);
});

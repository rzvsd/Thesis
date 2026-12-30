import { assertEquals } from "jsr:@std/assert@1.0.13";
import { amountsIn, unitOf } from "./amounts.ts";
import { isOutside, type OneTime, readEvents, withRepeats } from "./events.ts";
import { findQuote, paragraphsAbove } from "./paragraphs.ts";

const DEPOSIT =
  "In 2024, the Company paid $6.0 billion to the IRS as a tax deposit, which is included in cash flows from operating activities.";
const BRAND =
  "During the year ended December 31, 2025, we recorded charges of $960 million related to the impairment of our BodyArmor trademark.";
const VERDICT =
  "On January 18, 2025, the jury rendered a verdict against the Company for $826 million in compensatory damages.";
const AHEAD =
  "In 2025, deferred revenue increased by $755 million because customers paid for the whole year ahead.";
const TOTAL =
  "In 2025, other operating charges of $1,104 million included the $960 million for the trademark.";
const REPORT = [
  "Item 1A. Risk Factors",
  "Item 2. Properties",
  "The Company sells drinks in more than two hundred countries.",
  "Item 1A. Risk Factors",
  "In 2025, a court case could cost us $9.0 billion and we might have to pay it at any time. " +
  "More risks. ".repeat(200),
  "Item 2. Properties",
  "Taxes",
  DEPOSIT,
  VERDICT,
  AHEAD,
  "Our office rent in 2025 was $12 million, which is about the same as in the year before.",
  BRAND,
  TOTAL,
].join("\n");
const YEARS = [{ end: "2024-12-31", name: 2024 }, { end: "2025-12-31", name: 2025 }];
const event = (over: Record<string, unknown> = {}) => ({
  quote: DEPOSIT,
  amount: "$6.0 billion",
  year_end: "2024-12-31",
  shows: "cash",
  effect: "-",
  what: "tax deposit paid",
  ...over,
});
const claim = (n: number, over: Record<string, unknown> = {}) => ({
  n,
  year: true,
  shows: "cash",
  effect: "-",
  kind: "tax",
  part_of: null,
  ...over,
});
/** An AI that gives these events to both first readers and these claims to every second one, also in the other order. */
const answering = (events: unknown[], ...votes: Array<Array<Record<string, unknown>>>) => {
  let vote = 0;
  return (prompt: string) => {
    if (prompt.includes("Find the one-time events")) return Promise.resolve(JSON.stringify({ events }));
    const claims = votes[Math.min(vote, votes.length - 1)]!;
    const isTurned = vote++ === 1;
    const turn = (n: unknown) => isTurned && typeof n === "number" ? claims.length + 1 - n : n;
    return Promise.resolve(JSON.stringify({
      claims: claims.map((one) => ({ ...one, n: turn(one.n), part_of: turn(one.part_of) })),
    }));
  };
};
const read = (events: unknown[], ...votes: Array<Array<Record<string, unknown>>>) =>
  readEvents("KO", REPORT, YEARS, 400e6, answering(events, ...votes));

Deno.test("amounts: only what is surely money, in full units", () => {
  assertEquals(
    amountsIn("We paid $6.0 billion, $1,952 million and US$785.4 million in 2024 to 12 people, or $5 each.")
      .map((a) => a.value),
    [6e9, 1952e6, 785.4e6],
  );
  assertEquals(amountsIn("a loss of $1,234,567 in 2025").map((a) => a.value), [1234567]);
});

Deno.test("only paragraphs with a large amount are read, and no risk factors", () => {
  const lines = paragraphsAbove(REPORT, 400e6);
  assertEquals(lines, [
    "Taxes",
    DEPOSIT,
    VERDICT,
    AHEAD,
    "Our office rent in 2025 was $12 million, which is about the same as in the year before.",
    BRAND,
    TOTAL,
  ]);
});

Deno.test("a quote is given back in the report's own words", () => {
  const quote = "in 2024 the company paid $6.0 billion  to the IRS as a tax deposit";
  assertEquals(
    findQuote(REPORT, quote)?.words,
    "In 2024, the Company paid $6.0 billion to the IRS as a tax deposit",
  );
  assertEquals(
    findQuote(REPORT, "The Company paid a fine of $6.0 billion to the government in 2024."),
    undefined,
  );
});

Deno.test("an event with its sentence in the report and a second reader who agrees is kept", async () => {
  const reading = await read([event()], [claim(1)]);
  assertEquals(reading?.events, [{
    kind: "tax",
    comes_back: false,
    year_end: "2024-12-31",
    amount: 6e9,
    shows: "cash",
    effect: "-",
    what: "tax deposit paid",
    quote: DEPOSIT,
  }]);
});

Deno.test("what is not in the report never comes through", async () => {
  const reading = await read([
    event({ quote: "In 2024, the Company paid a fine of $6.0 billion to a court in Atlanta." }),
    event({ amount: "$6.5 billion" }),
    event({ year_end: "2023-12-31" }),
    event({ year_end: "2025-12-31" }),
    event({ shows: "neither" }),
    event({ what: "tax deposit of 7,000 million" }),
    event({ quote: VERDICT, amount: "$826 million", year_end: "2025-12-31", shows: "profit" }),
    event({ quote: AHEAD, amount: "$755 million", year_end: "2025-12-31", effect: "+" }),
  ], []);
  assertEquals(reading?.events, []);
  assertEquals(reading?.dropped.map((one) => one.why), [
    "the sentence is not in the report",
    "the amount is not in the sentence",
    "not one of the years",
    "the year is not named there",
    "neither profit nor cash",
    "no usable words",
    "not said to be booked",
    "the usual course of a business",
  ]);
});

Deno.test("sales that came with a bought business are their own kind", async () => {
  const quote =
    "In aggregate, these acquisitions contributed approximately $6.3 billion of net sales during fiscal 2024.";
  const text = `${REPORT}\n${quote}`;
  const found = [
    event({ quote, amount: "$6.3 billion", shows: "sales", effect: "+", what: "sales of bought companies" }),
  ];
  const run = (over: Record<string, unknown>) =>
    readEvents(
      "HD",
      text,
      YEARS,
      400e6,
      answering(found, [claim(1, { shows: "sales", effect: "+", ...over })]),
    );
  assertEquals((await run({ kind: "added" }))?.events.map((one) => [one.kind, one.shows]), [[
    "added",
    "sales",
  ]]);
  assertEquals((await run({ kind: "sale" }))?.events, []);
});

Deno.test("what the second reader doubts is left out, and a part of a larger one is not counted twice", async () => {
  const brand = event({
    quote: BRAND,
    amount: "$960 million",
    year_end: "2025-12-31",
    shows: "profit",
    what: "brand written down",
  });
  const total = event({
    quote: TOTAL,
    amount: "$1,104 million",
    year_end: "2025-12-31",
    shows: "profit",
    what: "other charges",
  });
  const profit = { shows: "profit" };
  const both = await read([event(), brand, total], [
    claim(1),
    claim(2, { ...profit, part_of: 3 }),
    claim(3, profit),
  ]);
  assertEquals(both?.events.map((one) => one.amount), [6e9, 1104e6]);
  // The larger one is refuted: then its part stands.
  const one = await read([event(), brand, total], [
    claim(1, { kind: "ordinary" }),
    claim(2, { ...profit, part_of: 3 }),
    claim(3, { ...profit, kind: "ordinary" }),
  ]);
  assertEquals(one?.events.map((it) => it.amount), [960e6]);
});

Deno.test("no answer is no reading, not a company without events", async () => {
  assertEquals(await readEvents("KO", REPORT, YEARS, 400e6, () => Promise.resolve(null)), null);
  // Half an answer is asked again once.
  const half = ['{"events":[{"quote":"In 2024', '{"events":[]}'];
  assertEquals(
    await readEvents("KO", REPORT, YEARS, 400e6, () => Promise.resolve(half.shift() ?? '{"events":[]}')),
    {
      events: [],
      dropped: [],
    },
  );
  assertEquals(await read([event()], []).then((one) => one?.events), []);
});

Deno.test("AT&T writes its sentences in millions and says so once a page", () => {
  const page = "Dollars in millions except per share amounts";
  const line =
    "In 2024 we recorded a goodwill impairment of $4,422 for the wireline business and other costs of $653 in the year.";
  const text = Array.from({ length: 12 }, (_, i) => `${page}\n${line} Page ${i}.`).join("\n");
  assertEquals(unitOf(text), 1e6);
  assertEquals(amountsIn(line, unitOf(text)).map((a) => a.value), [4422e6, 653e6]);
  assertEquals(paragraphsAbove(text, 1e9).some((one) => one.includes("$4,422")), true);
  // Said over a table, while the sentences name the unit themselves.
  assertEquals(unitOf(text.replaceAll("$4,422", "$4,422 million").replaceAll("$653", "$653 million")), 1);
  // A small company that writes its amounts in full, over tables in thousands.
  assertEquals(unitOf(text.replaceAll("$4,422", "$4,422,000")), 1);
  assertEquals(unitOf("We lost $1,234,567 in the year."), 1);
  // Round amounts in millions are not amounts in full.
  assertEquals(unitOf(text.replaceAll("$653", "$10,000")), 1e6);
});

Deno.test("what is booked every year in about the same size comes back, a single one does not", () => {
  const one = (year_end: string, amount: number, over: Partial<OneTime> = {}) => ({
    kind: "research" as const,
    year_end,
    amount,
    shows: "profit" as const,
    effect: "-" as const,
    what: "bought research written off",
    quote: "",
    ...over,
  });
  const years = [2023, 2024, 2025].map((name) => ({ end: `${name}-12-31`, name }));
  const events = withRepeats([
    one("2023-12-31", 3.8e9),
    one("2024-12-31", 3.3e9),
    one("2025-12-31", 2.9e9),
    one("2025-12-31", 1.9e9, { kind: "sale", effect: "+" }),
  ], years);
  assertEquals(events.map((it) => it.comes_back), [true, true, true, false]);
});

Deno.test("one second reader alone cannot throw out an event, two can", async () => {
  const [yes, no] = [[claim(1)], [claim(1, { shows: "neither" })]];
  assertEquals((await read([event()], yes, no, yes))?.events.length, 1);
  assertEquals((await read([event()], no, yes, no))?.dropped[0]?.why, "second reader: neither");
  // Three different answers: nobody is sure, so it is left out.
  const other = [claim(1, { kind: "ordinary" })];
  assertEquals((await read([event()], yes, no, other))?.events.length, 0);
});

Deno.test("an amount that the report puts outside the operating income is marked", () => {
  const amount = { value: 1.274e9, words: "$1,274 million", room: 5e5 };
  const at = (sentence: string) => isOutside(`Another line of the report.\n${sentence}`, amount);
  assertEquals(
    at(
      "This resulted in an impairment charge of $1,274 million, which was recorded in the line item other income (loss) - net in our statement of income.",
    ),
    true,
  );
  assertEquals(at("A charge of $1,274 million was included in other operating charges."), false);
  assertEquals(at("We wrote down $1,274 million. Interest was recorded in other income."), false);
  assertEquals(at("A charge of $900 million was recorded in other income."), false);
});

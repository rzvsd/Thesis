// The last reader: only an objection with a real sentence of the report, upheld by two of three, stands (DECISIONS D40).
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { buildContext } from "../reports/deep_dive_v2/render.ts";
import { conclusionsOf } from "../reports/deep_dive_v2/conclusions.ts";
import { sampleApplePack, sampleReport } from "../reports/deep_dive_v2/testdata_pack.ts";
import type { OneTime } from "./events.ts";
import { reviewConclusions } from "./review.ts";

const SENTENCE = "In 2024 we paid a tax deposit of $6.0 billion to the tax office, which lowered our cash.";
const REPORT = `Our business sells drinks all over the world and has done so for many years.\n${SENTENCE}`;
const SAID = ["Sales grew 3%.", "Only 57% of the profit arrived as cash."];

/** Answers the first question with these objections, each vote with the next of `votes`, and says of what stands whether the
 *  sentence of the report beside it is enough. */
const reader = (wrong: unknown, votes: Array<boolean | null>, fixes = ["untrue", "untrue", "untrue"]) => {
  const left = [...votes];
  return (prompt: string) => {
    if (prompt.includes("STATEMENTS")) {
      return Promise.resolve(wrong === null ? null : JSON.stringify({ wrong }));
    }
    if (prompt.includes('"fix"')) {
      return Promise.resolve(JSON.stringify({ objections: [{ n: 1, fix: fixes.shift() }] }));
    }
    const holds = left.shift();
    return Promise.resolve(holds === null ? null : JSON.stringify({ objections: [{ n: 1, holds }] }));
  };
};
const run = (wrong: unknown, votes: Array<boolean | null> = [], fixes?: string[], report = REPORT) =>
  reviewConclusions("KO", [SAID], report, 1e9, reader(wrong, votes, fixes));
const objection = { n: 2, quote: SENTENCE, why: "One payment caused it." };

Deno.test("an objection stands when two of three uphold it", async () => {
  const stands = await run([objection], [true, false, true]);
  assertEquals(stands!.objections, [{ conclusion: SAID[1], quote: SENTENCE, why: "One payment caused it." }]);
  const falls = await run([objection], [true, false, false]);
  assertEquals([falls!.objections.length, falls!.dropped[0].reason], [0, "not upheld"]);
});

Deno.test("a right statement that lacks something: the report's sentence goes beside it, when two of three find that enough", async () => {
  const all = [true, true, true];
  const shown = await run([objection], all, ["beside", "untrue", "beside"]);
  assertEquals([shown!.objections, shown!.beside.map((one) => [one.quote, one.from])], [[], [[
    SENTENCE,
    "year",
  ]]]);
  const stopped = await run([objection], all, ["beside", "untrue", "untrue"]);
  assertEquals([stopped!.objections.length, stopped!.beside], [1, []]);
  // Nobody reads a sentence of a page.
  const long = SENTENCE.replace("tax office", `tax office ${"of a far country ".repeat(50)}`);
  const tooLong = await run(
    [{ ...objection, quote: long }],
    all,
    ["beside", "beside", "beside"],
    `Drinks.\n${long}`,
  );
  assertEquals([tooLong!.objections.length, tooLong!.beside], [1, []]);
});

Deno.test("one sentence on the page answers every objection that rests on it", async () => {
  const ask = (prompt: string) =>
    Promise.resolve(JSON.stringify(
      prompt.includes("STATEMENTS")
        ? { wrong: [{ ...objection, n: 1 }, objection] }
        : prompt.includes('"fix"')
        ? { objections: [{ n: 1, fix: "beside" }, { n: 2, fix: "untrue" }] }
        : { objections: [{ n: 1, holds: true }, { n: 2, holds: true }] },
    ));
  const review = await reviewConclusions("KO", [SAID], REPORT, 1e9, ask);
  assertEquals([review!.objections.length, review!.beside.length], [0, 2]);
});

Deno.test("a sentence that the report does not hold, or a statement nobody made, counts for nothing", async () => {
  const review = await run([
    { ...objection, quote: "The company lost a large case about its bottles in 2024." },
    { ...objection, n: 9 },
    { ...objection, n: "x" },
    "nonsense",
    { ...objection, why: "" },
  ]);
  assertEquals([review!.objections.length, review!.dropped.map((one) => one.reason)], [0, [
    "not in the report",
  ]]);
});

Deno.test("no answer is no review, never a clean one", async () => {
  assertEquals(await run(null), null);
  assertEquals(await run([objection], [null, null, null, null, null, null]), null);
  assertEquals(await reviewConclusions("KO", [SAID], "", 1e9, reader([], [])), null);
  assertEquals(await run([]), { objections: [], beside: [], dropped: [] });
});

Deno.test("the conclusions of a page are plain sentences, each once", () => {
  const all = conclusionsOf(buildContext(sampleReport(sampleApplePack()))).flat();
  assertEquals(new Set(all).size, all.length);
  assertStringIncludes(all.join("\n"), "Good: Sales grew 6.4% to $416.2B.");
  assertEquals(all.filter((one) => /[<>]|\[\[|undefined|null/.test(one)), []);
  assertEquals(all.some((one) => one.includes("Type the price")), false);
});

Deno.test("the company's own measure and what comes back every year are no objection", async () => {
  const own = "Free cash flow was $7.2 billion in 2025, a decrease of $510 million or 8%.";
  const yearly = "The Company recorded an impairment charge of $1.7 billion on its stake in 2025.";
  const text = `${REPORT}\n${own}\n${yearly}`;
  const usual = { kind: "written_down", comes_back: true, year_end: "2025-12-31", amount: 1.7e9 } as OneTime;
  const review = await reviewConclusions(
    "KO",
    [SAID],
    text,
    1e8,
    reader([{ n: 1, quote: own, why: "it fell" }, { n: 1, quote: yearly, why: "a charge" }], [
      true,
      true,
      true,
    ]),
    [usual],
  );
  assertEquals(review?.objections, []);
  assertEquals(review?.dropped.map((one) => one.reason), [
    "the company's own measure",
    "it comes back every year",
  ]);
});

Deno.test("the readers see what stands beside a statement, so that nothing has to be said twice", async () => {
  const asked: string[] = [];
  const answer = reader([objection], [false, false, false]);
  await reviewConclusions("KO", [SAID, ["The tax deposit is named here."]], REPORT, 1e9, (prompt) => {
    asked.push(prompt);
    return answer(prompt);
  });
  assertStringIncludes(asked[0], "PART 2 OF THE PAGE\n[3] The tax deposit is named here.");
  assertStringIncludes(asked[1], "Beside it on the page: Sales grew 3%.");
  assertEquals(asked[1].includes("The tax deposit is named here."), false);
});

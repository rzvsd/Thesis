import { assertEquals, assertRejects, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { askWithin, type Budget, RESERVED_USD } from "./ai.ts";
import { autopsyOf } from "./autopsy.ts";
import { statesOf } from "./states.ts";
import { type Ask, factsOf, NoAnswer, storyProblem, writeStory } from "./story.ts";
import { fallingCompany, pricesOf } from "./testing.ts";

const company = fallingCompany();
const bought = { bought_on: "2026-02-28", paid: 12.34, price_now: null, price_now_on: null };
const autopsy = autopsyOf(
  "Zed",
  company as never,
  pricesOf("2026-02", [12, 6.3]),
  bought,
  {
    state: statesOf(company.history, company.quarterHistory).find((s) => s.period === "2025-Q4")!,
    year: null,
    currency: "USD",
  },
  { list: [{ on: "2026-06-01", title: "It reported a cyber attack", url: "", times: 1 }], since: null },
);
const SOURCE = factsOf("Zed", autopsy);
const GOOD = {
  headline: "The business shrank, and people pay less for it.",
  text:
    "Profit per share fell 25%, from $0.60 to $0.45 a year. People also pay less for each $1 of that profit. " +
    "On the day you bought, no warning sign was on. Falling sales came later, first in the report of 15 May 2026.",
  question: "Did its sales grow in the newest quarter?",
};

Deno.test("story: the AI gets the finished page, and nothing about the person", () => {
  assertStringIncludes(
    SOURCE,
    "Profit per share: $0.60 in the twelve months known on the day of the purchase, $0.45",
  );
  assertStringIncludes(SOURCE, "Came later, first in the report of 15 May 2026: Sales were falling.");
  assertStringIncludes(SOURCE, "News after the purchase, 1 June 2026: It reported a cyber attack.");
  // $12.34 is what people paid for each $1, times the profit per share.
  assertEquals(autopsy.moved?.tag_then, 20.57);
  for (const own of ["20.57", "12.34", "2026-02-28", "28 February"]) {
    assertEquals(SOURCE.includes(own), false);
  }
});

Deno.test("story: what a text may not say", () => {
  assertEquals(storyProblem(GOOD, SOURCE), null);
  const refused = (change: Partial<typeof GOOD>, part: string) =>
    assertStringIncludes(storyProblem({ ...GOOD, ...change }, SOURCE) ?? "fine", part);
  refused({ text: GOOD.text.replace("25%", "26%") }, "Not in the SOURCE");
  refused({ text: GOOD.text + " You should have seen it." }, "You should have");
  refused({ headline: "The share is now cheap for what it earns." }, "cheap");
  refused({ text: GOOD.text + " Sales fell because of a new rival." }, "because");
  refused({ question: "Did sales grow 10%?" }, "no numbers");
  refused({ question: "Look at sales first." }, "question mark");
  refused({ question: "What might only show up in a later report?" }, "newest report answers");
  refused({ text: "Too short." }, "characters");
});

// Answers in turn.
const answers = (...texts: Array<string | null>) => {
  const prompts: string[] = [];
  const ask: Ask = (prompt) => {
    prompts.push(prompt);
    return Promise.resolve({ text: texts[prompts.length - 1] ?? null, cost: 0 });
  };
  return { ask, prompts };
};

Deno.test("story: a refused text is asked for once more, with the reason", async () => {
  const bad = JSON.stringify({ ...GOOD, text: GOOD.text.replace("25%", "26%") });
  const { ask, prompts } = answers(bad, "```json\n" + JSON.stringify(GOOD) + "\n```", '{"ok": true}');
  assertEquals((await writeStory(ask, SOURCE)).story, GOOD);
  assertStringIncludes(prompts[1], "Your last answer was refused: Not in the SOURCE: 26");

  const no = '{"ok": false, "problem": "It mixes then and now."}';
  const twice = await writeStory(answers(JSON.stringify(GOOD), no, "no JSON").ask, SOURCE);
  assertEquals(twice, {
    story: null,
    reasons: ["It mixes then and now.", "It was not the JSON that was asked for."],
  });
  await assertRejects(() => writeStory(answers(null).ask, SOURCE), NoAnswer);
});

Deno.test("AI budget: taken before the question, settled after it, and no question without money", async () => {
  const log: string[] = [];
  const budget = (has: boolean): Budget => ({
    take: (usd) => (log.push(`take ${usd}`), Promise.resolve(has)),
    settle: (usd) => (log.push(`settle ${usd.toFixed(4)}`), Promise.resolve()),
  });
  const reply = (body: unknown, status = 200) => () => {
    log.push("ask");
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  const text = { choices: [{ message: { content: "hello" } }] };

  const paid = await askWithin(budget(true), reply({ ...text, usage: { cost: 0.001 } }))("q");
  assertEquals([paid.text, log.splice(0)], ["hello", [`take ${RESERVED_USD}`, "ask", "settle -0.0040"]]);
  // No price in the answer: it counts as the full reserve.
  await askWithin(budget(true), reply(text))("q");
  assertEquals(log.splice(0).at(-1), "settle 0.0000");
  assertEquals((await askWithin(budget(true), reply({}, 402))("q")).text, null);
  assertEquals(log.splice(0).at(-1), "settle -0.0050");
  assertEquals((await askWithin(budget(true), () => Promise.reject(new Error("cut off")))("q")).text, null);
  assertEquals(log.splice(0).at(-1), "settle 0.0000");
  assertEquals((await askWithin(budget(false), reply(text))("q")).text, null);
  assertEquals(log, [`take ${RESERVED_USD}`]);
});

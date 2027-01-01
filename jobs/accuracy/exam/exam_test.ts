import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { parsePage } from "../../../supabase/functions/_lib/figure_check/page.ts";
import file from "./answers.json" with { type: "json" };
import { keep, unkeep } from "./balance_pages.ts";
import { EXAM, named, STOPPED } from "./companies.ts";
import { scoreLines } from "./delivered.ts";
import type { OneTime } from "../../../supabase/functions/_lib/reading/events.ts";
import { newAi } from "../../../supabase/functions/_lib/reading/ai.ts";
import { gradeEvents } from "./events.ts";
import { type Answers, grade } from "./grade.ts";
import { amounts, eventSentences } from "./print.ts";

Deno.test("the exam has 60 different companies", () => {
  assertEquals(new Set(EXAM).size, 60);
});

Deno.test("the companies ever stopped stand in two halves, each once", () => {
  assertEquals(new Set(STOPPED).size, 32);
  assertEquals([...named("stopped:1"), ...named("stopped:2")], STOPPED);
  assertEquals(["exam", "AAPL"].flatMap(named), [...EXAM, "AAPL"]);
});

Deno.test("amounts are read in millions", () => {
  assertEquals(amounts("We paid $6.0 billion and $1,250 million, not $5."), [
    6000,
    1250,
  ]);
});

Deno.test("only sentences about an event with a large amount are printed, each amount once", () => {
  const text = [
    "During 2024, the Company made a payment of $6.0 billion as a deposit in its tax litigation with the government. It rained.",
    "The deposit of $6.0 billion was paid in the third quarter of the year in the tax litigation with the government.",
    "A settlement of $3 million was paid in the third quarter of the year, which is a small amount for the company.",
  ].join("\n");
  assertEquals(eventSentences(text, 400).length, 1);
});

const answers = file as unknown as Answers;

Deno.test("every company of the exam has answers, and every answer names its report", () => {
  assertEquals(Object.keys(answers).sort(), [...EXAM].sort());
  for (const { figures } of Object.values(answers)) {
    assertEquals(figures.length > 3, true);
    assertEquals(
      figures.every((one) => /^\d{10}-\d\d-\d{6}$/.test(one.report)),
      true,
    );
  }
});

Deno.test("Coca-Cola: all money it can use within a year counts, not only one of the two lines", () => {
  const row = {
    fiscal_year: 2015,
    period_end: "2015-12-31",
    cash: 7_309e6,
    short_term_investments: 4_269e6,
    debt_total: 44_213e6,
  };
  const marks = (extra: object) =>
    grade("KO", answers.KO!.figures, [{ ...row, ...extra }]).map((one) =>
      one.answer
    );
  assertEquals(marks({}), ["right", "wrong", "right"]);
  assertEquals(
    marks({ short_term_investments: 12_591e6, debt_total: undefined }),
    [
      "right",
      "right",
      "missing",
    ],
  );
});

Deno.test("a kept balance sheet says the same as the page it was made from", () => {
  const page = parsePage(
    `<table class="report"><tr><th class="tl">Balance - USD ($) $ in Millions</th><th>Dec. 31, 2025</th></tr>` +
      `<tr><td><a onclick="Show.showAR( this, 'defref_us-gaap_Cash', window )">Cash</a></td><td>$ 12</td></tr></table>`,
  )!;
  const again = unkeep(JSON.parse(JSON.stringify(keep(page))));
  assertEquals(again.rows, page.rows);
  assertEquals([again.unit, again.columns.map((one) => one.end)], [1e6, [
    "2025-12-31",
  ]]);
});

Deno.test("the score of what is handed over names each slip and each refusal", () => {
  const right = { answer: "right" as const, line: "KO 2025-12 cash" };
  const lines = scoreLines([
    {
      ticker: "KO",
      marks: [right, { answer: "wrong", line: "KO 2015-12 debt" }],
    },
    {
      ticker: "TGT",
      marks: [right],
      refused: "This Deep Dive was not delivered.",
    },
  ]);
  assertEquals(lines, [
    "wrong: KO 2015-12 debt",
    "refused: TGT: This Deep Dive was not delivered.",
    "As delivered: right 2, wrong 1, missing 0, 1 of 2 Deep Dives refused.",
  ]);
});

Deno.test("events: found by year, amount and direction; the rest is shown for a person to read", () => {
  const read = (over: Partial<OneTime>): OneTime => ({
    year_end: "2024-12-31",
    amount: 6e9,
    shows: "cash",
    effect: "-",
    what: "tax deposit",
    kind: "tax",
    comes_back: false,
    quote: "",
    ...over,
  });
  const marks = gradeEvents(answers.KO!.events!, [
    read({}),
    read({ effect: "+" }),
  ]);
  assertEquals([marks.found.length, marks.missed.length, marks.extra.length], [
    1,
    5,
    1,
  ]);
});

Deno.test("the AI is not asked once the money of the run could be used up", async () => {
  let asked = 0;
  const reply = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));
  const { ask, meter } = newAi({
    key: "k",
    model: "m",
    maxUsd: 0.015,
    wait: () => Promise.resolve(),
    request: () => {
      asked++;
      return reply({
        choices: [{ message: { content: "{}" } }],
        usage: { cost: 0.006 },
      });
    },
  });
  assertEquals(await ask("one"), "{}");
  assertEquals(await ask("two"), "{}");
  assertEquals(await ask("three"), null);
  assertEquals([asked, meter.refused, meter.spent], [2, 1, 0.012]);
});

Deno.test("questions asked together wait for each other's real cost, and are not refused", async () => {
  let open = 0, most = 0;
  const { ask, meter } = newAi({
    key: "k",
    model: "m",
    maxUsd: 0.016,
    request: async () => {
      most = Math.max(most, ++open);
      await new Promise((done) => setTimeout(done, 1));
      open--;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "{}" } }],
          usage: { cost: 0.001 },
        }),
      );
    },
  });
  const answers = await Promise.all(
    Array.from({ length: 6 }, (_, i) => ask(String(i))),
  );
  assertEquals(
    [answers.every((one) => one === "{}"), meter.refused, most <= 2],
    [true, 0, true],
  );
});

Deno.test("at most twelve questions are open at the service at once, and a 402 is asked again (AXIS, CNO, TAL, 2027)", async () => {
  let open = 0, most = 0, asked = 0;
  const said: string[] = [];
  const log = console.log;
  console.log = (line: string) => said.push(line);
  try {
    const { ask, meter } = newAi({
      key: "secret-key",
      model: "m",
      maxUsd: 5,
      wait: () => Promise.resolve(),
      request: async () => {
        most = Math.max(most, ++open);
        await new Promise((done) => setTimeout(done, 1));
        open--;
        // Every fifth question is refused for the moment.
        if (++asked % 5 === 0) {
          return new Response(
            JSON.stringify({
              error: {
                message:
                  "You requested up to 16000 tokens, but can only afford 310.",
              },
            }),
            { status: 402 },
          );
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: "{}" } }],
            usage: { cost: 0.001 },
          }),
        );
      },
    });
    const answers = await Promise.all(
      Array.from({ length: 40 }, (_, i) => ask(String(i))),
    );
    assertEquals([
      answers.every((one) => one === "{}"),
      most,
      meter.refused,
      meter.calls,
    ], [true, 12, 0, 40]);
    // A refusal costs nothing, and its reason is printed without the key.
    assertEquals(Math.round(meter.spent * 1000), 40);
    assertEquals(
      said[0],
      "The AI service answered 402: You requested up to 16000 tokens, but can only afford 310.",
    );
    assertEquals(said.some((line) => line.includes("secret-key")), false);
    // After the refusals fewer are open at once.
    open = most = 0;
    await Promise.all(Array.from({ length: 10 }, (_, i) => ask(`later ${i}`)));
    assert(most <= 6, `open at once after a 402: ${most}`);
  } finally {
    console.log = log;
  }
});

Deno.test("a low account: a question refused for lack of money is asked again more than three times (Tyler, 2027)", async () => {
  const log = console.log;
  console.log = () => {};
  try {
    let asked = 0;
    const waits: number[] = [];
    const ai = (refusals: number) =>
      newAi({
        key: "k",
        model: "m",
        maxUsd: 5,
        wait: (ms) => Promise.resolve(void waits.push(ms)),
        request: () =>
          Promise.resolve(
            ++asked <= refusals
              ? new Response("{}", { status: 402 })
              : new Response(
                JSON.stringify({
                  choices: [{ message: { content: "{}" } }],
                  usage: { cost: 0.001 },
                }),
              ),
          ),
      });
    assertEquals(await ai(6).ask("one"), "{}");
    assertEquals(waits, [5_000, 10_000, 15_000, 20_000, 20_000, 20_000]);
    // An empty account ends it: nine refusals and no more.
    asked = 0;
    assertEquals(await ai(100).ask("one"), null);
    assertEquals(asked, 9);
  } finally {
    console.log = log;
  }
});

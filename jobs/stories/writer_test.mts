import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { type Deps, factPrompt, OPENINGS, parseDraft, reportProblem, summary, type Work, writeStories } from "./writer.mts";

const SENTENCE = "Services net sales increased 14 percent during 2026 due to more people using the App Store.";
const HTML = "<p>Item 7. Management's Discussion</p>" + `<p>${SENTENCE} We opened stores in 3 countries. Sales in millions: 478,834.</p>` +
  "<p>We make phones and computers that people use at home and at work.</p>".repeat(40) + "<p>Item 8. Financial Statements</p>";
const URL = "https://www.sec.gov/a.htm";

const work = (over: Partial<Work> = {}): Work => ({
  ticker: "AAPL",
  name: "Apple",
  fact: { key: "kept:1", topic: "kept", angle: "Profit.", facts: "It kept 28 cents.", figure: "28¢", way: "up" },
  report: { url: URL, form: "10-K", title: "Yearly report (10-K)", date: "2026-10-30" },
  first: "fact",
  told: ["An old story."],
  ...over,
});

function setup(works: Work[], answers: string[], post: (body: Record<string, unknown>) => number = () => 200, editor: string[] = []) {
  const asked: string[] = [];
  const posted: Array<Record<string, unknown>> = [];
  const d: Deps = {
    api: {
      get: (path) => Promise.resolve({ data: { week: "2026-12-27", companies: path.includes("after") ? [] : works, next: path.includes("after") ? null : "AAPL" } }),
      post: (_path, body) => {
        posted.push(body as Record<string, unknown>);
        const status = post(body as Record<string, unknown>);
        return Promise.resolve({ status, body: status === 200 ? { data: { figure: "28¢", source: {} } } : { error_message: "Not in the facts: 31." } });
      },
    },
    ask: (prompt) => {
      asked.push(prompt);
      if (prompt.includes("strict editor")) return Promise.resolve({ text: editor.shift() ?? '{"ok": true}', cost: 0 });
      return Promise.resolve({ text: answers.shift() ?? "", cost: 0.001 });
    },
    page: (url) => Promise.resolve(url === URL ? HTML : null),
    log: () => {},
  };
  return { d, asked, posted };
}
const options = { model: "m", dryRun: false, maxCost: 1, only: [] };
const FACT = '{"headline":"Apple keeps 28 cents of every dollar.","text":"The rest pays for people, shops and taxes."}';
const REPORT = JSON.stringify({
  headline: "Apple's services keep growing.",
  text: "Their sales went up 14 percent in 2026, because more people use the App Store, the company says.",
  figure: "14%",
  quote: SENTENCE,
});

Deno.test("a good answer is sent once, with the fact it tells", async () => {
  const { d, posted, asked } = setup([work()], ["```json\n" + FACT + "\n```"]);
  const result = await writeStories(d, options);
  // Checked first, then looked at by the editor, then stored.
  assertEquals([result.stories.length, posted.map((p) => p.dry_run), asked.length], [1, [true, false], 2]);
  assertEquals(posted[1].fact_key, "kept:1");
  assert(asked[0].includes("An old story."));
  assert(summary(result, true).includes("nothing stored"));
});

Deno.test("a refused story goes back once with the reason, then the other subject is tried", async () => {
  const { d, asked, posted } = setup([work()], [FACT, FACT, REPORT], (b) => b.fact_key ? 422 : 200);
  const result = await writeStories(d, options);
  assert(asked[1].includes("Not in the facts: 31."));
  assertEquals([result.stories[0].kind, posted.length, posted[2].report_url], ["report", 4, URL]);
});

Deno.test("no story is better than a wrong one", async () => {
  const { d, posted } = setup([work({ report: null })], ["nonsense", "{}"]);
  const result = await writeStories(d, options);
  assertEquals([result.stories.length, posted.length, result.failed[0].ticker], [0, 0, "AAPL"]);
});

Deno.test("the run stops at its money limit and leaves out companies that were not asked for", async () => {
  const two = [work(), work({ ticker: "MSFT" })];
  const poor = await writeStories(setup(two, [FACT, FACT]).d, { ...options, maxCost: 0.002 });
  assertEquals([poor.stories.length, poor.stopped], [1, true]);
  const one = await writeStories(setup(two, [FACT, FACT]).d, { ...options, only: ["MSFT"] });
  assertEquals(one.stories.map((s) => s.ticker), ["MSFT"]);
});

Deno.test("a story from a report must stand in the report", () => {
  const source = `${SENTENCE} We opened stores in 3 countries. Sales in millions: 478,834.`;
  const draft = parseDraft(REPORT)!;
  assertEquals(reportProblem(draft, source), null);
  assertEquals(reportProblem({ ...draft, text: `${draft.text} It sold $478.8 billion.` }, source), null);
  assert(reportProblem({ ...draft, quote: "Services net sales went through the roof in the year 2026, we think." }, source)?.includes("quote"));
  assert(reportProblem({ ...draft, text: `${draft.text} It is in 5 countries.` }, source)?.includes("5"));
  assert(reportProblem({ ...draft, text: `${draft.text} It was 17% before.` }, source)?.includes("17%"));
  assert(reportProblem({ ...draft, figure: "15%" }, source)?.includes("figure"));
  assert(reportProblem({ ...draft, headline: "Apple's services sell less." }, source)?.includes("other way"));
});

Deno.test("the prompt has the source and no more than the source", () => {
  const prompt = factPrompt(work(), null);
  assert(prompt.includes("SOURCE\nIt kept 28 cents.\nEND OF SOURCE"));
});

Deno.test("the editor can send a story back, and an answer it cannot read is a no", async () => {
  const { d, asked } = setup([work({ report: null })], [FACT, FACT], () => 200, ['{"ok": false, "problem": "It is about sales."}', "hm"]);
  const result = await writeStories(d, options);
  assertEquals(result.stories.length, 0);
  assert(asked[2].includes("It is about sales."));
});

Deno.test("a company that goes wrong does not stop the others", async () => {
  const { d } = setup([work(), work({ ticker: "MSFT" })], [FACT, REPORT, FACT], (b) => b.ticker === "AAPL" ? 500 : 200);
  const result = await writeStories(d, options);
  assertEquals([result.failed[0].ticker, result.stories[0].ticker], ["AAPL", "MSFT"]);
});

Deno.test("a question that would go over the money limit is not asked", async () => {
  const { d, asked } = setup([work()], []);
  d.ask = () => {
    asked.push("");
    return Promise.resolve({ text: FACT, cost: 0.2 });
  };
  const result = await writeStories(d, { ...options, maxCost: 0.25 });
  assertEquals([asked.length, result.cost, result.stopped], [1, 0.2, true]);
});

Deno.test("the headlines of one Sunday do not all open the same way", async () => {
  const { d, asked } = setup(["A", "B", "C"].map((ticker) => work({ ticker })), [FACT, FACT, FACT]);
  await writeStories(d, options);
  const openings = asked.filter((p) => !p.includes("strict editor")).map((p) => OPENINGS.findIndex((o) => p.includes(o)));
  assertEquals([...openings].sort(), [0, 1, 2]);
});

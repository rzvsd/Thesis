import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { buildContext, buildDeepDiveV2Html, renderDeepDiveV2, withoutEmptyCards } from "./render.ts";
import { points, SHORT_ID } from "./short.ts";
import { bigQuestion, checkResult, ref } from "./story.ts";
import { sampleApplePack, sampleBankPack, sampleLossmakerPack, sampleReport } from "./testdata_pack.ts";
import { sampleInstitutionalReport } from "../testdata/editorial_institutional.ts";
import { sampleSparseReport } from "../testdata/editorial_sparse.ts";

const OPTS = { downloadUrl: "https://example.com" };
const sectionOf = (html: string) => /<section id="short">[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
const words = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const shortOf = (report: unknown) => sectionOf(buildDeepDiveV2Html(report as never, OPTS));

Deno.test("Short version: opens first, with the answer, both sides, the value, the numbers, charts and tests", () => {
  const report = sampleReport(sampleApplePack());
  const r = renderDeepDiveV2(report, OPTS);
  assertEquals(/<section id="([a-z]+)">/.exec(r.html)?.[1], SHORT_ID);
  assertStringIncludes(r.html, '<body class="short-view">');
  const html = sectionOf(r.html), text = words(html);
  const c = buildContext(report);
  assertStringIncludes(text, bigQuestion(c));
  // The answer is the one of the full report, word for word.
  assertStringIncludes(text, r.chapters.find((ch) => ch.id === "bottom")!.verdict.lead);
  for (
    const title of ["What is good", "What is worrying", "What a share could be worth", "More key numbers"]
  ) {
    assertStringIncludes(text, title);
  }
  // The same three values as the model, and the same tests as the Risks chapter.
  for (const s of c.d.dcf!.scenarios) assertStringIncludes(text, `$${Math.round(s.value)}`);
  for (const k of c.d.checks) assertStringIncludes(text, checkResult(k));
  const charts = html.match(/<div class="chart">/g)?.length ?? 0;
  assert(charts >= 2 && charts <= 3, `${charts} charts`);
  assertStringIncludes(html, 'href="#summary">Read the full Deep Dive</a>');
});

Deno.test("Short version: at most three good points and four worries, only from numbers on record", () => {
  const apple = points(buildContext(sampleReport(sampleApplePack())));
  assert(apple.good.length > 0 && apple.good.length <= 3 && apple.worry.length <= 4);
  const loss = points(buildContext(sampleReport(sampleLossmakerPack())));
  assertStringIncludes(loss.worry[0], "It lost ");
  assertStringIncludes(loss.worry.join(" "), "would last about 7.0 years");
  assertEquals(points(buildContext({} as never)), { good: [], worry: [] });
});

Deno.test("Short version: a test that gives a warning is a worry, never a good point or silence", () => {
  // Sales up, but under the limit: Jpmorgan Chase 2025 had this as a good point and no worry at all.
  const pack = sampleApplePack();
  const at = pack.annual.at(-1)!;
  at.revenue = pack.annual.at(-2)!.revenue! * 1.01;
  // Little of the profit arrives as cash: Berkshire Hathaway 2025.
  for (const row of pack.annual) row.free_cash_flow = row.net_income! * 0.3;
  const c = buildContext(sampleReport(pack));
  const failing = c.d.checks.filter((k) => k.passes === false).map((k) => k.key);
  assert(failing.includes("revenue_growth") && failing.includes("fcf_conversion"), failing.join());
  const { good, worry } = points(c);
  assertEquals(good.some((x) => x.startsWith("Sales")), false);
  assertStringIncludes(worry.join(" "), "Sales grew 1.0% to");
  assertStringIncludes(worry.join(" "), "under our limit of");
  assertStringIncludes(worry.join(" "), "Over three years only 30% of the profit arrived as free cash");
});

Deno.test("the first sentence does not say fast growth over a year in which sales fell (Moderna, Tesla)", () => {
  const pack = sampleApplePack();
  pack.annual.at(-1)!.revenue = pack.annual.at(-2)!.revenue! * 0.9;
  const text = words(shortOf(sampleReport(pack)));
  assertStringIncludes(text, "over the years, but sales fell 10.0% in fiscal 2025.");
});

Deno.test("a loss with cash left over is not asked how long its cash lasts (Ford)", () => {
  const pack = sampleLossmakerPack();
  assertStringIncludes(bigQuestion(buildContext(sampleReport(pack))), "of cash runs down");
  pack.annual.at(-1)!.free_cash_flow = 5_000_000;
  assertEquals(bigQuestion(buildContext(sampleReport(pack))).includes("runs down"), false);
});

Deno.test("Short version: without a value estimate it has no such card, no empty box and no sentence about it", () => {
  const html = shortOf(sampleReport(sampleLossmakerPack())), text = words(html);
  assertEquals(/DCF|worth|model|estimate/i.test(text), false, text);
  assertEquals(html.includes('class="nodata"'), false);
});

Deno.test("Short version: old, thin, empty and bank reports have no gap to show", () => {
  const reports: Array<[string, unknown]> = [
    ["bank", sampleReport(sampleBankPack())],
    ["legacy", sampleInstitutionalReport("job-1", "report-1")],
    ["sparse", sampleSparseReport("job-2", "report-2")],
    ["empty", {}],
  ];
  for (const [name, report] of reports) {
    const html = shortOf(report), text = words(html);
    assert(html.length > 0, name);
    for (const gap of ["Not disclosed", "n/a", "NaN", "undefined", "null", "Infinity", "[[ref"]) {
      assertEquals(text.includes(gap), false, `${name}: ${gap}`);
    }
    assertEquals(html.includes('class="nodata"'), false, name);
    assertStringIncludes(html, "Read the full Deep Dive");
  }
});

Deno.test("Short version: a company in euros shows euros and compares with no price", () => {
  const pack = sampleApplePack();
  pack.currency = "EUR";
  const html = shortOf(sampleReport(pack));
  assertStringIncludes(html, "€");
  assertEquals(html.includes("$") || html.includes("data-dd="), false);
});

Deno.test("Short version: hostile names stay text", () => {
  const html = shortOf(
    sampleReport(sampleApplePack(), { issuer: { name: "<img src=x onerror=alert(1)> Inc." } }),
  );
  assertEquals(html.includes("<img"), false);
});

Deno.test("a chart without data leaves with the words that point to it, and nothing else does", () => {
  const chapter = {
    id: "x",
    chip: "X",
    src: "",
    h2: "X",
    verdict: { lead: "Sales grew 2.5%.", body: "" },
    story: [{
      lead: "First.",
      body: `Sales grew 2.5% (${ref("a")}). The rest is in ${ref("a")}. It costs $1.5B (${ref("b")}).`,
    }],
    cards: [
      { id: "a", title: "A", html: '<div class="nodata">Not disclosed</div>' },
      { id: "b", title: "B", html: "<svg></svg>" },
    ],
    upshot: null,
  };
  const out = withoutEmptyCards(chapter);
  assertEquals(out.cards.map((x) => x.id), ["b"]);
  assertEquals(out.story[0].body, `Sales grew 2.5%. It costs $1.5B (${ref("b")}).`);
  // No empty box anywhere on a page with thin data.
  for (const report of [sampleReport(sampleLossmakerPack()), sampleSparseReport("a", "b"), {}]) {
    const r = renderDeepDiveV2(report as never, OPTS);
    assertEquals(r.problems, []);
    assertEquals(r.html.replace(/<style>[\s\S]*?<\/style>/g, "").includes('class="nodata"'), false);
  }
});

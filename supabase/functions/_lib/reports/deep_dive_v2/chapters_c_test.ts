import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { bottom, events, sources } from "./chapters_c.ts";
import { buildContext } from "./render.ts";
import { type Chapter, localRefProblems } from "./story.ts";
import { sampleApplePack, sampleLossmakerPack, sampleReport } from "./testdata_pack.ts";

const apple = () => buildContext(sampleReport(sampleApplePack()));

Deno.test("events: filings newest first without the codes of the SEC", () => {
  const ch = events(apple());
  assertStringIncludes(ch.verdict.lead, "10 filings in the 12 months to 31 Oct 2025");
  const html = ch.cards[0].html;
  assertEquals((html.match(/class="e"/g) ?? []).length, 10);
  assertStringIncludes(html, 'Results <span class="tag">8-K</span>');
  assertEquals(html.includes("2.02"), false);
  assertStringIncludes(html, "Shareholder votes");
  assert(html.indexOf("31 Oct 2025") < html.indexOf("30 Jan 2025"));
  assertRefsLocal(ch);
});

Deno.test("bottom line: big question, answer, four ways to be wrong", () => {
  const ch = bottom(apple());
  assertStringIncludes(ch.intro ?? "", "The big question");
  // The answer comes from the question (EPS against sales), the tests follow it.
  assertStringIncludes(ch.verdict.lead, "Yes in fiscal 2025: earnings per share rose");
  assertStringIncludes(ch.verdict.body, "All four tests in the Risks chapter pass");
  assertEquals((ch.cards[0].html.match(/<i>/g) ?? []).length, 4);
  assertStringIncludes(ch.cards[0].html, "Sales growth falls below");
  const loss = bottom(buildContext(sampleReport(sampleLossmakerPack())));
  assertStringIncludes(loss.verdict.lead, "Not yet");
  assertStringIncludes(loss.verdict.body, "two give a warning");
  // A test that gives a warning is never described as close to its line, nor as holding the answer in place.
  assertEquals((loss.upshot ?? "").includes("stays the same while"), false);
  assertStringIncludes(
    loss.upshot ?? "",
    "these warnings go away: operating margin was −21.7%, and our limit is 0%; share count rose 5.9%, and our limit is a rise of 1%",
  );
  assertEquals(loss.story[2].body.includes("closest to its line"), false);
  assertRefsLocal(ch);
  assertRefsLocal(loss);
  // EPS down while sales rose: the answer is no.
  const pack = sampleApplePack();
  pack.annual[pack.annual.length - 1].eps_diluted = 5.33;
  const down = bottom(buildContext(sampleReport(pack)));
  assertStringIncludes(down.verdict.lead, "Not in fiscal 2025");
  assertEquals(down.story[0].lead.includes("yes"), false);
});

Deno.test("sources: the table first, then dates and gaps, then the method", () => {
  const ch = sources(apple());
  assertEquals(ch.cards[0].title, "Where the data comes from");
  assertEquals(ch.cards[0].span2, true);
  assertStringIncludes(ch.cards[0].html, "11 fiscal years");
  assertEquals(ch.story.length, 0);
  assertEquals(ch.upshot, null);
  assertStringIncludes(ch.cards[1].html, "17 of the 17 yearly figures");
  assertStringIncludes(ch.cards[2].html, "kept between −5% and 15%");
});

function assert(v: boolean) {
  assertEquals(v, true);
}

function assertRefsLocal(ch: Chapter): void {
  assertEquals(localRefProblems(ch), []);
}

Deno.test("events: filings after the as-of date or older than 12 months are left out", () => {
  const pack = sampleApplePack();
  pack.filings = [
    ...pack.filings,
    { form: "8-K", filing_date: "2025-12-01", accession: "late", items: "5.02" },
    { form: "8-K", filing_date: "2024-06-01", accession: "old", items: "8.01" },
  ];
  const ch = events(buildContext(sampleReport(pack)));
  assertStringIncludes(ch.verdict.lead, "10 filings in the 12 months to 31 Oct 2025");
  assertEquals(ch.cards[0].html.includes("1 Dec 2025"), false);
  assertEquals(ch.cards[0].html.includes("1 Jun 2024"), false);
});

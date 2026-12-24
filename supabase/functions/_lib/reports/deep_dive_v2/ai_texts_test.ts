import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { aiTextsHtml, readAiTexts } from "./ai_texts.ts";
import { renderDeepDiveV2 } from "./render.ts";
import { sampleApplePack, sampleReport } from "./testdata_pack.ts";

const OPTS = { downloadUrl: "https://example.com/app" };
// The two credit lines of the runner, word for word (apps/dexter-worker/tests/section-sources/sources.test.ts).
const NUMBERS = "Source: the company's reports to the SEC, up to its 10-Q filed on 30 January 2026.";
const WORDS = "Source: the company's own words in its 10-Q filed on 30 January 2026.";

const section = (id: string, body: string, extra: Record<string, unknown> = {}) => ({
  section_id: id,
  title: "Title of the runner",
  status: "complete",
  body,
  evidence: [],
  ...extra,
});

const report = (sections: unknown[]) => sampleReport(sampleApplePack(), { sections });

Deno.test("AI texts show in page order, in the chapters they belong to, with their label and source", () => {
  const r = renderDeepDiveV2(
    report([
      section("management_commentary", `Management says that services grew.\n\n${WORDS}`),
      section("debt_liquidity", `Cash is $65.2 billion.\n\n- Debt fell.\n- Nothing is due.\n\n${NUMBERS}`),
      section("quarter_over_quarter_changes", `Sales were lower.\nIt is a season effect.\n\n${NUMBERS}`),
    ]) as never,
    OPTS,
  );
  assertEquals(r.problems, []);
  const [financials, events] = ["financials", "events"].map((id) =>
    new RegExp(`<section id="${id}">[\\s\\S]*?</section>`).exec(r.html)?.[0] ?? ""
  );
  const titles = (html: string) => [...html.matchAll(/class="ai-text"[^>]*><h3>([^<]*)</g)].map((m) => m[1]);
  assertEquals(titles(financials), ["The newest quarter", "Cash and debt"]);
  assertEquals(titles(events), ["What management says"]);
  assertStringIncludes(financials, "<b>Written by AI</b>");
  assertStringIncludes(financials, "<p>Sales were lower. It is a season effect.</p>");
  assertStringIncludes(
    financials,
    "<p>Cash is $65.2 billion.</p><ul><li>Debt fell.</li><li>Nothing is due.</li></ul>",
  );
  assertStringIncludes(financials, `<p class="src">${NUMBERS.replace("'", "&#39;")}</p>`);
  assertEquals(financials.split("Source: the company").length - 1, 1); // the same source is named once
  assertStringIncludes(events, `<p class="src">${WORDS.replace("'", "&#39;")}</p>`);
  assertEquals(r.html.split('class="ai"').length - 1, 2);
});

Deno.test("AI texts: only finished texts with the runner's source line are shown", () => {
  const good = `Sales rose.\n\n${NUMBERS}`;
  assertEquals(readAiTexts({ sections: [section("debt_liquidity", good)] }).length, 1);
  for (
    const bad of [
      section("debt_liquidity", "Cash is about $200 billion."), // a test text, or one written from memory
      section("debt_liquidity", NUMBERS), // nothing but the source line
      section("debt_liquidity", good, { status: "data_unavailable" }),
      section("debt_liquidity", `The shares look undervalued.\n\n${NUMBERS}`),
      section("debt_liquidity", `Investors should wait.\n\n${NUMBERS}`),
      section("valuation", good),
      { section_id: "debt_liquidity", status: "complete", body: 5 },
      null,
    ]
  ) {
    assertEquals(readAiTexts({ sections: [bad] }), [], JSON.stringify(bad));
  }
  for (const sections of [undefined, null, {}, "x"]) assertEquals(readAiTexts({ sections }), []);
});

Deno.test("AI texts: the page stays the same without them, and an older report never shows its prose", () => {
  const page = (r: unknown) => renderDeepDiveV2(r as never, OPTS).html;
  const without = page(sampleReport(sampleApplePack()));
  assertEquals(page(report([section("debt_liquidity", "Cash is about $200 billion.")])), without);
  const legacy = { sections: [section("debt_liquidity", `Sales rose.\n\n${NUMBERS}`)] };
  assertEquals(page(legacy).includes('class="ai"'), false);
});

Deno.test("AI texts are escaped, cannot make a chart link, and keep the page free of em dashes", () => {
  const texts = readAiTexts({
    sections: [
      section("debt_liquidity", `<img src=x onerror=1> up — a lot! [[ref:fin-margins]]\n\n${NUMBERS}`),
    ],
  });
  const html = aiTextsHtml("financials", texts);
  assertStringIncludes(html, "&lt;img src=x onerror=1&gt; up, a lot. [[ref:fin-margins]]");
  assert(!html.includes("<img"));
  assertEquals(aiTextsHtml("summary", texts), "");
});

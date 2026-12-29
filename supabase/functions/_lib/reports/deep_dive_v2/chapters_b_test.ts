import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { risks, value } from "./chapters_b.ts";
import { buildContext, renderDeepDiveV2 } from "./render.ts";
import { type Chapter, localRefProblems } from "./story.ts";
import { sampleApplePack, sampleBankPack, sampleLossmakerPack, sampleReport } from "./testdata_pack.ts";

const PAGE = { downloadUrl: "https://example.com" };
const apple = () => buildContext(sampleReport(sampleApplePack()));

Deno.test("price: the price to earnings and nothing about what a share is worth (D37)", () => {
  const c = apple(), ch = value(c)!;
  assertEquals(ch.cards.map((x) => x.id), ["val-ratios"]);
  assertStringIncludes(ch.cards[0].html, '<span data-dd="pe">Type a price</span>');
  assertStringIncludes(ch.story[0].lead, "a price you choose");
  assertRefsLocal(ch);
  const priced = value(buildContext(sampleReport({ ...sampleBankPack(), sic: "7372" })));
  assertEquals(priced, null); // no profit per share in this sample
  const pack = sampleApplePack();
  pack.price_at_filing = { value: 191, date: "2025-10-31", source: "test" };
  const quoted = value(buildContext(sampleReport(pack)))!;
  assertEquals(
    quoted.story[0].lead,
    "At the $191.00 close on 31 Oct 2025, the price is 25.6x earnings per share.",
  );
});

Deno.test("no Deep Dive says what a share is worth or how sales will grow (D37)", () => {
  const euro = { ...sampleApplePack(), currency: "EUR" };
  const priced = {
    ...sampleApplePack(),
    price_at_filing: { value: 191, date: "2025-10-31", source: "test" },
  };
  for (const pack of [sampleApplePack(), priced, euro, sampleBankPack(), sampleLossmakerPack()]) {
    const r = renderDeepDiveV2(sampleReport(pack), PAGE);
    assertEquals(r.problems, []);
    assertEquals(r.chapters.some((ch) => ch.id === "forecasts"), false);
    const text = r.html.replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>/g, " ").replace(
      /<[^>]+>/g,
      " ",
    );
    const said =
      /be worth|worth \$|\bmodel|DCF|forecast|(bear|base|bull) (case|value)|value estimate|discount rate|the price assumes/i
        .exec(text);
    assertEquals(said && text.slice(Math.max(0, said.index - 60), said.index + 40), null);
  }
});

Deno.test("a loss-maker: how long the cash lasts stands at the top, without an empty chapter or chart", () => {
  const r = renderDeepDiveV2(sampleReport(sampleLossmakerPack()), PAGE);
  assertEquals(r.chapters.some((ch) => ch.id === "value"), false);
  const box = /<div class="pricebox[\s\S]*?class="kpis"/.exec(r.html)![0];
  assertStringIncludes(box.replace(/<[^>]+>/g, ""), "$98.0M of cash would last about 7.0 years");
  assertEquals(r.html.includes('class="nodata"'), false);
});

Deno.test("risks: four kill switches with status", () => {
  const ch = risks(apple());
  // Apple grew 6.4%, more than the 5.5% of a usual year before it (D40).
  assertEquals(ch.verdict.lead, "All four tests pass on fiscal 2025 numbers, and debt is not one of them.");
  const html = ch.cards[0].html;
  assertEquals((html.match(/class="k"/g) ?? []).length, 4);
  assertStringIncludes(html, "status ok");
  const loss = risks(buildContext(sampleReport(sampleLossmakerPack())));
  assertStringIncludes(loss.cards[0].html, "status bad");
  assertEquals(/\bToday\b/.test(loss.story[1].body), false);
  assertRefsLocal(ch);
  assertRefsLocal(loss);
});

function assertRefsLocal(ch: Chapter): void {
  assertEquals(localRefProblems(ch), []);
}

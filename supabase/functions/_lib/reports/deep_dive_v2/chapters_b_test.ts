import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { forecasts as forecastsOrNull, modelRange, risks, value as valueOrNull } from "./chapters_b.ts";
import { priceSentence } from "./chapters_a.ts";
import { buildContext, buildDeepDiveV2Html, renderDeepDiveV2 } from "./render.ts";
import { type Chapter, type Ctx, localRefProblems } from "./story.ts";
import { sampleApplePack, sampleBankPack, sampleLossmakerPack, sampleReport } from "./testdata_pack.ts";

const value = (c: Ctx) => valueOrNull(c)!;
const forecasts = (c: Ctx) => forecastsOrNull(c)!;
const PAGE = { downloadUrl: "https://example.com" };
const apple = () => buildContext(sampleReport(sampleApplePack()));

Deno.test("value: model range with a hidden movable marker when no price is stored", () => {
  const c = apple();
  const ch = value(c);
  assertStringIncludes(ch.verdict.lead, "base value at $126 a share, in a range of $101 to $157");
  assertStringIncludes(ch.story[2].lead, "a price you choose");
  const svg = modelRange(c, 720);
  assertStringIncludes(svg, 'data-dd="marker"');
  assertStringIncludes(svg, 'display="none"');
  assertEquals(svg.includes('style="display:none"'), false);
  const ratios = ch.cards.find((x) => x.id === "val-ratios")?.html ?? "";
  for (const k of ["pe", "gap", "implied"]) assertStringIncludes(ratios, `data-dd="${k}"`);
  assertStringIncludes(ratios, "Type a price");
  assertEquals(ch.cards.some((x) => x.id === "val-heat"), false); // the grid is in Forecasts (SPEC 09)
  assertStringIncludes(forecasts(c).cards.find((x) => x.id === "fc-heat")?.html ?? "", "hm-");
  assertRefsLocal(ch);
});

Deno.test("value: a stored price is quoted with its date and the marker shows", () => {
  // The figures of the bank sample, as an ordinary company: a bank itself gets no value (financial_test.ts).
  const c = buildContext(sampleReport({ ...sampleBankPack(), sic: "7372" }));
  const ch = value(c);
  assertStringIncludes(ch.verdict.body, "At the $61.50 close on 27 Feb 2026");
  // Implied growth covers years 1 to 5, then the fade, never "ten years".
  assertStringIncludes(ch.verdict.body, "for five years, then slows to 2.5% by year ten");
  assertEquals(JSON.stringify(ch).includes("for ten years"), false);
  assertEquals(JSON.stringify(ch).includes("for a decade"), false);
  assertEquals(modelRange(c, 360).includes('display="none"'), false);
  assertRefsLocal(ch);
});

Deno.test("no value estimate: said once, with how long the cash lasts, and no empty chapter or chart", () => {
  const r = renderDeepDiveV2(sampleReport(sampleLossmakerPack()), PAGE);
  assertEquals(valueOrNull(buildContext(sampleReport(sampleLossmakerPack()))), null);
  assertEquals(r.chapters.some((ch) => ["value", "forecasts"].includes(ch.id)), false);
  assertEquals(r.problems, []);
  const text = r.html.replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, "").replace(
    /<[^>]+>/g,
    "",
  );
  assertEquals(text.match(/No value estimate/g)?.length, 1);
  assertEquals(text.match(/three straight years/g)?.length, 1);
  assertStringIncludes(text, "$98.0M of cash would last about 7.0 years");
  for (const old of ["nothing to compare", "No model", "stays empty", "The cases return", "cannot run"]) {
    assertEquals(text.includes(old), false, old);
  }
  assertEquals(r.html.includes('class="nodata"'), false);
});

Deno.test("no model but a profit: the price to earnings stays, without an empty range", () => {
  const pack = sampleApplePack();
  delete pack.annual.at(-1)!.debt_total;
  const ch = value(buildContext(sampleReport(pack)));
  assertEquals(ch.verdict.lead, "Only the price to earnings can be compared here.");
  assertEquals(ch.cards.map((x) => x.id), ["val-ratios"]);
  assertStringIncludes(ch.cards[0].html, 'data-dd="pe"');
  assertEquals(ch.cards[0].html.includes("n/a"), false);
  assertRefsLocal(ch);
});

Deno.test("forecasts: base path labelled as a model", () => {
  const ch = forecasts(apple());
  assertStringIncludes(ch.verdict.body, "not a forecast from management");
  assertStringIncludes(ch.cards[0].html, "FY2035");
  assertRefsLocal(ch);
});

Deno.test("risks: four kill switches with status", () => {
  const ch = risks(apple());
  // Apple grew 6.4%, under the 9.1% that its own past had set before the year (finding 06).
  assertEquals(ch.verdict.lead, "One of the four tests gives a warning.");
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

Deno.test("no range below zero: the page says that the debt is larger, everywhere (Clearway, Charter)", () => {
  const packWith = (debt: number) => {
    const pack = sampleApplePack();
    pack.annual.at(-1)!.debt_total = debt;
    return pack;
  };
  const withDebt = (debt: number) => buildContext(sampleReport(packWith(debt)));
  const net = apple().d.dcf!;
  const worth = (key: string) => net.scenarios.find((s) => s.key === key)!.value * net.shares - net.netCash;
  const cash = apple().d.cash.at(-1)!;
  for (
    const [debt, words] of [[worth("base") * 1.1, ""], [worth("bear") * 1.05, "in the bear case "]] as const
  ) {
    const c = withDebt(cash + debt);
    assertEquals(c.d.dcf, null);
    assertEquals(c.data.scenarios, null);
    const ch = value(c), html = buildDeepDiveV2Html(sampleReport(packWith(debt + cash)), PAGE);
    assertStringIncludes(html, "It does not mean that the shares have no value.");
    assertEquals(forecastsOrNull(c), null);
    const why = `${words}the net debt is larger than what the model finds the business worth`;
    assertStringIncludes(html.toLowerCase(), why);
    assertEquals(priceSentence(c), "");
    const text = JSON.stringify(ch);
    assertEquals(/−\$\d/.test(text), false);
    assertEquals(text.includes("three straight years"), false);
  }
});

Deno.test("no model for want of the debt says that, not that the cash flow is short (TSMC)", () => {
  const pack = sampleApplePack();
  delete pack.annual.at(-1)!.debt_total;
  const c = buildContext(sampleReport(pack));
  const html = buildDeepDiveV2Html(sampleReport(pack), PAGE);
  assertStringIncludes(html, "does not give its debt for fiscal 2025");
  assertEquals(html.match(/once the debt is on record/g)?.length, 1);
  assertEquals(value(c).upshot, "One share earned $7.47 in fiscal 2025.");
});

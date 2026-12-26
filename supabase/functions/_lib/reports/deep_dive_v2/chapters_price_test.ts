import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { sharePrice, yearEnds } from "./chapters_price.ts";
import { buildChapters, buildContext, buildDeepDiveV2Html } from "./render.ts";
import { localRefProblems } from "./story.ts";
import { sampleApplePack, sampleReport } from "./testdata_pack.ts";

function report(months: number, price: (i: number) => number) {
  const points = Array.from({ length: months }, (_, i) => {
    const month = 2026 * 12 + 10 - (months - 1 - i);
    return [`${Math.floor(month / 12)}-${String(month % 12 + 1).padStart(2, "0")}-27`, price(i)];
  });
  return sampleReport(sampleApplePack(), { month_prices: { source: "SEC", points } });
}

function chapter(months: number, price: (i: number) => number) {
  const c = buildContext(report(months, price));
  return sharePrice(c, c.f.monthPrices);
}

Deno.test("share price: says what it did over one, five and ten years, with the day", () => {
  const ch = chapter(121, (i) => 100 + i);
  assertEquals(localRefProblems(ch), []);
  assertEquals(ch.verdict.lead, "Apple's share price rose 38% in five years.");
  assertStringIncludes(ch.verdict.body, "$220.00 on 27 Nov 2026");
  assertStringIncludes(ch.verdict.body, "when this Deep Dive was made");
  assertStringIncludes(ch.story[0].body, "rose 6% over one year (from $208.00)");
  assertStringIncludes(ch.story[0].body, "rose 120% over ten years (from $100.00)");
  assertEquals(ch.story[1].body.includes("deepest fall"), false);
});

Deno.test("share price: the deepest fall is from a high to a later low", () => {
  const ch = chapter(61, (i) => (i < 20 ? 100 + i : i < 30 ? 60 : 200));
  assertStringIncludes(
    ch.story[1].body,
    "The deepest fall between two months was 50%, from Jun 2023 to Jul 2023.",
  );
});

Deno.test("share price: a young company has no five years", () => {
  assertEquals(chapter(13, () => 50).verdict.lead, "Apple's share price barely moved in one year.");
  assertEquals(chapter(12, () => 50).verdict.lead, "Apple's last price here is $50.00.");
});

Deno.test("share price: the table takes the last price of each year", () => {
  assertEquals(
    yearEnds([{ on: "2025-11-28", price: 1 }, { on: "2025-12-31", price: 2 }, {
      on: "2026-01-30",
      price: 3,
    }]),
    [{ on: "2025-12-31", price: 2 }, { on: "2026-01-30", price: 3 }],
  );
});

Deno.test("share price: without prices, or with broken ones, the chapter says that they are not here", () => {
  const action = (r: unknown) => buildChapters(buildContext(r)).find((ch) => ch.id === "action")!;
  assertEquals(action(report(24, () => 9)).chip, "Share price");
  for (const broken of [undefined, 5, { points: [["x", 1]] }, { points: "x" }]) {
    assertStringIncludes(
      action(sampleReport(sampleApplePack(), { month_prices: broken })).verdict.lead,
      "Not seen yet",
    );
  }
  assertStringIncludes(action(report(11, () => 9)).verdict.lead, "Not seen yet");
});

Deno.test("share price: in dollars, also when the company reports in euros", () => {
  const euros = { ...report(24, () => 9), fact_pack: { ...sampleApplePack(), currency: "EUR" } };
  const html = buildDeepDiveV2Html(euros as never, { downloadUrl: "https://example.com/" });
  const from = html.indexOf('id="action"');
  const part = html.slice(from, html.indexOf('id="forecasts"', from));
  assertStringIncludes(part, "$9.00");
  assertEquals(part.includes("€"), false);
});

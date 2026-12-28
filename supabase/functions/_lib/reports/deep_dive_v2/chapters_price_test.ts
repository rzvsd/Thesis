import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { sessionsTo } from "../../sec/price_month.ts";
import { priceAtReport } from "./adapter.ts";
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

Deno.test("share price: without prices, or with broken ones, there is no such chapter", () => {
  const action = (r: unknown) => buildChapters(buildContext(r)).find((ch) => ch.id === "action");
  assertEquals(action(report(24, () => 9))?.chip, "Share price");
  for (const broken of [undefined, 5, { points: [["x", 1]] }, { points: "x" }]) {
    assertEquals(action(sampleReport(sampleApplePack(), { month_prices: broken })), undefined);
  }
  assertEquals(action(report(11, () => 9)), undefined);
});

Deno.test("share price: in dollars, also when the company reports in euros", () => {
  const euros = { ...report(24, () => 9), fact_pack: { ...sampleApplePack(), currency: "EUR" } };
  const html = buildDeepDiveV2Html(euros as never, { downloadUrl: "https://example.com/" });
  const from = html.indexOf('id="action"');
  const part = html.slice(from, html.indexOf('id="forecasts"', from));
  assertStringIncludes(part, "$9.00");
  assertEquals(part.includes("€"), false);
});

const REPORTS = [
  { filed: "2025-10-31", on: "2025-10-30", price: 271.4 },
  { filed: "2025-08-01", on: "2025-08-01", price: 200 },
];
const withReports = (days: unknown, more: object = {}, pack: object = {}) =>
  sampleReport({ ...sampleApplePack(), ...pack } as never, {
    month_prices: (report(24, () => 9) as unknown as { month_prices: unknown }).month_prices,
    report_prices: { source: "SEC", days, ...more },
  });

Deno.test("share price: the price at the report leads, with its own day, and the reports before it", () => {
  const c = buildContext(withReports(REPORTS));
  const ch = sharePrice(c, c.f.monthPrices);
  assertEquals(localRefProblems(ch), []);
  assertEquals(
    ch.verdict.lead,
    "Apple's share price was $271.40 on 30 Oct 2025; the report came out on 31 Oct 2025.",
  );
  const card = ch.cards.find((x) => x.id === "pa-reports")!;
  assertEquals(card.title, "The price rose 36% from the report of 1 Aug 2025 to the one of 31 Oct 2025");
  assertStringIncludes(card.html, "1 Aug 2025, the same day");
  assertStringIncludes(card.html, "31 Oct 2025, price of 30 Oct 2025");
});

Deno.test("share price: price against profit only when both belong to the same share", () => {
  const paid = (r: ReturnType<typeof withReports>) => {
    const c = buildContext(r);
    return sharePrice(c, c.f.monthPrices).story.some((x) => x.lead.startsWith("People paid"));
  };
  assertEquals(paid(withReports(REPORTS)), true);
  assertEquals(paid(withReports(REPORTS, { split_since_year: true })), false);
  assertEquals(paid(withReports([{ ...REPORTS[0], price: 5 }])), false);
  assertEquals(paid(withReports(REPORTS.slice(1))), false);
  const foreign = sampleApplePack().filings.map((x) => ({ ...x, form: "20-F" }));
  assertEquals(paid(withReports(REPORTS, {}, { filings: foreign })), false);
});

Deno.test("share price: the box at the top names the price of the report and never compares it by itself", () => {
  const r = withReports(REPORTS);
  const html = buildDeepDiveV2Html(r, { downloadUrl: "https://example.com/" });
  assertStringIncludes(
    html,
    "The share cost $271.40 on 30 Oct 2025, one trading day from this report (31 Oct 2025). Type that price",
  );
  assertStringIncludes(html, 'placeholder="Price" value=""');
  assertEquals(buildContext(r).price, null);
  for (const broken of [undefined, 5, "x", [{ filed: "x" }], [{ ...REPORTS[0], price: -1 }]]) {
    assertEquals(priceAtReport(buildContext(withReports(broken)).f), undefined);
  }
});

Deno.test("share price: price action leads the charts; without its prices the card is left out", () => {
  const cards = (action_prices: unknown) => {
    const base = report(24, (i) => 100 + i) as unknown as { month_prices: unknown };
    const c = buildContext(
      sampleReport(sampleApplePack(), { month_prices: base.month_prices, action_prices }),
    );
    return sharePrice(c, c.f.monthPrices).cards;
  };
  const year = Array.from(
    { length: 13 },
    (_, i) => [`${2025 + Math.floor((9 + i) / 12)}-${String((9 + i) % 12 + 1).padStart(2, "0")}-26`, 100 + i],
  );
  const [first] = cards({ end: "2026-10-28", days: year });
  assertEquals([first.id, first.title], ["pa-action", "It rose 12.0% in a year"]);
  // Nothing from the report's own day or later.
  assertEquals(cards({ end: "2026-10-28", days: [...year, ["2026-10-29", 900]] })[0].html, first.html);
  for (const broken of [undefined, 5, { days: year }, { end: "2026-10-28", days: "x" }]) {
    assertEquals(cards(broken).some((one) => one.id === "pa-action"), false);
  }
});

Deno.test("share price: a company listed for less than a year still gets its price action, never an empty chapter", () => {
  const action = (days: unknown[]) =>
    buildChapters(buildContext(
      sampleReport(sampleApplePack(), { action_prices: { end: "2026-10-28", days, waiting: true } }),
    )).find((ch) => ch.id === "action");
  const month = sessionsTo("2026-10-28").map((on, i) => [on, 100 + i]);
  assertEquals(action(month)?.cards.map((one) => one.id), ["pa-action"]);
  assertEquals(action(month.slice(0, 3)), undefined);
});

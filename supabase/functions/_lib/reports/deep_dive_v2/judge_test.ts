// What a judgement rests on (DECISIONS D40): a usual year, one-time events the reports name, and companies that always build.
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import type { OneTime } from "../../reading/events.ts";
import type { AnnualFacts, FactPack } from "./fact_pack.ts";
import {
  behind,
  builderKind,
  cashEvents,
  marginEvents,
  rareLoss,
  sharesCompareFrom,
  swings,
  usualGrowth,
  withoutEvents,
} from "./judge.ts";
import { eventsCard } from "./one_time.ts";
import { buildContext, renderDeepDiveV2 } from "./render.ts";
import { points } from "./short.ts";
import { bigQuestionInfo, shortName } from "./story.ts";
import { sampleApplePack, sampleReport } from "./testdata_pack.ts";

const OPTS = { deepDiveId: "dd_test", builtAt: "2026-01-02T00:00:00Z" } as never;
const textOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const contextOf = (pack: FactPack) => buildContext(sampleReport(pack));

const event = (change: Partial<OneTime> = {}): OneTime => ({
  kind: "tax",
  comes_back: false,
  year_end: "2024-12-31",
  amount: 30,
  shows: "cash",
  effect: "-",
  what: "tax deposit",
  quote: "We paid a tax deposit of $30.",
  ...change,
});
const row = (fiscal_year: number, change: Partial<AnnualFacts> = {}): AnnualFacts => ({
  fiscal_year,
  period_end: `${fiscal_year}-12-31`,
  revenue: 1000,
  operating_cash_flow: 100,
  ...change,
});

Deno.test("a usual year is the middle one: one strong year or a gap does not move it", () => {
  const years = [2020, 2021, 2022, 2023, 2024];
  const usual = usualGrowth(years, [100, 105, 210, 220.5, 231.525], 5);
  assertEquals([Math.round(usual!.value), usual!.years], [5, 4]);
  assertEquals(usualGrowth(years, [100, 105, 110, null, 120], 5), null);
  assertEquals(usualGrowth([2015, 2018, 2021], [1, 2, 3], 9), null);
  assertEquals(usualGrowth([], [], 9), null);
});

Deno.test("sales that go up and down: two falls over 10% before the judged year", () => {
  const years = [2020, 2021, 2022, 2023, 2024];
  assertEquals(swings(years, [100, 80, 120, 90, 60]), { falls: 2, of: 3 });
  // The judged year itself does not make it such a company.
  assertEquals(swings(years, [100, 80, 120, 125, 60]), null);
});

Deno.test("the kinds of company that always build", () => {
  assertEquals(
    ["4911", 4931, "6798", "6512", "4953", "2080", null, ""].map(builderKind),
    ["utility", "utility", "property", "property", null, null, null, null],
  );
});

Deno.test("which one-time events count: large, not every year, and the largest of its kind only", () => {
  const rows = [row(2023), row(2024)];
  const amounts = (events: OneTime[]) => cashEvents(rows, events).map((one) => one.amount);
  assertEquals(amounts([event(), event({ amount: 12 })]), [-30]);
  assertEquals(amounts([event(), event({ amount: 12, kind: "court" })]), [-30, -12]);
  assertEquals(amounts([event({ effect: "+" })]), [30]);
  for (
    const small of [
      { amount: 9 },
      { comes_back: true },
      { kind: "ahead" as const },
      { shows: "profit" as const },
      { year_end: "2019-12-31" },
    ]
  ) assertEquals(amounts([event(small)]), [], JSON.stringify(small));
  const charge = event({ shows: "profit", kind: "written_down" });
  assertEquals(marginEvents(rows, [charge]).map((one) => one.amount), [-30]);
  // Nor does one that the report itself puts outside it.
  assertEquals(marginEvents(rows, [{ ...charge, place: "outside" }]), []);
  // A tax charge does not stand in the operating income.
  assertEquals(marginEvents(rows, [{ ...charge, kind: "tax" }]), []);
  assertEquals(withoutEvents([2023, 2024], [50, null], cashEvents(rows, [event()])), [50, null]);
  assertEquals(withoutEvents([2023, 2024], [50, 20], cashEvents(rows, [event()])), [50, 50]);
});

// Three years in which one payment took much of the cash, as at Coca-Cola.
const withPayment = (events: unknown): FactPack => {
  const pack = sampleApplePack();
  const now = pack.annual.at(-1)!;
  now.operating_cash_flow! -= 70e9;
  now.free_cash_flow! -= 70e9;
  return { ...pack, reading: { reports: [], years: [], events, business: null } as never };
};
const paid = () =>
  event({
    year_end: sampleApplePack().annual.at(-1)!.period_end,
    amount: 70e9,
    quote: "We paid $70 billion <b>.",
  });

Deno.test("the cash test is judged without a payment that the reports name, and shows both figures", () => {
  const before = contextOf(withPayment([])).d.checks[2], c = contextOf(withPayment([paid()]));
  assertEquals(before.passes, false);
  const check = c.d.checks[2];
  assertEquals([check.passes, check.current], [true, before.current]);
  assertStringIncludes(check.why, "tax deposit (−$70.0B in FY2025)");
  const card = eventsCard(c)!;
  assertStringIncludes(card.html, "We paid $70 billion &lt;b&gt;.");
  assertEquals(eventsCard(contextOf(withPayment([]))), null);
  assertEquals(points(c).worry.some((one) => one.startsWith("Over three years")), false);
  const { html } = renderDeepDiveV2(sampleReport(withPayment([paid()])) as never, OPTS);
  assertStringIncludes(html, "One-time amounts the reports name");
  assertEquals(html.includes("$70 billion <b>"), false);
});

Deno.test("events that cannot be right are left out, never a broken page", () => {
  const bad = [null, 7, {}, { ...paid(), amount: -1 }, { ...paid(), kind: "toString" }, {
    ...paid(),
    quote: "",
  }, {
    ...paid(),
    shows: "both",
  }];
  for (const events of [bad, "x", undefined]) assertEquals(eventsCard(contextOf(withPayment(events))), null);
});

Deno.test("a power company and a landlord: no debt score, no cash test, and the page says why", () => {
  for (
    const [sic, named, open] of [["4911", "a power, gas or water company", 1], [
      "6798",
      "a property company",
      2,
    ]] as const
  ) {
    const pack = { ...sampleApplePack(), sic };
    pack.annual.at(-1)!.free_cash_flow = -20e9;
    const c = contextOf(pack);
    assertEquals(c.d.checks.filter((check) => check.passes === null).length, open);
    assertEquals(c.d.scorecard.some((score) => score.key === "health"), false);
    assertEquals(points(c).worry.some((one) => /cash|owes/.test(one)), false);
    const text = textOf(renderDeepDiveV2(sampleReport(pack) as never, OPTS).html);
    assertStringIncludes(text, `not used for ${named}`);
    assertEquals(/used for [a-z, ]+ from these filings/.test(text), false);
  }
});

Deno.test("the big question follows the pace: kept, slower or faster than a usual year", () => {
  const ask = (last: number) => {
    const pack = sampleApplePack();
    delete pack.splits;
    pack.annual = pack.annual.map((one, i, all) => ({
      ...one,
      shares_outstanding: 1e9,
      shares_diluted: 1e9,
      revenue: 100e9 * 1.05 ** Math.min(i, all.length - 2) * (i === all.length - 1 ? last : 1),
    }));
    return bigQuestionInfo(contextOf(pack)).text;
  };
  assertStringIncludes(ask(1.06), "keep sales growing about 5% a year");
  assertStringIncludes(ask(1.01), "Is slower growth the new normal");
  assertStringIncludes(ask(1.2), "hold on to its faster growth: 20.0%");
});

Deno.test("one bad year is told as one: not a loss-making business (Kraft Heinz)", () => {
  const pack = sampleApplePack(), now = pack.annual.at(-1)!;
  Object.assign(now, { net_income: -5.8e9, operating_income: -4.7e9, eps_diluted: -0.4 });
  const charge = event({
    kind: "written_down",
    year_end: now.period_end,
    amount: 60e9,
    shows: "profit",
    what: "brands written down",
    quote: "We wrote down brands of $60 billion.",
  });
  const report = sampleReport(
    { ...pack, reading: { reports: [], years: [], events: [charge], business: null } } as never,
  );
  const text = textOf(renderDeepDiveV2(report as never, OPTS).html);
  assertStringIncludes(
    text,
    "Can Apple make a profit again after it lost $5.8B in fiscal 2025, with a one-time charge in it: brands written down (−$60.0B in FY2025)?",
  );
  assertStringIncludes(text, "a usually profitable business");
  assertStringIncludes(text, "after a profit in each of the five years before");
  assertStringIncludes(
    text,
    "The result of fiscal 2025 holds large one-time amounts, such as brands written down (−$60.0B in FY2025).",
  );
  assertEquals(/loss-making|not yet profitable/.test(text), false);
  // Intel, 2025: a gain larger than the charges. The charges are then not why it lost money.
  const gain = {
    ...charge,
    kind: "sale" as const,
    amount: 70e9,
    effect: "+" as const,
    what: "gain on a stake",
  };
  const both = { reports: [], years: [], events: [charge, gain], business: null };
  const mixed = textOf(
    renderDeepDiveV2(sampleReport({ ...pack, reading: both } as never) as never, OPTS).html,
  );
  assertStringIncludes(mixed, "such as gain on a stake ($70.0B in FY2025) and brands written down (−$60.0B");
  assertStringIncludes(mixed, "Can Apple make a profit again after it lost $5.8B in fiscal 2025?");
  // A company that never earned anything is still called what it is.
  assertEquals(rareLoss([2022, 2023, 2024, 2025], [-1, -1, 1, -1]), null);
  assertEquals(rareLoss([2024, 2025], [1, -1]), null);
});

Deno.test("what stands behind a change: only what pushed the same way, in one of the two years", () => {
  const one = (fiscal_year: number, amount: number) => ({
    fiscal_year,
    amount,
    what: String(amount),
    quote: "",
  });
  const years = { now: 2025, before: 2024 };
  const all = [one(2025, -50), one(2025, 30), one(2024, 40), one(2024, -60), one(2023, 90), one(2025, -5)];
  assertEquals(behind(all, years, -100).map((x) => x.amount), [-50, 40]);
  assertEquals(behind(all, years, 100).map((x) => x.amount), [-60, 30]);
  assertEquals(behind(all, years, null), []);
});

Deno.test("a profit that comes from one sale is no yes, and no passed margin test (Boeing, 2025)", () => {
  const pack = sampleApplePack(), [before, now] = pack.annual.slice(-2);
  Object.assign(before, { net_income: -11.8e9, operating_income: -10e9, eps_diluted: -0.8 });
  Object.assign(now, { net_income: 20e9, operating_income: 140e9, eps_diluted: 1.3 });
  const sale = event({
    kind: "sale",
    year_end: now.period_end,
    amount: 120e9,
    shows: "profit",
    effect: "+",
    place: "operating",
    what: "gain on the sale of a division",
    quote: "We gained $120 billion.",
  });
  const page = (events: OneTime[]) => {
    const reading = { reports: [], years: [], events, business: null };
    const c = contextOf({ ...pack, reading } as never);
    return {
      c,
      text: textOf(renderDeepDiveV2(sampleReport({ ...pack, reading } as never) as never, OPTS).html),
    };
  };
  const { c, text } = page([sale]);
  assertEquals(c.d.checks[1].passes, false);
  assertStringIncludes(c.d.checks[1].why, "judged on that");
  assertStringIncludes(text, "One year does not tell: ");
  assertStringIncludes(text, "gain on the sale of a division (+$120.0B in FY2025)".replace("+", ""));
  assertEquals(/The first answer is yes|highly profitable/.test(text), false);
  assertStringIncludes(page([]).text, "The first answer is yes");
});

Deno.test("a name that ends in 's gets no second one", () => {
  // The SEC adds the state of the company.
  assertEquals(["Rivian Automotive, Inc. / DE", "PROGRESSIVE CORP/OH/"].map((one) => shortName(one)), [
    "Rivian Automotive",
    "Progressive",
  ]);
  const report = sampleReport({ ...sampleApplePack(), company_name: "MCDONALD'S CORP" } as never, {
    company_name: "MCDONALD'S CORP",
  });
  const text = textOf(renderDeepDiveV2(report as never, OPTS).html);
  assert(!/'s's|&#39;s&#39;s/.test(text));
});

Deno.test("growth that came with a bought business is named, and is no yes (Home Depot, 2025)", () => {
  const pack = sampleApplePack(), [before, now] = pack.annual.slice(-2);
  const grown = now.revenue! - before.revenue!;
  assert(grown > 0);
  const page = (amount: number) => {
    const bought = event({
      kind: "added",
      year_end: now.period_end,
      amount,
      shows: "sales",
      effect: "+",
      what: "sales of a bought shop chain",
      quote: "The shops we bought added sales.",
    });
    const reading = { reports: [], years: [], events: [bought], business: null };
    return textOf(renderDeepDiveV2(sampleReport({ ...pack, reading } as never) as never, OPTS).html);
  };
  const text = page(grown * 1.2);
  assertStringIncludes(text, "did not come from the business as it was: sales of a bought shop chain");
  assertStringIncludes(text, "One year does not tell: ");
  assertEquals(text.includes("The first answer is yes"), false);
  // Too small to say anything about the growth.
  assertEquals(page(grown * 0.1).includes("did not come from the business"), false);
});

Deno.test("the shares of the years before a company went public are not compared (Snowflake)", () => {
  const rows = [row(2019), row(2020), row(2021), row(2022), row(2023)].map((one, i) => ({
    ...one,
    accession: ["a", "a", "a", "b", "c"][i],
  }));
  assertEquals(sharesCompareFrom(rows, [null, 45, 142, 300, 319]), 3);
  // A company that is old, or whose count hardly moved, is compared as before.
  assertEquals(sharesCompareFrom(rows, [290, 295, 298, 300, 319]), 0);
  assertEquals(
    sharesCompareFrom(rows.map((one, i) => ({ ...one, accession: `${i}` })), [45, 45, 142, 300, 319]),
    0,
  );
  assertEquals(sharesCompareFrom([], []), 0);

  const pack = sampleApplePack();
  pack.annual = pack.annual.slice(-3).map((one, i) => ({
    ...one,
    accession: i < 2 ? "a" : "b",
    shares_outstanding: [40e6, 45e6, 300e6][i],
    shares_diluted: [40e6, 45e6, 300e6][i],
  }));
  delete pack.splits;
  const text = textOf(renderDeepDiveV2(sampleReport(pack) as never, OPTS).html);
  assertStringIncludes(text, "Not used for a company that went public only the year before");
  assertEquals(/smaller slice/.test(text), false);
});

Deno.test("a company that lends to its customers: its debt is not set against its free cash flow, and the page says why", () => {
  const page = (lends?: unknown) => {
    const pack = sampleApplePack();
    pack.annual.at(-1)!.debt_total = 600e9;
    const business = { sells: [], customers: [], hangs_on: [], ...(lends ? { lends } : {}) };
    return renderDeepDiveV2(
      sampleReport({ ...pack, reading: { reports: [], years: [], events: [], business } } as never) as never,
      OPTS,
    ).html;
  };
  const words = /years of free cash flow|would cover \d+% of the debt/;
  assertEquals(words.test(page()), true);
  const lent = page({ words: "It lends to buyers.", quote: "Our finance company lends to buyers." });
  assertEquals(words.test(lent.replace(/<script[\s\S]*?<\/script>/g, "")), false);
  assertStringIncludes(lent, "much of this debt pays for those loans");
});

Deno.test("what the report adds stands on both versions of the page, in its own words", () => {
  const page = (review: unknown) =>
    renderDeepDiveV2(
      sampleReport(
        {
          ...sampleApplePack(),
          reading: { reports: [], years: [], events: [], business: null, review },
        } as never,
      ) as never,
      OPTS,
    ).html;
  const quote = "The company recorded a reduction in revenue of $900 million <related> to this matter.";
  const one = { conclusion: "Sales fell.", quote, why: "secret words", from: "year" };
  const html = page({ objections: [], beside: [one, one], dropped: [] });
  assertEquals(textOf(html).split("What the report says about this").length - 1, 2);
  assertStringIncludes(html, "&lt;related&gt;");
  assertEquals(html.includes("secret words"), false);
  for (const none of [undefined, null, {}, { beside: "x" }, { beside: [null, { quote: 3 }] }]) {
    assertEquals(page(none).includes("What the report says about this"), false);
  }
});

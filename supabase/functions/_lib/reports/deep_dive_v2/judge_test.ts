// What a judgement rests on (DECISIONS D40): a usual year, one-time events the reports name, and companies that always build.
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import type { OneTime } from "../../reading/events.ts";
import type { AnnualFacts, FactPack } from "./fact_pack.ts";
import {
  behindChange,
  behindLoss,
  behindQuarter,
  builderKind,
  cashEvents,
  deciding,
  eventQuote,
  marginEvents,
  rareLoss,
  sharesCompareFrom,
  swings,
  tellsAmount,
  usualGrowth,
} from "./judge.ts";
import { eventsCard } from "./one_time.ts";
import { buildContext, renderDeepDiveV2 } from "./render.ts";
import { points } from "./short.ts";
import { bigQuestionInfo, shortName } from "./story.ts";
import { conclusionsOf } from "./conclusions.ts";
import { sampleApplePack, sampleBankPack, sampleLossmakerPack, sampleReport } from "./testdata_pack.ts";

const OPTS = {
  deepDiveId: "dd_test",
  builtAt: "2026-01-02T00:00:00Z",
} as never;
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
const row = (
  fiscal_year: number,
  change: Partial<AnnualFacts> = {},
): AnnualFacts => ({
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
  assertEquals(amounts([event(), event({ amount: 12, kind: "court" })]), [
    -30,
    -12,
  ]);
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
});

// Three years in which one payment took much of the cash, as at Coca-Cola.
const withPayment = (events: unknown): FactPack => {
  const pack = sampleApplePack();
  const now = pack.annual.at(-1)!;
  now.operating_cash_flow! -= 70e9;
  now.free_cash_flow! -= 70e9;
  return {
    ...pack,
    reading: { reports: [], years: [], events, business: null } as never,
  };
};
const paid = () =>
  event({
    year_end: sampleApplePack().annual.at(-1)!.period_end,
    amount: 70e9,
    quote: "We paid $70 billion <b>.",
  });

Deno.test("the cash test gives no judgement where a payment that the reports name could have decided it", () => {
  const before = contextOf(withPayment([])).d.checks[2],
    c = contextOf(withPayment([paid()]));
  assertEquals(before.passes, false);
  const check = c.d.checks[2];
  assertEquals([check.passes, check.current, check.held?.length], [
    null,
    before.current,
    1,
  ]);
  assertStringIncludes(
    check.why,
    "tax deposit (−$70.0B in FY2025). So we give no judgement here.",
  );
  assertStringIncludes(eventsCard(c)!.html, "We paid $70 billion &lt;b&gt;.");
  assertEquals(eventsCard(contextOf(withPayment([]))), null);
  const { html } = renderDeepDiveV2(
      sampleReport(withPayment([paid()])) as never,
      OPTS,
    ),
    text = textOf(html);
  assertStringIncludes(html, "One-time amounts the reports name");
  assertStringIncludes(text, "○ No judgement");
  assertStringIncludes(
    text,
    "one gets no judgement because of one-time events that the reports name.",
  );
  // Nothing is worked out without the payment.
  assertEquals(/without (it|them|one-time)/i.test(text), false);
  assertEquals(html.includes("$70 billion <b>"), false);
});

Deno.test("events that cannot be right are left out, never a broken page", () => {
  const bad = [null, 7, {}, { ...paid(), amount: -1 }, {
    ...paid(),
    kind: "toString",
  }, {
    ...paid(),
    quote: "",
  }, {
    ...paid(),
    shows: "both",
  }];
  for (const events of [bad, "x", undefined]) {
    assertEquals(eventsCard(contextOf(withPayment(events))), null);
  }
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
    assertEquals(
      c.d.checks.filter((check) => check.passes === null).length,
      open,
    );
    assertEquals(c.d.scorecard.some((score) => score.key === "health"), false);
    assertEquals(points(c).some((one) => /last about|owes/.test(one)), false);
    const text = textOf(
      renderDeepDiveV2(sampleReport(pack) as never, OPTS).html,
    );
    assertStringIncludes(text, `not used for ${named}`);
    assertEquals(/used for [a-z, ]+ from these filings/.test(text), false);
  }
});

Deno.test("the big question names what stands out, and never says why", () => {
  const ask = (last: number, change: Partial<AnnualFacts> = {}) => {
    const pack = sampleApplePack();
    delete pack.splits;
    pack.annual = pack.annual.map((one, i, all) => ({
      ...one,
      shares_outstanding: 15e9,
      shares_diluted: 15e9,
      revenue: 100e9 * 1.05 ** Math.min(i, all.length - 2) *
        (i === all.length - 1 ? last : 1),
      operating_income: 20e9 * 1.05 ** i,
      ...(i === all.length - 1 ? change : {}),
    }));
    const { text, of } = bigQuestionInfo(contextOf(pack));
    return `${of}: ${text}`;
  };
  const usual = "in fiscal 2025, against 5.0% in a usual year of the last five. What is behind it?";
  assertEquals(ask(1.06), `sales: Sales of Apple grew 6.0% ${usual}`);
  assertEquals(ask(1.2), `sales: Sales of Apple grew 20.0% ${usual}`);
  assertEquals(ask(0.9), `sales: Sales of Apple fell 10.0% ${usual}`);
  assertStringIncludes(
    ask(1.05, { operating_income: 10e9 }),
    "margin: The operating margin of Apple was ",
  );
  assertStringIncludes(
    ask(1.05, { shares_diluted: 16.5e9 }),
    "shares: The number of shares of Apple rose 10.0% in fiscal 2025.",
  );
  assertStringIncludes(
    ask(1.05, { net_income: -5e9 }),
    "profit: Apple lost $5.0B in fiscal 2025, after a profit",
  );
});

Deno.test("one bad year is told as one, and a margin under its line with a charge in it is not judged (Kraft Heinz)", () => {
  const pack = sampleApplePack(), now = pack.annual.at(-1)!;
  Object.assign(now, {
    net_income: -5.8e9,
    operating_income: -4.7e9,
    eps_diluted: -0.4,
  });
  const charge = event({
    kind: "written_down",
    year_end: now.period_end,
    amount: 60e9,
    shows: "profit",
    what: "brands written down",
    quote: "We wrote down brands of $60 billion.",
  });
  const report = sampleReport(
    {
      ...pack,
      reading: { reports: [], years: [], events: [charge], business: null },
    } as never,
  );
  const text = textOf(renderDeepDiveV2(report as never, OPTS).html);
  assertStringIncludes(
    text,
    "Apple lost $5.8B in fiscal 2025, after a profit in each of the five years before.",
  );
  assertStringIncludes(
    text,
    "a one-time event that could have decided this test: brands written down (−$60.0B in FY2025)",
  );
  assertEquals(buildContext(report as never).d.checks[1].passes, null);
  assertEquals(
    /loss-making|not yet profitable|profitable business/.test(text),
    false,
  );
  assertEquals(rareLoss([2022, 2023, 2024, 2025], [-1, -1, 1, -1]), null);
  assertEquals(rareLoss([2024, 2025], [1, -1]), null);
});

Deno.test("which events could have decided a test: only what pushed that way, and only when large enough", () => {
  const one = (amount: number) => ({
    one: { fiscal_year: 2025, amount, what: String(amount), quote: "" },
    push: amount,
  });
  const amounts = (way: number, ...all: number[]) => deciding(all.map(one), way).map((x) => x.amount);
  assertEquals(amounts(-100, -40, -20, 90), [-40, -20]);
  assertEquals(amounts(-100, -49, 200), []);
  assertEquals(amounts(100, 50, -200), [50]);
  assertEquals(amounts(100, -200), []);
  assertEquals(amounts(100), []);
});

Deno.test("a margin that one sale lifted over its line is no passed test (Boeing, 2025)", () => {
  const pack = sampleApplePack(), [before, now] = pack.annual.slice(-2);
  Object.assign(before, {
    net_income: -11.8e9,
    operating_income: -10e9,
    eps_diluted: -0.8,
  });
  Object.assign(now, {
    net_income: 20e9,
    operating_income: 140e9,
    eps_diluted: 1.3,
  });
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
  const check = (events: OneTime[]) =>
    contextOf(
      {
        ...pack,
        reading: { reports: [], years: [], events, business: null },
      } as never,
    ).d.checks[1];
  assertEquals([check([sale]).passes, check([]).passes], [null, true]);
  assertStringIncludes(
    check([sale]).why,
    "gain on the sale of a division ($120.0B in FY2025)",
  );
  // A charge does not lift it: then it passes for sure.
  assertEquals(check([{ ...sale, effect: "-" }]).passes, true);
});

Deno.test("a name that ends in 's gets no second one", () => {
  // The SEC adds the state of the company.
  assertEquals(
    ["Rivian Automotive, Inc. / DE", "PROGRESSIVE CORP/OH/"].map((one) => shortName(one)),
    [
      "Rivian Automotive",
      "Progressive",
    ],
  );
  const report = sampleReport(
    { ...sampleApplePack(), company_name: "MCDONALD'S CORP" } as never,
    {
      company_name: "MCDONALD'S CORP",
    },
  );
  const text = textOf(renderDeepDiveV2(report as never, OPTS).html);
  assert(!/'s's|&#39;s&#39;s/.test(text));
});

Deno.test("growth that came with a bought business is no passed test (Home Depot, 2025)", () => {
  const pack = sampleApplePack(), [before, now] = pack.annual.slice(-2);
  const grown = now.revenue! - before.revenue!;
  assert(grown > 0);
  const passes = (amount: number, effect: "+" | "-" = "+") => {
    const bought = event({
      kind: "added",
      year_end: now.period_end,
      amount,
      shows: "sales",
      effect,
      what: "sales of a bought shop chain",
      quote: "The shops we bought added sales.",
    });
    const reading = {
      reports: [],
      years: [],
      events: [bought],
      business: null,
    };
    return contextOf({ ...pack, reading } as never).d.checks[0].passes;
  };
  assertEquals([passes(grown), passes(grown * 0.1), passes(grown, "-")], [
    null,
    true,
    true,
  ]);
});

Deno.test("the shares of the years before a company went public are not compared (Snowflake)", () => {
  const rows = [row(2019), row(2020), row(2021), row(2022), row(2023)].map((
    one,
    i,
  ) => ({
    ...one,
    accession: ["a", "a", "a", "b", "c"][i],
  }));
  assertEquals(sharesCompareFrom(rows, [null, 45, 142, 300, 319]), 3);
  // A company that is old, or whose count hardly moved, is compared as before.
  assertEquals(sharesCompareFrom(rows, [290, 295, 298, 300, 319]), 0);
  assertEquals(
    sharesCompareFrom(rows.map((one, i) => ({ ...one, accession: `${i}` })), [
      45,
      45,
      142,
      300,
      319,
    ]),
    0,
  );
  assertEquals(sharesCompareFrom([], []), 0);
  // SailPoint: three years, all from its first report. And Pinterest: the average of the year of its listing.
  const same = rows.slice(0, 3).map((one) => ({ ...one, accession: "a" }));
  assertEquals(sharesCompareFrom(same, [80.7, 83.7, 563.8]), 2);
  assertEquals(sharesCompareFrom(same, [80.7, 83.7, 90]), 0);
  assertEquals(sharesCompareFrom(rows, [null, null, 420, 596, 691], true), 3);

  const pack = sampleApplePack();
  pack.annual = pack.annual.slice(-3).map((one, i) => ({
    ...one,
    accession: i < 2 ? "a" : "b",
    shares_outstanding: [40e6, 45e6, 300e6][i],
    shares_diluted: [40e6, 45e6, 300e6][i],
  }));
  delete pack.splits;
  const text = textOf(renderDeepDiveV2(sampleReport(pack) as never, OPTS).html);
  assertStringIncludes(
    text,
    "Not used for a company that went public only the year before",
  );
  assertEquals(/smaller slice/.test(text), false);
});

Deno.test("a company that lends to its customers: its debt is not set against its free cash flow, and the page says why", () => {
  const page = (lends?: unknown) => {
    const pack = sampleApplePack();
    pack.annual.at(-1)!.debt_total = 600e9;
    const business = {
      sells: [],
      customers: [],
      hangs_on: [],
      ...(lends ? { lends } : {}),
    };
    return renderDeepDiveV2(
      sampleReport(
        {
          ...pack,
          reading: { reports: [], years: [], events: [], business },
        } as never,
      ) as never,
      OPTS,
    ).html;
  };
  const words = /years of free cash flow|would cover \d+% of the debt/;
  assertEquals(words.test(page()), true);
  const lent = page({
    words: "It lends to buyers.",
    quote: "Our finance company lends to buyers.",
  });
  assertEquals(
    words.test(lent.replace(/<script[\s\S]*?<\/script>/g, "")),
    false,
  );
  assertStringIncludes(lent, "such loans are often paid for with debt");
});

Deno.test("why a figure moved stands in the company's own words, once in each part, and only below its own figure", () => {
  const render = (reasons: unknown) =>
    renderDeepDiveV2(
      sampleReport(
        {
          ...sampleApplePack(),
          reading: {
            reports: [],
            years: [],
            events: [],
            business: null,
            reasons,
          },
        } as never,
      ) as never,
      OPTS,
    ).html;
  const quote = "Net sales increased primarily due to higher sales of iPhone <all models>.";
  const sales = { of: "sales", span: "year", quote };
  const html = render([sales, { ...sales, of: "profit" }]), text = textOf(html);
  const short = textOf(
    /<section id="short">[\s\S]*?<\/section>/.exec(html)![0],
  );
  assertStringIncludes(
    short,
    `Sales grew 6.4% to $416.2B. The company says: &quot;Net sales increased`,
  );
  // Set apart from our own words.
  assertStringIncludes(
    html,
    `$416.2B.<span class="say">The company says: &quot;Net sales`,
  );
  // The answer to the big question or the list: one sentence for sales and for profit stands there once.
  assertEquals(
    short.split("Net profit grew")[1].split("•")[0].includes(
      "The company says",
    ),
    false,
  );
  assertStringIncludes(html, "&lt;all models&gt;");
  assertEquals(html.includes("<all models>"), false);
  for (
    const none of [undefined, null, {}, "x", [null, 3, {
      ...sales,
      of: "toString",
    }, {
      ...sales,
      span: "month",
    }, {
      ...sales,
      quote: "",
    }]]
  ) {
    assertEquals(
      textOf(render(none)).includes("The company says:"),
      false,
      JSON.stringify(none),
    );
  }
  assertEquals(text.includes("undefined"), false);
});

Deno.test("without a sentence of the company the page says where to look, and guesses nothing", () => {
  const text = textOf(
    renderDeepDiveV2(sampleReport(sampleApplePack()) as never, OPTS).html,
  );
  assertStringIncludes(
    text,
    "The figures do not say why. The company explains its results in its yearly report",
  );
});

Deno.test("no word on the page takes a side: judging is left to the four tests (D41)", () => {
  const packs = [sampleApplePack(), sampleLossmakerPack(), sampleBankPack()];
  const falling = sampleApplePack();
  Object.assign(falling.annual.at(-1)!, {
    revenue: 300e9,
    operating_income: 20e9,
    net_income: 5e9,
    free_cash_flow: -9e9,
  });
  for (const pack of [...packs, falling]) {
    const text = [...conclusionsOf(contextOf(pack)).flat()].join(" ");
    const side =
      /\b(good|bad|worry|worrying|strong|weak(?:er)?|healthy|solid(?:ly)?|thinly|fast growth|slow growth|profitable business|real part|not where|breaks?|impressive|poor)\b/i
        .exec(text.replaceAll("a weak year cannot lower its own line", ""));
    assertEquals(
      side?.[0],
      undefined,
      text.slice(Math.max(0, (side?.index ?? 0) - 80), (side?.index ?? 0) + 80),
    );
  }
});

Deno.test("a change is explained by a gain of this year or a charge of last year that did not come again", () => {
  const named = (fiscal_year: number, amount: number) => ({ fiscal_year, amount, what: "x", quote: "X." });
  const events = [named(2024, -50), named(2025, 60), named(2025, -40), named(2025, 5), named(2023, 90)];
  assertEquals(behindChange(events, [10, 110], 2025).map((one) => one.amount), [60, -50]);
  assertEquals(behindChange(events, [110, 10], 2025).map((one) => one.amount), [-40]);
  assertEquals(behindChange(events, [null, 10], 2025), []);
  assertEquals(behindChange(events, [10, 10], 2025), []);
});

Deno.test("an amount is found in words in millions and in billions, and a footnote mark goes", () => {
  assertEquals(tellsAmount("a payment of $6.1 billion", -6_100_000_000), true);
  assertEquals(tellsAmount("a gain of $9,566 million", 9_566_000_000), true);
  assertEquals(tellsAmount("in 2025 a gain of $890 million", 9_566_000_000), false);
  const said = (quote: string) => eventQuote({ quote, fiscal_year: 2025 });
  assertEquals(
    said("(1)The fiscal year 2025 includes a reversal."),
    "The fiscal year 2025 includes a reversal.",
  );
  for (
    const alone of [
      "and a piece of a sentence of 2025",
      "In 2025 " + "a ".repeat(600),
      "We recorded a charge of $3 billion.",
      "These charges consisted of $3,109 million in 2025.",
      "Revenue rose in 2025 without the $1.9 billion associated with this event.",
    ]
  ) assertEquals(said(alone), "");
});

Deno.test("a large one-time event that the company's reasons pass over is told in the report's words", () => {
  const pack = sampleApplePack();
  const [before, now] = pack.annual.slice(-2);
  before.net_income = 50e9;
  now.net_income = 112e9;
  const gain = event({
    kind: "sale",
    year_end: now.period_end,
    amount: 40e9,
    shows: "profit",
    effect: "+",
    quote: `In ${now.fiscal_year} we recognized a gain of $40.0 billion on the sale of a business.`,
  });
  const said = (quote: string) =>
    points(contextOf(
      {
        ...pack,
        reading: {
          reports: [],
          years: [],
          events: [gain],
          business: null,
          reasons: [{ of: "profit", span: "year", quote }],
        },
      } as never,
    )).find((one) => one.startsWith("Net profit"))!;
  assertStringIncludes(said("Net income increased primarily due to higher sales."), gain.quote);
  const own = "Net income increased primarily due to a gain of $40.0 billion on the sale.";
  assertStringIncludes(said(own), own);
});

Deno.test("free cash flow and the cash from the business went apart: a sentence on the second explains nothing", () => {
  const said = (operating: [number, number], quote: string) => {
    const pack = sampleApplePack();
    pack.annual.slice(-2).forEach((row, i) => {
      row.operating_cash_flow = operating[i];
      row.free_cash_flow = [100e9, 90e9][i];
    });
    const reading = { reports: [], years: [], events: [], reasons: [{ of: "cash", span: "year", quote }] };
    return points(contextOf({ ...pack, reading } as never)).find((one) => one.startsWith("Free cash flow"))!
      .includes("The company says");
  };
  const cash = "Net cash provided by operating activities increased due to lower inventories.";
  assertEquals(said([110e9, 120e9], cash), false);
  assertEquals(said([120e9, 110e9], cash), true);
  assertEquals(said([110e9, 120e9], "Free cash flow decreased due to higher capital expenditures."), true);
});

Deno.test("a charge does not take away the warning of a business that is below its line every year", () => {
  // Glaukos, 2025: a margin of -39%, -32% the year before, and a write-down of 22% of the sales.
  const pack = sampleLossmakerPack(), now = pack.annual.at(-1)!;
  const charge = event({
    kind: "written_down",
    effect: "-",
    shows: "profit",
    place: "operating",
    year_end: now.period_end,
    amount: Math.abs(now.operating_income!) * 0.6,
    quote: `We wrote down our plant in ${now.fiscal_year}.`,
  });
  const read = { ...pack, reading: { reports: [], years: [], events: [charge], business: null } as never };
  const [before, after] = [pack, read].map((one) => contextOf(one).d.checks[1]);
  assertEquals([before.passes, after.passes, after.held?.length ?? 0], [false, false, 0]);
});

Deno.test("a debt of hundreds of years of free cash flow is not counted out to the decimal", () => {
  const page = (debt: number) => {
    const pack = sampleApplePack();
    pack.annual.at(-1)!.debt_total = debt;
    return textOf(renderDeepDiveV2(sampleReport(pack) as never, OPTS).html);
  };
  assert(/equals \d+\.\d usual years of free cash flow/.test(page(600e9)));
  const far = page(60000e9);
  assertStringIncludes(far, "equals more than 50 usual years of free cash flow");
  assertEquals(/equals \d+\.\d usual years/.test(far), false);
});

Deno.test("a quarter's margin event is measured on the margin, not on the operating income that grew with the sales", () => {
  const quarter = (fiscal_year: number, revenue: number, operating_income: number) => ({
    label: `${fiscal_year}-Q3`,
    fiscal_year,
    fiscal_quarter: 3 as const,
    period_start: `${fiscal_year}-07-01`,
    period_end: `${fiscal_year}-09-30`,
    filed: `${fiscal_year}-10-20`,
    revenue,
    operating_income,
    net_income: operating_income,
  });
  const event = (year: number, effect: "+" | "-", amount: number) => ({
    kind: "court" as const,
    comes_back: false,
    year_end: `${year}-09-30`,
    amount,
    shows: "profit" as const,
    effect,
    what: "a settlement",
    quote: `In the third quarter of ${year} we booked ${amount / 1e6} million on a settlement.`,
  });
  // Sales doubled, the operating income rose by half: the margin fell from 10.0% to 7.5%.
  const rows = { before: quarter(2025, 1e9, 100e6), now: quarter(2026, 2e9, 150e6) };
  const names = (events: ReturnType<typeof event>[]) =>
    behindQuarter(events, rows, "margin").map((one) => [one.fiscal_year, Math.round(one.amount / 1e6)]);
  // A gain of this quarter worked against the fall, so it is no cause of it. A charge of this quarter is.
  assertEquals(names([event(2026, "+", 40e6)]), []);
  assertEquals(names([event(2026, "-", 40e6)]), [[2026, -40]]);
  // A gain a year before lifted the margin it is compared with: at twice the sales it counts twice.
  assertEquals(names([event(2025, "+", 20e6)]), [[2025, 40]]);
  assertEquals(names([event(2025, "-", 20e6)]), []);
  // The profit itself rose: there a gain of this quarter is a cause.
  assertEquals(behindQuarter([event(2026, "+", 40e6)], rows, "profit").length, 1);
});

Deno.test("a year that ended with a loss: its own largest charge is named, whatever the year before lost (Avis, 2025)", () => {
  const named = (fiscal_year: number, amount: number) => ({ fiscal_year, amount, what: "x", quote: "X." });
  const events = [named(2024, -2300), named(2025, -518), named(2025, -390), named(2025, 70)];
  // The loss shrank, so the change alone names only the charge of the year before.
  assertEquals(behindChange(events, [-1821, -889], 2025).map((one) => one.amount), [-2300]);
  assertEquals(behindLoss(events, -889, 2025).map((one) => one.amount), [-518]);
  // A small charge, a profit and a missing figure name nothing.
  assertEquals(behindLoss(events, -8890, 2025), []);
  assertEquals(behindLoss(events, 889, 2025), []);
  assertEquals(behindLoss(events, null, 2025), []);
});

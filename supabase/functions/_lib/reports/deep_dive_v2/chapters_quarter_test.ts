import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import type { FactPack, QuarterFacts } from "./fact_pack.ts";
import { renderDeepDiveV2 } from "./render.ts";
import { sampleApplePack, sampleCheck, sampleReport } from "./testdata_pack.ts";

const OPTS = { downloadUrl: "https://example.com" };
const B = 1e9;

function q(year: number, n: 1 | 2 | 3 | 4, sales: number, profit: number): QuarterFacts {
  const month = n * 3;
  const two = (v: number) => String(v).padStart(2, "0");
  return {
    label: `${year}-Q${n}`,
    fiscal_year: year,
    fiscal_quarter: n,
    period_start: `${year}-${two(month - 2)}-01`,
    period_end: `${year}-${two(month)}-28`,
    filed: `${year}-${two(month)}-30`,
    revenue: sales * B,
    operating_income: sales * B * 0.3,
    net_income: profit * B,
  };
}

const QUARTERS = [
  q(2025, 2, 100, 20),
  q(2025, 3, 300, 60),
  q(2025, 4, 90, 10),
  q(2026, 1, 95, 12),
  q(2026, 2, 110, 25),
];

function pack(label: string, more: Partial<FactPack> = {}): FactPack {
  const base = sampleApplePack();
  return {
    ...base,
    latest_filing: { ...base.latest_filing!, period_label: label },
    quarters: QUARTERS,
    ...more,
  };
}
const text = (html: string) =>
  html.replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<[^>]+>/g, " ");

Deno.test("a quarter leads the page and is set against the same quarter a year before", () => {
  const r = renderDeepDiveV2(sampleReport(pack("2026-Q2")), OPTS);
  assertEquals(r.problems, []);
  assertEquals(r.chapters.slice(0, 2).map((ch) => [ch.id, ch.chip]), [["quarter", "The quarter"], [
    "summary",
    "Full years",
  ]]);
  assertEquals(r.chapters[0].verdict.lead, "Apple's sales were 10.0% higher than a year before.");
  assertStringIncludes(r.chapters[0].cards[0].html, "Profit up 25.0% to $25.0B");
  assertStringIncludes(text(r.html), "From here on: full years.");
});

Deno.test("a year, or a report without quarters, has no quarter chapter", () => {
  const year = renderDeepDiveV2(sampleReport(pack("2025-FY")), OPTS);
  assertEquals(year.chapters[0].chip, "Summary");
  // The quarters in the pack change nothing on a page about a year.
  assertEquals(
    year.html,
    renderDeepDiveV2(sampleReport(pack("2025-FY", { quarters: undefined })), OPTS).html,
  );
});

Deno.test("no quarter a year before: a gap, never the quarter before it", () => {
  const r = renderDeepDiveV2(sampleReport(pack("2026-Q2", { quarters: QUARTERS.slice(1) })), OPTS);
  assertEquals(r.chapters[0].verdict.lead, "Apple had sales of $110.0B in Q2 fiscal 2026.");
  assertStringIncludes(r.chapters[0].story[0].body, "nothing to compare");
});

Deno.test("an older period says so on top, and no price is from after its day", () => {
  const points = Array.from({ length: 40 }, (_, i) => {
    const month = 2022 * 12 + i;
    return [`${Math.floor(month / 12)}-${String(month % 12 + 1).padStart(2, "0")}-15`, 100 + i];
  });
  const asOf = (older: boolean) => ({ as_of: { period: "2024-FY", filed: "2024-11-01", older } });
  const page = (older: boolean) =>
    text(
      renderDeepDiveV2(sampleReport(pack("2024-FY", asOf(older)), { month_prices: { points } }), OPTS).html,
    );
  const old = page(true);
  assertStringIncludes(
    old,
    "This Deep Dive looks at 2024 the way it stood on 1 November 2024. Newer reports are out.",
  );
  assertStringIncludes(old, "$133.00 on 15 Oct 2024");
  assert(!old.includes("Nov 2024 to") && !old.includes("$139.00"));
  assert(!page(false).includes("Newer reports are out"));
});

Deno.test("a split since the yearly report puts the years on the new share basis too", () => {
  const split = { ratio: 10, effective_fiscal_year: 2026, evidence: "restatement" as const, concept: "x" };
  const chapters =
    renderDeepDiveV2(sampleReport(pack("2026-Q2", { quarter_splits: [split] })), OPTS).chapters;
  assertStringIncludes(chapters[0].story[0].body, "10-for-1 share split");
  const eps = sampleApplePack().annual.at(-1)!.eps_diluted!;
  assertStringIncludes(chapters[1].story.map((x) => x.body).join(" "), `to $${(eps / 10).toFixed(2)} in`);
});

Deno.test("quarters counted in an older way are no comparison and not in the charts", () => {
  const old = (labels: string[]) =>
    QUARTERS.map((x) => labels.includes(x.label) ? { ...x, recounted_since: 1 } : x);
  const chapter = (labels: string[]) =>
    renderDeepDiveV2(sampleReport(pack("2026-Q2", { quarters: old(labels) })), OPTS).chapters[0];
  const apart = chapter(["2025-Q3", "2025-Q4", "2026-Q1"]);
  assertEquals(apart.verdict.lead, "Apple's sales were 10.0% higher than a year before.");
  assertStringIncludes(apart.story[0].body, "counts its sales in another way");
  assert(!apart.cards[1].table!.includes("$300.0B"));
  assertEquals(
    chapter(["2025-Q2", "2025-Q3"]).verdict.lead,
    "Apple had sales of $110.0B in Q2 fiscal 2026.",
  );
});

Deno.test("a quarter without sales and profit does not lead the page", () => {
  const bare = QUARTERS.map((x) =>
    x.label === "2026-Q2" ? { ...x, revenue: undefined, net_income: undefined } : x
  );
  const r = renderDeepDiveV2(sampleReport(pack("2026-Q2", { quarters: bare })), OPTS);
  assertEquals(r.chapters[0].id, "summary");
});

Deno.test("a quarter's number we could not confirm has the mark in the header, the cards and the tables", () => {
  const check = sampleCheck([
    { period: "2026-Q2", field: "revenue", status: "not_found" },
    { period: "2026-Q2", field: "net_income", status: "same" },
  ]);
  const { html } = renderDeepDiveV2(sampleReport(pack("2026-Q2", { check })), OPTS);
  const mark = '<span class="open-mark"';
  // The sales, and the margin that rests on them.
  assertEquals(html.slice(0, html.indexOf("</header>")).split(mark).length - 1, 2);
  const chapter = html.slice(html.indexOf('id="quarter"'), html.indexOf('id="summary"'));
  assertStringIncludes(chapter, `<b>Sales up 10.0% to $110.0B${mark}`);
  assertStringIncludes(chapter, "<b>Profit up 25.0% to $25.0B</b>");
  assertEquals([...chapter.matchAll(/<td data-l="[^"]+">\$110\.0B<span class="open-mark"/g)].length, 2);
  // Older quarters without a mark, and none in the sentences.
  assertEquals(chapter.split(mark).length - 1, 5);
});

Deno.test("cash at the end of the year and debt at the end of the quarter: both are said with their dates", () => {
  const now = { ...QUARTERS[4], cash: 5 * B, short_term_investments: 5 * B, debt_total: 60 * B };
  const base = pack("2026-Q2", { quarters: [...QUARTERS.slice(0, 4), now] });
  const last = base.annual.length - 1;
  const annual = base.annual.map((row, i) =>
    i === last ? { ...row, cash: 80 * B, short_term_investments: 20 * B, debt_total: 40 * B } : row
  );
  const r = renderDeepDiveV2(sampleReport({ ...base, annual }), OPTS);
  assertEquals(r.problems, []);
  const risk = r.chapters.find((ch) => ch.id === "risks")!;
  assertStringIncludes(
    risk.verdict.body,
    "had net cash of $60.0B, and at the end of Q2 fiscal 2026 net debt of $50.0B.",
  );
  // The body starts with the year, so the heading names both days.
  assertEquals(risk.story[0].lead, "It had more cash than debt, and now owes more than it has at hand.");
  assert(!text(r.html).includes("than it owes"));
  assert(!text(r.html).includes("It has more cash than debt"));
});

Deno.test("why the quarter fell stands in the words of the quarterly report, and never those of the year (AT&T, 2025)", () => {
  const quote = "Net income decreased primarily due to the gain on the sale of a stake a year ago.";
  const fell = [...QUARTERS.slice(0, 4), q(2026, 2, 110, 5)];
  const page = (span: string) => {
    const reading = {
      reports: [],
      years: [],
      events: [],
      business: null,
      reasons: [{ of: "profit", span, quote }],
    };
    return text(
      renderDeepDiveV2(sampleReport(pack("2026-Q2", { quarters: fell, reading } as never)), OPTS).html,
    ).replace(/\s+/g, " ").replaceAll("&quot;", '"');
  };
  assertStringIncludes(page("quarter"), `a year before. The company says: "${quote}"`);
  assertStringIncludes(page("quarter"), `The company says: "${quote}" The charts show`);
  assertEquals(page("year").includes(`The company says: "${quote}" The charts show`), false);
});

Deno.test("a loss last year next to a profit in the newest quarter: the page says both (Intel, 2026)", () => {
  const base = pack("2026-Q2");
  Object.assign(base.annual.at(-1)!, { net_income: -5 * B, operating_income: -4 * B, eps_diluted: -0.3 });
  const page = text(renderDeepDiveV2(sampleReport(base), OPTS).html).replace(/\s+/g, " ");
  assertStringIncludes(page, "Apple lost $5.0B in fiscal 2025");
  assertStringIncludes(page, "In Q2 fiscal 2026 it made $25.0B.");
});

Deno.test("a figure that the quarter's report does not put beside the year before is not compared (D44)", () => {
  const quarters = QUARTERS.map((one) =>
    one.label === "2026-Q2" ? { ...one, unlinked: ["net_income"] } : one
  );
  const r = renderDeepDiveV2(sampleReport(pack("2026-Q2", { quarters })), OPTS);
  assertEquals(r.problems, []);
  // The sales are still compared, the profit stands alone.
  assertEquals(r.chapters[0].verdict.lead, "Apple's sales were 10.0% higher than a year before.");
  const page = text(r.html);
  assertEquals(page.includes("Profit up 25.0%"), false);
  assertEquals(/against \$20\.0B a year before/.test(page), false);
  assertStringIncludes(page, "$25.0B");
  // Nor in the chart and its table: the profit of the quarter a year before is nowhere on the page.
  assertEquals(page.includes("$20.0B"), false);
  assertEquals(text(renderDeepDiveV2(sampleReport(pack("2026-Q2")), OPTS).html).includes("$20.0B"), true);
});

Deno.test("the change of the profit per share and of a quarter's sales come with all the report says (Kilroy, Five Below)", () => {
  const gain =
    "The total gains on the sales of the operating properties sold during the year was $127.0 million.";
  const more = "This increase resulted from increases of approximately 15.0% in the number of transactions.";
  const stores =
    "The increase was the result of a comparable sales increase and a non-comparable sales increase.";
  const reading = {
    reports: [],
    years: [],
    events: [],
    business: null,
    reasons: [
      { of: "profit", span: "year", quote: gain },
      { of: "sales", span: "quarter", quote: more },
      { of: "sales", span: "quarter", quote: stores },
    ],
  };
  const r = renderDeepDiveV2(sampleReport(pack("2026-Q2", { reading } as never)), OPTS);
  assertEquals(r.problems, []);
  const page = text(r.html).replace(/\s+/g, " ").replaceAll("&quot;", '"');
  assert(
    new RegExp(
      `Earnings per share went from \\S+ to \\S+\\. The company says: "${gain.replace(/[.$]/g, "\\$&")}"`,
    ).test(page),
  );
  // Both sentences of the quarterly report, never the first alone.
  assertStringIncludes(page, `The company says: "${more}" "${stores}"`);
});

Deno.test("a quarter's jump comes with the one-time event its own report names (Ingersoll Rand, GEO, 2026)", () => {
  const gain =
    "During the three months ended June 28, 2026, we recorded a gain of $4.0 billion on a legal settlement.";
  const charge = "During the second quarter of 2025, we incurred a litigation charge of $4.0 billion.";
  const event = (year: number, effect: "+" | "-", quote: string, amount = 4 * B) => ({
    kind: "court",
    comes_back: false,
    year_end: `${year}-06-28`,
    amount,
    shows: "profit",
    effect,
    place: "outside",
    what: "a settlement",
    quote,
  });
  const page = (events: unknown[], reasons: unknown[] = []) => {
    const reading = {
      reports: [],
      years: [],
      events: [],
      business: null,
      reasons,
      quarter: { report: { accession: "q", period_end: "2026-06-28", url: "https://sec.test/q" }, events },
    };
    const r = renderDeepDiveV2(sampleReport(pack("2026-Q2", { reading } as never)), OPTS);
    assertEquals(r.problems, []);
    return text(r.html).replace(/\s+/g, " ").replaceAll("&quot;", '"');
  };
  // Profit went from $20.0B to $25.0B: a gain of this quarter stands behind most of it.
  assertStringIncludes(page([event(2026, "+", gain)]), `a year before. The company says: "${gain}"`);
  // So does a charge of the quarter a year before that did not come again.
  assertStringIncludes(page([event(2025, "-", charge)]), `The company says: "${charge}"`);
  // Not an event that pushed the other way, not a small one, and not one the page never read.
  assertEquals(page([event(2026, "-", gain)]).includes("The company says"), false);
  assertEquals(
    page([event(2026, "+", gain.replace("4.0 billion", "0.8 billion"), 0.8 * B)]).includes(
      "The company says",
    ),
    false,
  );
  assertEquals(page([]).includes("The company says"), false);
  // Where the company's own reason already names the amount, it is not said twice.
  const reason =
    "Net income increased primarily due to a gain of $4.0 billion on a legal settlement in the quarter.";
  const told = page([event(2026, "+", gain)], [{ of: "profit", span: "quarter", quote: reason }]);
  assertStringIncludes(told, `The company says: "${reason}"`);
  assertEquals(told.includes(gain), false);
  // A sentence that cannot stand alone is left out.
  assertEquals(
    page([event(2026, "+", "These gains of $4.0 billion were recorded in 2026.")]).includes(
      "The company says",
    ),
    false,
  );
});

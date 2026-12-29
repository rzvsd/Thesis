// A score, a light and a headline have to be true when they are read alone (findings 06, 08, 09, 10 and 11).
import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import type { AnnualFacts, FactPack } from "./fact_pack.ts";
import { bottom } from "./chapters_c.ts";
import { risks } from "./chapters_b.ts";
import { summary } from "./chapters_a.ts";
import { derive } from "./derive.ts";
import { buildContext, buildDeepDiveV2Html } from "./render.ts";
import { sampleAppleFacts } from "./testdata_apple.ts";
import { sampleApplePack, sampleLossmakerPack, sampleReport } from "./testdata_pack.ts";
import { statusText } from "./story.ts";
import { cashGap, yearsText } from "./yardsticks.ts";

const upTo = (year: number) => sampleAppleFacts().filter((row) => row.fiscal_year <= year);
const lightOf = (facts: AnnualFacts[], key: string) =>
  derive(facts).checks.find((check) => check.key === key)!;
const contextOf = (pack: FactPack) => buildContext(sampleReport(pack));

Deno.test("a year does not move its own line: Apple 2025 is judged on what was known up to 2024 (06)", () => {
  const [before, now] = [lightOf(upTo(2024), "revenue_growth"), lightOf(upTo(2025), "revenue_growth")];
  // A usual year up to 2024 grew 5.5%, so the 6.4% of 2025 is no slower than Apple's own past (D40).
  assertEquals([before.threshold, before.passes], [1.9, true]);
  assertEquals([now.threshold, now.passes], [1.5, true]);
  assertStringIncludes(now.why, "set on the numbers up to FY2024");
  // Weak sales in 2025 leave its line where it is, and move only the next one.
  const poorer = upTo(2025);
  poorer[poorer.length - 1] = { ...poorer[poorer.length - 1], revenue: 300e9 };
  assertEquals(lightOf(poorer, "revenue_growth").threshold, 1.5);
  assertEquals([derive(poorer), derive(upTo(2025))].map((d) => d.nextLines[0].next), [1.5, 2.3]);
  // The line that a year announces is the one the year after is judged on.
  for (const year of [2021, 2022, 2023, 2024]) {
    const said = derive(upTo(year)).nextLines;
    const used = derive(upTo(year + 1)).checks;
    assertEquals(said.map((line) => line.next), [used[0].threshold, used[1].threshold], String(year));
  }
});

Deno.test("Risks says where the next lines are and why they move (06)", () => {
  const c = contextOf(sampleApplePack());
  assertEquals(c.d.nextLines.map((line) => [line.key, line.now, line.next]), [
    ["revenue_growth", 1.5, 2.3],
    ["op_margin", 26.8, 27.3],
  ]);
  const ch = risks(c);
  const text = ch.story.map((para) => `${para.lead} ${para.body}`).join(" ");
  assertStringIncludes(text, "sales growth goes from 1.5% to 2.3% for the next year");
  assertStringIncludes(text, "with FY2025, sales grew 6.3% in a usual year of the last nine");
  assertStringIncludes(ch.cards[1].html, "above 2.3%");
});

Deno.test("a company that loses money on its sales does not pass the margin test (06)", () => {
  const margin = contextOf(sampleLossmakerPack()).d.checks[1];
  assertEquals([margin.threshold, margin.passes], [0, false]);
  assertStringIncludes(margin.why, "never below zero");
});

Deno.test("the bottom line names the figure that is missing, and only when one is (08)", () => {
  const change = (edit: (now: AnnualFacts, before: AnnualFacts) => void) => {
    const pack = sampleApplePack();
    const at = pack.annual.length - 1;
    edit(pack.annual[at], pack.annual[at - 1]);
    return bottom(contextOf(pack));
  };
  const gone = change((now) => delete now.eps_diluted);
  assertEquals(gone.verdict.lead, "Not yet known: the reports give no earnings per share for fiscal 2025.");
  assertStringIncludes(gone.story[0].body, "Sales grew 6.4% in fiscal 2025.");
  const out = change((now) => {
    delete now.eps_diluted;
    now.left_out = ["eps_diluted"];
  });
  assertStringIncludes(out.verdict.lead, "differs from the printed report, so we left it out");
  const loss = change((_now, before) => before.eps_diluted = -1.2);
  assertEquals(
    loss.verdict.lead,
    "Yes in fiscal 2025: earnings per share went from −$1.20 to $7.47, while sales rose 6.4%.",
  );
  for (const ch of [gone, out, loss]) {
    assertEquals(ch.verdict.lead.includes("cannot be compared"), false);
  }
});

Deno.test("cash against debt says how long the cash lasts when the business uses it up (09)", () => {
  const c = contextOf(sampleLossmakerPack());
  const score = c.d.scorecard.find((row) => row.key === "health")!;
  assertEquals([score.label, score.score], ["Cash against debt", 10]);
  assertStringIncludes(score.basis, "its cash lasts about 7.0 years");
  assertStringIncludes(summary(c).story[0].body, "does not say that Example Loss Co");
  assertEquals([yearsText(7), yearsText(0.75), yearsText(0.01)], ["7.0 years", "9 months", "one month"]);
  // A business that makes cash gets no such sentence.
  const apple = contextOf(sampleApplePack());
  assertEquals(apple.d.runway, null);
  assert(!summary(apple).story[0].body.includes("uses up cash"));
});

Deno.test("all four tests passing never reads as nothing is wrong (10)", () => {
  const pack = sampleApplePack();
  const at = pack.annual.length - 1;
  pack.annual[at].revenue = pack.annual[at - 1].revenue! * 1.12;
  pack.annual[at].debt_total = 900e9;
  const c = contextOf(pack);
  assertEquals(c.d.checks.map((check) => check.passes), [true, true, true, true]);
  assertEquals(
    risks(c).verdict.lead,
    "All four tests pass on fiscal 2025 numbers, and debt is not one of them.",
  );
  const { body } = bottom(c).verdict;
  assertStringIncludes(
    body,
    "They look at sales growth, the operating margin, cash behind the profit and the number of shares. Debt is not one of them.",
  );
  assertStringIncludes(body, "The debt here is heavy: $767.6B more than its cash");
});

Deno.test("no report has the old score names (09, 11)", () => {
  for (const pack of [sampleApplePack(), sampleLossmakerPack()]) {
    const html = buildDeepDiveV2Html(sampleReport(pack), { downloadUrl: "https://example.com/app" });
    for (const old of ["Financial health", "financial health", "Cash returned</", "same yardstick"]) {
      assertEquals(html.includes(old), false, old);
    }
    assertStringIncludes(html, "higher is better");
  }
});

Deno.test("the bottom line never gives a false reason why a year cannot be compared (finding 08)", () => {
  const year = (fiscal_year: number, change: Partial<AnnualFacts> = {}): AnnualFacts => ({
    fiscal_year,
    period_end: `${fiscal_year}-12-31`,
    revenue: 100 + fiscal_year - 2020,
    net_income: 10,
    eps_diluted: 1,
    shares_diluted: 10,
    operating_income: 12,
    ...change,
  });
  const lead = (before: Partial<AnnualFacts> | null, latest: Partial<AnnualFacts> = {}) => {
    const annual = [2021, 2022, 2023].map((one) => year(one));
    if (before) annual.push(year(2024, before));
    annual.push(year(2025, latest));
    const pack = { ...sampleApplePack(), annual, quarters: undefined, splits: undefined };
    return bottom(buildContext(sampleReport(pack))).verdict.lead;
  };
  const loss = { net_income: -5, eps_diluted: -0.5 };
  assertEquals(
    lead({ ...loss, revenue: undefined }),
    "Not yet known: the reports give no sales for fiscal 2024.",
  );
  assertEquals(
    lead(loss, { revenue: undefined }),
    "Not yet known: the reports give no sales for fiscal 2025.",
  );
  assertEquals(
    lead({ ...loss, revenue: 0 }),
    "Yes in fiscal 2025: sales went from $0 to $105 and net profit went from −$5 to $10.",
  );
  assertEquals(
    lead({ revenue: undefined, left_out: ["revenue"] }, { revenue: undefined }),
    "Not yet known: our number for sales in fiscal 2024 differs from the printed report, so we left it out.",
  );
  assertEquals(lead(null), "Not yet known: the yearly numbers of fiscal 2024 are not on record.");
  assertEquals(
    lead({}, { period_end: "2025-06-30" }),
    "Not yet known: the company moved the end of its year, so fiscal 2024 and fiscal 2025 cannot be compared.",
  );
});

Deno.test("the line announced for next year is the line that year is judged on, when the oldest year drops out", () => {
  // No free cash flow and no sales for 2019, so the growth over all years counts.
  const rows: AnnualFacts[] = Array.from({ length: 12 }, (_, i) => ({
    fiscal_year: 2014 + i,
    period_end: `${2014 + i}-12-31`,
    ...(i === 5 ? {} : { revenue: i === 0 ? 40 : 100 + i * 5 }),
  }));
  const announced = derive(rows.slice(0, 11)).nextLines.find((line) => line.key === "revenue_growth")!.next;
  const judged = derive(rows.slice(1)).checks.find((check) => check.key === "revenue_growth")!.threshold;
  assertEquals(announced, judged);
});

Deno.test("the first sales are no growth when they are counted in another way", () => {
  const pack = sampleApplePack();
  const year = (fiscal_year: number, revenue: number, net_income: number, recounted_since: number) => ({
    fiscal_year,
    period_end: `${fiscal_year}-12-31`,
    revenue,
    net_income,
    recounted_since,
  });
  const lead = (counted: number) =>
    bottom(buildContext(sampleReport({
      ...pack,
      splits: undefined,
      quarters: undefined,
      annual: [year(2024, 0, -5, counted), year(2025, 50, 5, 0)],
    }))).verdict.lead;
  assert(lead(0).startsWith("Yes in fiscal 2025"), lead(0));
  assert(lead(1).startsWith("Not yet known"), lead(1));
});

const YEARS = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
const steady = {
  years: YEARS,
  ocf: YEARS.map(() => 110),
  fcf: YEARS.map(() => 95),
  netIncome: YEARS.map(() => 100),
};

Deno.test("little cash behind the profit: a jump nobody explained is a question, not a verdict (Coca-Cola 2025, D37)", () => {
  // Two large payments: cash from the business fell, spending did not change.
  const [ocf, fcf] = [[...steady.ocf], [...steady.fcf]];
  for (const i of [8, 9]) {
    ocf[i] -= 60;
    fcf[i] -= 60;
  }
  assertEquals(cashGap({ ...steady, ocf, fcf }), { kind: "jump", usual: 95, years: [2024, 2025] });
  // The cash came in and went into equipment: the numbers do say why.
  const built = [...steady.fcf];
  for (const i of [7, 8, 9]) built[i] = 20;
  assertEquals(cashGap({ ...steady, fcf: built }), { kind: "building", before: 110 });
  // Always little cash: there is no usual year to go back to.
  assertEquals(cashGap({ ...steady, ocf: YEARS.map(() => 60), fcf: YEARS.map(() => 40) }), null);
  assertEquals(cashGap({ years: [2025], ocf: [1], fcf: [1], netIncome: [2] }), null);
  assertEquals(cashGap({ years: [], ocf: [], fcf: [], netIncome: [] }), null);
});

Deno.test("the light on cash says look here, on every page part, and never that the profit is not real (D37)", () => {
  const pack = sampleApplePack();
  for (const row of pack.annual.slice(-2)) {
    row.free_cash_flow = row.net_income! * 0.3;
    row.operating_cash_flow = row.net_income! * 0.4;
  }
  const c = contextOf(pack);
  const light = c.d.checks.find((check) => check.key === "fcf_conversion")!;
  assertEquals([light.passes, light.cashGap?.kind, statusText(light)], [false, "jump", "Look here"]);
  assertStringIncludes(light.why, "FY2024 and FY2025, and these numbers do not say why");
  const html = buildDeepDiveV2Html(sampleReport(pack), { downloadUrl: "https://example.com" });
  assertStringIncludes(html, "so look here for a one-time payment or gain.");
  assertEquals(/not turning into cash|does not arrive as cash|real money/.test(html), false);
});

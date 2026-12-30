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
import { bigQuestion, statusText } from "./story.ts";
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

Deno.test("the bottom line needs no missing figure: it says what it has (08)", () => {
  const change = (edit: (now: AnnualFacts, before: AnnualFacts) => void) => {
    const pack = sampleApplePack();
    const at = pack.annual.length - 1;
    edit(pack.annual[at], pack.annual[at - 1]);
    const ch = bottom(contextOf(pack));
    return `${ch.intro} ${ch.verdict.lead} ${ch.verdict.body} ${ch.story.map((one) => one.body).join(" ")}`;
  };
  const gone = change((now) => delete now.eps_diluted);
  assertStringIncludes(gone, "Sales grew 6.4% in fiscal 2025.");
  assertEquals(gone.includes("Earnings per share"), false);
  assertStringIncludes(
    change((_now, before) => before.eps_diluted = -1.2),
    "Earnings per share went from −$1.20 to $7.47",
  );
});

Deno.test("cash against debt says how long the cash lasts when the business uses it up (09)", () => {
  const c = contextOf(sampleLossmakerPack());
  const score = c.d.scorecard.find((row) => row.key === "health")!;
  assertEquals([score.label, score.score], ["Cash against debt", 10]);
  assertStringIncludes(score.basis, "its cash lasts about 7.0 years");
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
  assertStringIncludes(bottom(c).story[1].body, "Net debt ended fiscal 2025 at $767.6B");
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

Deno.test("a year that cannot be compared is not compared, and nothing false is said about it (finding 08)", () => {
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
  const asked = (before: Partial<AnnualFacts> | null, latest: Partial<AnnualFacts> = {}) => {
    const annual = [2021, 2022, 2023].map((one) => year(one));
    if (before) annual.push(year(2024, before));
    annual.push(year(2025, latest));
    return bigQuestion(contextOf({ ...sampleApplePack(), annual, quarters: undefined, splits: undefined }));
  };
  const plain = "Apple had sales of $105 in fiscal 2025. What is behind it?";
  assertEquals(asked({ revenue: undefined }), plain);
  assertEquals(asked({ revenue: 0 }), plain);
  assertEquals(asked(null), plain);
  assertEquals(asked({}, { period_end: "2025-06-30" }), plain);
  assertStringIncludes(asked({}, { revenue: undefined }), "made a profit of");
  assertEquals(asked({}, { revenue: undefined }).includes("name no sales"), false);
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
    bigQuestion(buildContext(sampleReport({
      ...pack,
      splits: undefined,
      quarters: undefined,
      annual: [year(2024, 0, -5, counted), year(2025, 50, 5, 0)],
    })));
  for (const counted of [0, 1]) assertStringIncludes(lead(counted), "had sales of $50 in fiscal 2025.");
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
  assertStringIncludes(html, "Look here");
  assertEquals(/not turning into cash|does not arrive as cash|real money/.test(html), false);
});

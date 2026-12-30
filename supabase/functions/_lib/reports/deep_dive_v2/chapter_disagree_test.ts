import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { yearsLike } from "../../before_buy/testdata.ts";
import type { FactPack, PackCustomers } from "./fact_pack.ts";
import { buildDeepDiveV2Html } from "./render.ts";
import { sampleApplePack } from "./testdata_pack.ts";

const OPTS = { downloadUrl: "https://example.com" };

function page(
  stock: Parameters<typeof yearsLike>[0],
  customers: PackCustomers | undefined,
  change: Partial<FactPack> = {},
): string {
  const annual = yearsLike(stock).map((row) => ({ ...row }));
  // In millions, so that the amounts read like a real company's.
  for (const row of annual as unknown as Array<Record<string, number>>) {
    for (const key of Object.keys(row)) {
      if (typeof row[key] === "number" && key !== "fiscal_year" && key !== "eps_diluted") row[key] *= 1e6;
    }
  }
  const { splits: _splits, quarters: _quarters, ...apple } = sampleApplePack();
  const pack = {
    ...apple,
    entity_name: "Sample Corp",
    ticker: "SMPL",
    annual,
    ...(customers ? { customers } : {}),
    ...change,
  };
  return buildDeepDiveV2Html({ ticker: "SMPL", issuer: { name: "Sample Corp" }, fact_pack: pack }, OPTS);
}
const chapter = (html: string) => /<section id="disagree">[\s\S]*?<\/section>/.exec(html)?.[0] ?? null;
const words = (html: string | null) =>
  (html ?? "").replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/\s+/g, " ");

const CUSTOMER: PackCustomers = {
  status: "found",
  period_end: "2026-12-31",
  shares: [22, 14],
  before: 12,
};

Deno.test("Let us disagree: the argument, what weakens it, what settles it, and the sum", () => {
  const html = page({ inventory: [100, 210], receivables: [150, 240] }, CUSTOMER);
  const text = words(chapter(html));
  assertStringIncludes(text, "The unsold goods of Sample grew faster than its sales.");
  assertStringIncludes(text, "from $100M to $210M in fiscal 2026, 110% more, while sales rose 60%");
  assertStringIncludes(text, "Also: one customer is 22% of sales.");
  assertStringIncludes(text, "Why this argument could be wrong. Sales grew 60%");
  assertStringIncludes(text, "look at two lines: unsold goods (inventories) and sales");
  // A fifth of 22% is 4.4%, and 4.4% of 1.6 billion is 70.4 million.
  assertStringIncludes(text, "A fifth of 22% is 4.4%, so about $70.4M of $1.6B in sales would be gone.");
  // It is the first chapter after the Short version, and the others follow in their order.
  assertEquals([...html.matchAll(/<section id="([a-z]+)">/g)].slice(0, 2).map((m) => m[1]), [
    "short",
    "disagree",
  ]);
  assertEquals(html.match(/<section id="summary">/g)?.length, 1);
});

Deno.test("Let us disagree: no strong argument is said openly, and never as safety", () => {
  const text = words(chapter(page({}, { status: "none" })));
  assertStringIncludes(text, "We looked for a strong argument against Sample in its numbers and found none.");
  assertStringIncludes(text, "That does not make it safe");
  assert(!text.includes("largest customer"));
});

Deno.test("Let us disagree: a fast rise of small unsold goods is explained, not left beside 'found none'", () => {
  const text = words(chapter(page({ inventory: [20, 48] }, { status: "none" })));
  assertStringIncludes(text, "found none");
  assertStringIncludes(text, "Unsold goods grew faster than sales, but they are only 3.0% of a year's sales");
});

Deno.test("Let us disagree: an argument that nothing weakens says so", () => {
  const annual = yearsLike({}).map((row) => ({
    fiscal_year: row.fiscal_year,
    period_end: row.period_end,
    revenue: 1e9,
    net_income: -5e7,
  }));
  const text = words(chapter(page({}, { status: "unknown" }, { annual })));
  assertStringIncludes(text, "Sample loses money.");
  assertStringIncludes(text, "found none in these reports");
});

Deno.test("Let us disagree: the counts are those of the stored check, and none without one", () => {
  const report = { accession: "a", form: "10-K", filed: "2027-02-01", period_end: "2026-12-31" };
  const check = {
    version: 1 as const,
    checked_at: "2027-02-02T00:00:00Z",
    done: true,
    reports: [{ ...report, url: "https://www.sec.gov/Archives/edgar/data/1/2/R2.htm" }],
    figures: [{ period: "2026-FY", field: "inventory", status: "not_found" as const }],
    counts: { shown: 40, checked: 31, worked_out: 2, left_out: 1 },
  };
  const html = page({ inventory: [100, 210] }, CUSTOMER, { check });
  const text = words(chapter(html));
  assertStringIncludes(
    text,
    "Research completed Reports of the company opened 1 Numbers that match the printed reports 31 of 40 " +
      "Years of history read 4",
  );
  // The mark of D22 on the number that the printed report did not confirm.
  assertStringIncludes(chapter(html)!, '$210M<span class="open-mark"');
  assert(!words(chapter(page({}, CUSTOMER))).includes("Research completed"));
  const failed = { ...check, done: false, reports: [] };
  assert(!words(chapter(page({}, CUSTOMER, { check: failed }))).includes("Research completed"));
});

Deno.test("Let us disagree: every light that is on gets its reason, not only the strongest argument", () => {
  const annual = yearsLike({}).map((row) => ({ ...row }));
  Object.assign(annual.at(-1)!, {
    net_income: -100,
    operating_income: 100,
    gross_profit: 700,
    shares_diluted: 104,
    stock_comp: 30,
    buybacks: 5,
  });
  const text = words(chapter(page({}, { status: "none" }, { annual })));
  assertStringIncludes(text, "Sample loses money.");
  assertStringIncludes(text, "2 warning lights are on. The operating margin was");
  assertStringIncludes(text, "in shares and spent");
});

Deno.test("Let us disagree: a number the check took out is said, and argues nothing", () => {
  const annual = yearsLike({ inventory: [100, undefined] }).map((row) => ({ ...row }));
  annual.at(-1)!.left_out = ["inventory"];
  const text = words(chapter(page({}, { status: "none" }, { annual })));
  assertStringIncludes(text, "found none");
  assertStringIncludes(
    text,
    "Some numbers are missing here: unsold goods. In at least one year ours differed",
  );
});

Deno.test("Let us disagree: a Deep Dive from before it has no such chapter", () => {
  const html = page({ inventory: [100, 210] }, undefined);
  assertEquals(chapter(html), null);
  assertEquals([...html.matchAll(/<section id="([a-z]+)">/g)].slice(0, 2).map((m) => m[1]), [
    "short",
    "summary",
  ]);
});

Deno.test("Let us disagree: no advice words, no exclamation marks, no em dashes, whatever the argument", () => {
  const BANNED =
    /\b((buy|sell|hold|stop|target|exit)(s|ing|ers?)?|avoid|entr(y|ies)|cheap|expensive|upside|downside|opportunity|attractive|bullish|bearish|recommend\w*|should)\b|!|—/i;
  const light = (change: Record<string, number>) => {
    const annual = yearsLike({}).map((row) => ({ ...row }));
    Object.assign(annual.at(-1)!, change);
    return page({}, CUSTOMER, { annual });
  };
  const pages = [
    page({ inventory: [100, 210], receivables: [150, 240] }, CUSTOMER),
    page({ receivables: [100, 400], inventory: [100, 120] }, { ...CUSTOMER, shares: [49], before: 60 }),
    page({}, { ...CUSTOMER, shares: [49], before: 60 }),
    page({}, { status: "none" }),
    light({ net_income: -100 }),
    light({ operating_income: 100, gross_profit: 700 }),
    light({ free_cash_flow: 10, operating_cash_flow: 200, capex: 190 }),
    light({ shares_diluted: 104, stock_comp: 30, buybacks: 5 }),
    light({ revenue: 990, operating_income: 300, net_income: 200 }),
  ];
  const leads = pages.map((html) => {
    const text = words(chapter(html));
    assertEquals(BANNED.exec(text)?.[0] ?? null, null, text);
    assert(!/undefined|null|NaN|Not disclosed/.test(text), text);
    return /<div class="story"><p><b class="o">([^<]*)/.exec(chapter(html)!)?.[1] ?? "none";
  });
  assertEquals(leads, [
    "The unsold goods of Sample grew faster than its sales.",
    "Sample depends on one customer for 49% of its sales.",
    "Sample depends on one customer for 49% of its sales.",
    "none",
    "Sample loses money.",
    "The operating margin of Sample is below our line.",
    "Much less cash was left over at Sample than its profit says.",
    "Every share of Sample is a smaller part of the company than a year ago.",
    "Sales of Sample are below our line for growth.",
  ]);
});

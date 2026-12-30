import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { business, owners, summary } from "./chapters_a.ts";
import { bottom, events } from "./chapters_c.ts";
import { financials } from "./chapters_fin.ts";
import type { FactPack } from "./fact_pack.ts";
import { buildContext } from "./render.ts";
import { type Chapter, localRefProblems } from "./story.ts";
import { sampleApplePack, sampleBankPack, sampleLossmakerPack, sampleReport } from "./testdata_pack.ts";

function assertRefsLocal(ch: Chapter): void {
  assertEquals(localRefProblems(ch), []);
}

const apple = () => buildContext(sampleReport(sampleApplePack()));

Deno.test("summary: verdict, three paragraphs, scorecard with absolute bands, changes, upshot", () => {
  const ch = summary(apple());
  assertEquals(ch.id, "summary");
  assertEquals(ch.story.length, 3);
  assertStringIncludes(ch.verdict.lead, "Sales of Apple grew 5.9% a year over 10 years.");
  assertStringIncludes(ch.verdict.body, "$416.2B");
  const scores = ch.cards.find((c) => c.id === "scores");
  assertStringIncludes(scores?.sub ?? "", "Fiscal 2025, from 0 to 10, higher is better");
  assertStringIncludes(scores?.table ?? "", "Scorecard inputs");
  assertEquals((scores?.html.match(/class="mtr"/g) ?? []).length, 3);
  assertStringIncludes(ch.cards.find((c) => c.id === "changes")?.html ?? "", "Sales up 6.4% to $416.2B");
  assertStringIncludes(
    ch.story[2].body,
    "So the big question is this. Sales of Apple grew 6.4% in fiscal 2025",
  );
  assertStringIncludes(ch.upshot ?? "", "this one is closest to its limit: share count fell 2.7%");
  assertRefsLocal(ch);
});

Deno.test("summary words follow the data: loss-maker and dilution", () => {
  const ch = summary(buildContext(sampleReport(sampleLossmakerPack())));
  assertStringIncludes(ch.verdict.lead, "grew 40.6% a year over 2 years.");
  assertEquals(/range|model/.test(ch.verdict.body), false);
  assertStringIncludes(ch.upshot ?? "", "Two of the four tests in the Risks chapter give a warning.");
  assertRefsLocal(ch);
});

Deno.test("business: sales and margins; bank has no gross margin", () => {
  const ch = business(apple());
  assertStringIncludes(ch.verdict.lead, "47 cents");
  assertStringIncludes(ch.cards[1].title ?? "", "highest in 11 years");
  assertRefsLocal(ch);
  const bank = business(buildContext(sampleReport(sampleBankPack())));
  assertStringIncludes(bank.verdict.body, "This chapter follows sales");
  assertEquals(bank.cards[1].html.includes("Gross margin"), false);
  assertRefsLocal(bank);
});

Deno.test("owners: buybacks against dilution", () => {
  const ch = owners(apple());
  assertStringIncludes(
    ch.verdict.lead,
    "The share count fell 35% since fiscal 2015, with buybacks in those years.",
  );
  assertStringIncludes(ch.story[1].body, "about all of the cash it made");
  assertRefsLocal(ch);
  const loss = owners(buildContext(sampleReport(sampleLossmakerPack())));
  assertStringIncludes(loss.verdict.lead, "rose");
  assertEquals(ch.cards.map((c) => c.id), ["own-five"]);
  assertRefsLocal(loss);
  // No buyback data: the share count fell, but buybacks are not claimed, and a missing series is not $0.
  const pack = sampleApplePack();
  for (const r of pack.annual) delete r.buybacks;
  const nobb = owners(buildContext(sampleReport(pack)));
  assertStringIncludes(nobb.verdict.lead, "The share count fell 35% since fiscal 2015");
  assertEquals(nobb.story.some((p) => p.body.includes("Buybacks were $0")), false);
  assertStringIncludes(nobb.story[1].lead, "in dividends");
  assertEquals(
    JSON.stringify([nobb, summary(buildContext(sampleReport(pack)))]).includes("not disclosed"),
    false,
  );
  assertRefsLocal(nobb);
});

Deno.test("sales counted anew: the growth starts where the count does, and the page says why", () => {
  const pack = sampleApplePack();
  pack.annual = pack.annual.map((row) => row.fiscal_year < 2023 ? { ...row, recounted_since: 1 } : row);
  const c = buildContext(sampleReport(pack));
  const text = JSON.stringify([summary(c), business(c), financials(c)]);
  assert(!/Sales (grew|shrank|rose|fell|up|down)[^."]*(since|in) fiscal 20(1\d|2[012])/.test(text));
  assert(text.includes("since fiscal 2023"));
  assert(text.includes("The company now counts its sales in another way"));
  // The chart still shows every year.
  assert(JSON.stringify(business(c).cards[0].table).includes("FY2016"));
});

/** Every sentence of the chapters that talk about the years. */
const words = (c: ReturnType<typeof buildContext>) =>
  JSON.stringify([summary, business, owners, financials, events, bottom].map((chapter) => chapter(c)));

const context = (change: (rows: FactPack["annual"], pack: FactPack) => void) => {
  const pack = sampleApplePack();
  change(pack.annual, pack);
  return buildContext(sampleReport(pack));
};

Deno.test("a year with a larger loss is not called better (Viking Therapeutics)", () => {
  const c = context((rows) => {
    for (const row of rows) {
      row.revenue = 0;
      for (
        const key of ["gross_profit", "operating_income", "free_cash_flow", "operating_cash_flow"] as const
      ) {
        delete row[key];
      }
    }
    rows.at(-2)!.net_income = -110e6;
    rows.at(-1)!.net_income = -360e6;
  });
  const ch = summary(c);
  assertStringIncludes(ch.story[1].lead, "The main figures of fiscal 2025 are lower than a year before.");
  assertStringIncludes(ch.story[1].body, "The net loss grew from $110M to $360M.");
  assertStringIncludes(ch.cards.find((x) => x.id === "changes")!.html, "Net loss of $360M");
  const text = words(c);
  for (const wrong of ["from $0 to $0", "unknown rate", "rose in every year", "fewer than two years"]) {
    assertEquals(text.includes(wrong), false, wrong);
  }
  assertStringIncludes(text, "reported no sales in any year on record");
});

Deno.test("a change through zero is told in amounts, not in thousands of percent (Duke, GE)", () => {
  const c = context((rows) => {
    rows.at(-2)!.net_income = 0.2e9;
    rows.at(-1)!.net_income = 5.6e9;
    rows.at(-2)!.free_cash_flow = 0.06e9;
    rows.at(-1)!.free_cash_flow = -2.1e9;
  });
  const text = words(c);
  assertStringIncludes(text, "Net profit went from $200M to $5.6B.");
  assertStringIncludes(text, "Free cash flow went from $60.0M to −$2.1B.");
  assertEquals(/\d,\d{3}(\.\d)?%/.test(text), false);
});

Deno.test("the share count: not known is said, and unchanged is not a smaller slice (Berkshire, TSMC)", () => {
  const none = words(context((rows) =>
    rows.forEach((row) => {
      delete row.shares_diluted;
      delete row.shares_outstanding;
      delete row.shares_basic;
    })
  ));
  assertEquals(none.includes("undisclosed number of"), false);
  assertStringIncludes(none, "This Deep Dive does not follow the share count of");
  const level = words(
    context((rows) =>
      rows.forEach((row, i) => Object.assign(row, { shares_diluted: 25_930_000_000 + i * 1000 }))
    ),
  );
  assertStringIncludes(level, "each share owns the same slice as before");
  assertEquals(level.includes("smaller slice than before"), false);
});

Deno.test("events: a foreign company has no 8-K sentences, and all filings are counted (TSMC, Lucid)", () => {
  const day = (i: number) =>
    new Date(Date.parse("2025-10-31") - i * 9 * 86_400_000).toISOString().slice(0, 10);
  const filed = (forms: string[]) =>
    events(context((_, pack) => {
      pack.latest_filing!.filing_date = day(0);
      pack.filings = forms.map((form, i) => ({
        form,
        filing_date: day(i),
        accession: String(i),
        ...(form === "8-K" ? { items: "2.02" } : {}),
      }));
    }));
  const foreign = JSON.stringify(filed(["20-F", ...Array(5).fill("6-K")]));
  assertStringIncludes(foreign, "One periodic report and five other reports (6-K).");
  assertEquals(/8-K in the year|current report|No 8-K|Every 8-K/.test(foreign), false);
  const many = filed([...Array(25).fill("8-K"), "10-Q", "10-Q", "10-Q", "10-K"]);
  assertStringIncludes(many.verdict.lead, "29 filings");
  assertStringIncludes(many.story[0].body, "25 8-Ks, three 10-Qs and one 10-K");
});

import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { buildMarketPulsePdf } from "../../exports/pulse/pdf.ts";
import { assertNewWords } from "../../testing/old_words.ts";
import { assertIncomingMarketPulseReport } from "./validation.ts";
import { datesAhead, dateWords, readingWords } from "./official_editorial.ts";
import { filing, officialIssue, ROWS, testTape } from "./official_testdata.ts";

// Words of the old sentences about share indices, and of the machine.
const NOT_FOR_READERS =
  /\btape\b|S&P|Nasdaq|\bVIX\b(?!, oil)|percent_yoy|usd_per_barrel|this cycle|Coverage note|undefined|NaN/i;

const body = (report: ReturnType<typeof officialIssue>, id: string): string =>
  (report.sections as unknown as Record<string, { body: string }>)[id].body;

Deno.test("official issue: whole, with nothing in it about share indices", () => {
  const report = officialIssue();
  assertIncomingMarketPulseReport(report);
  assertEquals(report.flags, []);
  for (const [id, section] of Object.entries(report.sections)) {
    if (!section || id === "market_moves") continue;
    assertEquals(NOT_FOR_READERS.exec(section.body)?.[0], undefined, `${id}: ${section.body}`);
    assertEquals(section.status, "complete", id);
  }
  const issue = report.editorial_issue!;
  for (
    const text of [
      issue.headline,
      issue.lead,
      issue.dek,
      ...[...issue.what_changed, ...issue.why_it_matters, ...issue.what_to_watch, ...issue.signal_vs_noise]
        .flatMap((item) => [item.title, item.body]),
    ]
  ) assertEquals(NOT_FOR_READERS.exec(text)?.[0], undefined, text);
  assertEquals(
    issue.dek,
    "The 10-year US government yield is 5.02%, unchanged; the 2-year is 4.85%, down 0.01 points.",
  );
  assertStringIncludes(
    body(report, "official_macro_pressure"),
    "CPI-U All Items: up 3.7% over 12 months (2026-11).",
  );
  // The dollar and market stress have their own rows, and what did not come in is not talked about.
  assertEquals(/not in this issue|WTI|Stress Index/i.test(body(report, "official_macro_pressure")), false);
  assertEquals(
    body(report, "uncertainty_flags"),
    "Share indices are left out, because Thesis has no licence to show them.",
  );
  assertEquals(report.sections.market_tape!.evidence.map((item) => item.excerpt), [
    "Treasury 10Y: 5.02%, unchanged (22 December)",
    "Treasury 2Y: 4.85%, down 0.01 points (22 December)",
    "Nominal Broad Dollar Index: 121.45, up 0.29% (18 December)",
    "Financial stress index: -1.29, up 0.03 (21 December)",
  ]);
});

Deno.test("official issue: never compared with a made-up one", () => {
  const madeUp = officialIssue({ tape: testTape(), day: "2026-12-22" });
  const report = officialIssue({ previous: madeUp });
  const issue = report.editorial_issue!;
  assertEquals(issue.freshness_state, "baseline");
  assertEquals(issue.prior_cycle_end, undefined);
  assert(body(report, "what_changed").startsWith("This is the first issue made of real numbers only."));
  // The one after it has something to compare with.
  const next = officialIssue({ previous: report, day: "2026-12-24" });
  assertEquals(next.editorial_issue!.prior_cycle_end, report.cycle_end);
});

Deno.test("official issue: says what moved since the last issue, not since the day before", () => {
  const first = officialIssue();
  const report = officialIssue({
    day: "2026-12-24",
    previous: first,
    rows: {
      DGS10: [5.09, 5.05, "2026-12-23"],
      DGS2: [4.86, 4.85, "2026-12-23"],
      DTWEXBGS: ROWS.DTWEXBGS,
      OFRFSI: [0.1, -0.05, "2026-12-22"],
    },
  });
  const issue = report.editorial_issue!;
  assertEquals(issue.headline, "The 10-year US government yield rose to 5.09%");
  assertEquals(issue.what_changed.map((item) => item.body), [
    "The 10-year US government yield rose 0.07 points to 5.09%.",
    "Stress in financial markets is now above normal: the index went from -1.29 to 0.10, and 0 is normal.",
  ]);
  // The dollar index is from the same day as last time: no news and no noise.
  assertEquals(
    issue.signal_vs_noise[1].body,
    "Small steps are normal and say little on their own: the 2-year yield 0.01 points.",
  );
});

Deno.test("official issue: says it when no new numbers came out, or when none could be read", () => {
  const first = officialIssue();
  const same = officialIssue({ day: "2026-12-25", previous: first }).editorial_issue!;
  assertEquals(same.headline, "No new market numbers since the last issue");
  assertEquals(same.freshness_state, "unchanged");
  assertEquals(
    same.what_changed.map((item) => item.body),
    ["No new numbers for yields, the dollar and market stress came out since the last issue."],
  );
  const none = officialIssue({ day: "2026-12-25", previous: first, rows: {} });
  assertIncomingMarketPulseReport(none);
  assertEquals(none.editorial_issue!.headline, "The market numbers are missing today");
});

Deno.test("official issue: the headlines are the ones official sources published", () => {
  const headline = {
    headline: "Personal Income and Outlays, November 2026",
    source_name: "BEA",
    source_url: "https://www.bea.gov/news/1",
    published_at: "2026-12-23T13:30:00.000Z",
    evidence: [{
      evidence_id: "e1",
      source_type: "article" as const,
      source_name: "BEA",
      excerpt: "Headline only: Personal Income and Outlays, November 2026",
      retrieved_at: "2026-12-23T12:00:00.000Z",
      url: "https://www.bea.gov/news/1",
    }],
  };
  const report = officialIssue({ headlineItems: [headline] });
  assertEquals(
    body(report, "news_summary"),
    "1. What Americans earned and spent in November 2026 (US Bureau of Economic Analysis, 23 December)",
  );
  assertEquals(
    report.sections.news_summary!.evidence[0].excerpt,
    "What Americans earned and spent in November 2026",
  );
  assertStringIncludes(
    body(report, "what_changed"),
    "BEA published: What Americans earned and spent in November 2026.",
  );
});

Deno.test("official issue: a filing is told once, in words", () => {
  const companies = {
    AAPL: filing("AAPL", "144", "2026-12-22"),
    MSFT: filing("MSFT", "8-K", "2026-12-01", "0-26-1"),
  };
  const first = officialIssue({ companies });
  assertEquals(
    body(first, "canonical_events"),
    "AAPL reported to the SEC on 22 December: an insider's plan to sell shares (Form 144).",
  );
  const next = officialIssue({ companies, previous: first });
  assertEquals(body(next, "canonical_events"), "No new filings from the companies this issue reads.");
  const two = officialIssue({
    companies: {
      AAPL: filing("AAPL", "10-Q", "2026-12-23"),
      MSFT: filing("MSFT", "8-K", "2026-12-22", "0000789019-26-000292"),
    },
  });
  assertEquals(
    body(two, "canonical_events"),
    "1. AAPL reported to the SEC on 23 December: quarterly report (10-Q) (filing_posted). " +
      "2. MSFT reported to the SEC on 22 December: company news (8-K) (filing_posted).",
  );
});

Deno.test("official issue: the dates ahead, without the ones that already passed", () => {
  // 23 December 14:10 UTC: the 08:30 New York numbers are out.
  const rows = datesAhead("2026-12-23T14:10:00.000Z");
  assertEquals(rows[0].id, "early-close:2026-12-24");
  assertEquals(datesAhead("2026-12-23T13:00:00.000Z")[0].id, "pce:2026-12-23");
  assertEquals(dateWords(rows[0]), "Thu 24 December, 13:00 in New York");
  assert(rows.every((row) => row.kind !== "world"));
  const report = officialIssue();
  assert(
    body(report, "what_to_watch").startsWith(
      "1. Thu 24 December, 13:00 in New York: US market closes early. 2. Fri 25 December: US market closed (Christmas Day).",
    ),
  );
  assertEquals(report.morning_edition!.today_catalysts[0].time_label, "Thu 24 Dec, 13:00");
  // Past the end of the hand-kept calendar the issue says that the dates are missing.
  assertEquals(officialIssue({ day: "2027-08-02" }).flags, ["data_incomplete:what_to_watch"]);
});

Deno.test("official issue: the PDF prints the issue's own words", () => {
  const first = officialIssue();
  for (
    const report of [
      first,
      officialIssue({ previous: first, day: "2026-12-25" }),
      officialIssue({ rows: {} }),
    ]
  ) {
    const text = new TextDecoder().decode(buildMarketPulsePdf(report).bytes);
    const words = [...text.matchAll(/\((.*)\) Tj/g)].map((match) => match[1]).join(" ");
    for (const old of ["tape", "needle", "Indices", "Volatility", "cape", "THE ONE THING"]) {
      assert(!words.includes(old), `${old}: ${words}`);
    }
    assertNewWords([words], "The PDF");
    assertStringIncludes(words, "WHY IT MATTERS");
    assertStringIncludes(words, "Thesis has no licence to show them.");
  }
});

Deno.test("readings in words", () => {
  assertEquals(readingWords(-0.4, "percent_yoy"), "down 0.4% over 12 months");
  assertEquals(readingWords(61.2, "usd_per_barrel"), "$61.20 a barrel");
  assertEquals(readingWords(2.1, "annualized_percent"), "2.1% a year");
});

Deno.test("official issue: a change of pressure is news, a change of how it is worked out is not", () => {
  const before = officialIssue();
  before.macro_stress.state = "elevated";
  const told = (report: ReturnType<typeof officialIssue>) =>
    report.editorial_issue!.what_changed.some((item) => item.body.startsWith("Pressure from"));
  assertEquals(told(officialIssue({ previous: before })), true);
  // An issue from the first engine: the same numbers without points.
  before.macro_stress.inputs = before.macro_stress.inputs.map(({ points: _points, ...input }) => input);
  assertEquals(told(officialIssue({ previous: before })), false);
});

import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { buildContext, buildDeepDiveV2Html, renderDeepDiveV2, withoutEmptyCards } from "./render.ts";
import { points, SHORT_ID } from "./short.ts";
import { bigQuestion, checkResult, ref } from "./story.ts";
import { sampleApplePack, sampleBankPack, sampleLossmakerPack, sampleReport } from "./testdata_pack.ts";
import { sampleInstitutionalReport } from "../testdata/editorial_institutional.ts";
import { sampleSparseReport } from "../testdata/editorial_sparse.ts";

const OPTS = { downloadUrl: "https://example.com" };
const sectionOf = (html: string) => /<section id="short">[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
const words = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
const shortOf = (report: unknown) => sectionOf(buildDeepDiveV2Html(report as never, OPTS));

Deno.test("Short version: opens first, with the answer, what changed, the numbers, charts and tests", () => {
  const report = sampleReport(sampleApplePack());
  const r = renderDeepDiveV2(report, OPTS);
  assertEquals(/<section id="([a-z]+)">/.exec(r.html)?.[1], SHORT_ID);
  assertStringIncludes(r.html, '<body class="short-view">');
  const html = sectionOf(r.html), text = words(html);
  const c = buildContext(report);
  assertStringIncludes(text, bigQuestion(c));
  // The answer is the one of the full report, word for word.
  assertStringIncludes(
    text,
    r.chapters.find((ch) => ch.id === "bottom")!.verdict.lead,
  );
  for (const title of ["What changed", "More key numbers"]) {
    assertStringIncludes(text, title);
  }
  // No side is taken: the figures do not know what is good for a company (D41).
  assertEquals(/what is good|worrying|stands out/i.test(text), false);
  // The same tests as the Risks chapter.
  for (const k of c.d.checks) assertStringIncludes(text, checkResult(k));
  const charts = html.match(/<div class="chart">/g)?.length ?? 0;
  assert(charts >= 2 && charts <= 3, `${charts} charts`);
  assertStringIncludes(html, 'href="#summary">Read the full Deep Dive</a>');
});

Deno.test("Short version: at most six changes, in the order of the income statement, only from numbers on record", () => {
  const apple = points(buildContext(sampleReport(sampleApplePack())));
  assert(apple.length > 0 && apple.length <= 6);
  assertEquals(apple[0], "Sales grew 6.4% to $416.2B.");
  const loss = points(buildContext(sampleReport(sampleLossmakerPack())));
  assertStringIncludes(loss.join(" "), "It lost ");
  assertStringIncludes(loss.at(-1)!, "would last about 7.0 years");
  assertEquals(points(buildContext({} as never)), []);
});

Deno.test("Short version: a figure under its limit is told as a figure, and the test beside it gives the warning", () => {
  const pack = sampleApplePack();
  pack.annual.at(-1)!.revenue = pack.annual.at(-2)!.revenue! * 1.01;
  // Little of the profit arrives as cash: Berkshire Hathaway 2025.
  for (const row of pack.annual) row.free_cash_flow = row.net_income! * 0.3;
  const report = sampleReport(pack), c = buildContext(report);
  const failing = c.d.checks.filter((k) => k.passes === false);
  assertEquals(failing.map((k) => k.key), ["revenue_growth", "fcf_conversion"]);
  assertStringIncludes(points(c)[0], "Sales grew 1.0% to");
  const text = words(shortOf(report));
  for (const k of failing) {
    assertStringIncludes(text, `${checkResult(k)} ■ Warning`);
  }
});

Deno.test("the first sentence names the newest year when it went the other way (Moderna, Tesla)", () => {
  const pack = sampleApplePack();
  pack.annual.at(-1)!.revenue = pack.annual.at(-2)!.revenue! * 0.9;
  const text = words(shortOf(sampleReport(pack)));
  assertStringIncludes(
    text,
    "a year over 10 years, and fell 10.0% in fiscal 2025.",
  );
});

Deno.test("a loss with cash left over is not told how long its cash lasts (Ford)", () => {
  const pack = sampleLossmakerPack();
  const said = () => points(buildContext(sampleReport(pack))).join(" ");
  assertStringIncludes(said(), "of cash would last about");
  pack.annual.at(-1)!.free_cash_flow = 5_000_000;
  assertEquals(said().includes("would last"), false);
});

Deno.test("Short version: no value of a share, no empty box", () => {
  const html = shortOf(sampleReport(sampleLossmakerPack())), text = words(html);
  assertEquals(/DCF|worth|model|estimate/i.test(text), false, text);
  assertEquals(html.includes('class="nodata"'), false);
});

Deno.test("Short version: old, thin, empty and bank reports have no gap to show", () => {
  const reports: Array<[string, unknown]> = [
    ["bank", sampleReport(sampleBankPack())],
    ["legacy", sampleInstitutionalReport("job-1", "report-1")],
    ["sparse", sampleSparseReport("job-2", "report-2")],
    ["empty", {}],
  ];
  for (const [name, report] of reports) {
    const html = shortOf(report), text = words(html);
    assert(html.length > 0, name);
    for (
      const gap of [
        "Not disclosed",
        "n/a",
        "NaN",
        "undefined",
        "null",
        "Infinity",
        "[[ref",
      ]
    ) {
      assertEquals(text.includes(gap), false, `${name}: ${gap}`);
    }
    assertEquals(html.includes('class="nodata"'), false, name);
    assertStringIncludes(html, "Read the full Deep Dive");
  }
});

Deno.test("Short version: a company in euros shows euros and compares with no price", () => {
  const pack = sampleApplePack();
  pack.currency = "EUR";
  const html = shortOf(sampleReport(pack));
  assertStringIncludes(html, "€");
  assertEquals(html.includes("$") || html.includes("data-dd="), false);
});

Deno.test("Short version: hostile names stay text", () => {
  const html = shortOf(
    sampleReport(sampleApplePack(), {
      issuer: { name: "<img src=x onerror=alert(1)> Inc." },
    }),
  );
  assertEquals(html.includes("<img"), false);
});

Deno.test("a chart without data leaves with the words that point to it, and nothing else does", () => {
  const chapter = {
    id: "x",
    chip: "X",
    src: "",
    h2: "X",
    verdict: { lead: "Sales grew 2.5%.", body: "" },
    story: [{
      lead: "First.",
      body: `Sales grew 2.5% (${ref("a")}). The rest is in ${ref("a")}. It costs $1.5B (${ref("b")}).`,
    }],
    cards: [
      { id: "a", title: "A", html: '<div class="nodata">Not disclosed</div>' },
      { id: "b", title: "B", html: "<svg></svg>" },
    ],
    upshot: null,
  };
  const out = withoutEmptyCards(chapter);
  assertEquals(out.cards.map((x) => x.id), ["b"]);
  assertEquals(
    out.story[0].body,
    `Sales grew 2.5%. It costs $1.5B (${ref("b")}).`,
  );
  // No empty box anywhere on a page with thin data.
  for (
    const report of [
      sampleReport(sampleLossmakerPack()),
      sampleSparseReport("a", "b"),
      {},
    ]
  ) {
    const r = renderDeepDiveV2(report as never, OPTS);
    assertEquals(r.problems, []);
    assertEquals(
      r.html.replace(/<style>[\s\S]*?<\/style>/g, "").includes(
        'class="nodata"',
      ),
      false,
    );
  }
});

const quarterRow = (year: number, sales: number, profit: number) => ({
  label: `${year}-Q2`,
  fiscal_year: year,
  fiscal_quarter: 2 as const,
  period_start: `${year}-04-01`,
  period_end: `${year}-06-28`,
  filed: `${year}-07-30`,
  revenue: sales * 1e9,
  net_income: profit * 1e9,
});

Deno.test("Short version of a quarter: the quarter speaks first, and the full year says that it is the year", () => {
  const base = sampleApplePack();
  const pack = {
    ...base,
    latest_filing: { ...base.latest_filing!, period_label: "2026-Q2" },
    quarters: [quarterRow(2025, 100, 20), quarterRow(2026, 70, -3)],
  };
  const html = buildDeepDiveV2Html(sampleReport(pack), OPTS),
    text = words(sectionOf(html));
  const [quarter, year] = [
    "What changed Q2 fiscal 2026, against a year before • Sales fell 30.0% to $70.0B. • It lost $3.0B, against a profit of $20.0B a year before.",
    "The full year fiscal 2025 • Sales grew 6.4% to $416.2B.",
  ].map((one) => text.indexOf(one));
  assert(quarter >= 0 && year > quarter, text);
  assertStringIncludes(text, "Warning tests On the full year fiscal 2025");
  const slow = structuredClone(pack);
  slow.annual.at(-1)!.revenue = slow.annual.at(-2)!.revenue! * 1.005;
  assertStringIncludes(
    words(buildDeepDiveV2Html(sampleReport(slow), OPTS)),
    "Fiscal 2025: sales grew 0.5%. Our limit is growth of 1.5%.",
  );
  // What a quarter does not hold gets no tile.
  assertEquals(
    /<div class="kpis">.*?Not disclosed.*?<div class="readmode"/.test(html),
    false,
  );
});

Deno.test("Short version: every test that gives a warning says so, however many there are", () => {
  // A cut-down of everything at once: loss, cash, sales, cash from profit, shares, margin.
  const all = sampleLossmakerPack(),
    now = all.annual.at(-1)!,
    before = all.annual.at(-2)!;
  now.revenue = before.revenue! * 0.8;
  now.operating_income = -now.revenue!;
  now.net_income = before.net_income! * 2;
  now.shares_outstanding = before.shares_outstanding! * 1.7;
  // Sales that hardly move (Intel 2025), and three years of cash below zero with a good last one.
  const level = sampleApplePack();
  level.annual.at(-1)!.revenue = level.annual.at(-2)!.revenue! * 1.002;
  level.annual.slice(-3).forEach((row, i) => row.free_cash_flow = [-60e9, -60e9, 5e9][i]);
  const intel = sampleApplePack();
  for (const row of intel.annual) row.revenue = 400e9;
  intel.annual.at(-1)!.revenue = 398.4e9;
  for (const [name, pack] of Object.entries({ all, level, intel })) {
    const report = sampleReport(pack),
      on = buildContext(report).d.checks.filter((k) => k.passes === false);
    assert(on.length > 0, name);
    const text = words(shortOf(report));
    for (const k of on) {
      assert(
        /■ (Warning|Look here)/.test(
          text.split(checkResult(k)).at(-1)!.slice(0, 14),
        ),
        `${name}: ${k.key}`,
      );
    }
  }
  assertEquals(
    points(buildContext(sampleReport(intel)))[0],
    "Sales fell 0.4% to $398.4B.",
  );
});

Deno.test("Financials: no paragraph without words for an old report without shares", () => {
  for (
    const report of [
      sampleSparseReport("a", "b"),
      sampleInstitutionalReport("a", "b"),
    ]
  ) {
    for (const ch of renderDeepDiveV2(report as never, OPTS).chapters) {
      for (const para of ch.story) {
        assert(para.body.trim(), `${ch.id}: ${para.lead}`);
      }
    }
  }
});

Deno.test("Short version: cash below zero, a turn to profit, and amounts that say nothing", () => {
  const pack = sampleApplePack();
  pack.annual.slice(-3).forEach((row, i) => row.free_cash_flow = [130e9, 130e9, -5e9][i]);
  pack.annual.at(-2)!.net_income = -5e9;
  const said = points(buildContext(sampleReport(pack))).join(" ");
  assertStringIncludes(said, "Free cash flow went from $130.0B to −$5.0B.");
  assertStringIncludes(said, "against a loss of $5.0B a year before");
  const even = sampleLossmakerPack();
  Object.assign(even.annual.at(-1)!, {
    cash: 5e8,
    short_term_investments: 0,
    debt_total: 5e8,
  });
  assertEquals(
    points(buildContext(sampleReport(even))).some((x) => x.includes("$0")),
    false,
  );
});

Deno.test("Short version of a quarter: nothing to compare with, and growth too large for a percent", () => {
  const base = sampleApplePack();
  const page = (quarters: unknown[]) => {
    const pack = {
      ...base,
      latest_filing: { ...base.latest_filing!, period_label: "2026-Q2" },
      quarters,
    };
    return renderDeepDiveV2(sampleReport(pack as never), OPTS);
  };
  const out = words(
    sectionOf(
      page([{ ...quarterRow(2026, 70, 3), free_cash_flow: -35e9 }]).html,
    ),
  );
  assertStringIncludes(out, "Free cash flow was −$35.0B");
  const alone = page([quarterRow(2026, 70, -3)]),
    text = words(sectionOf(alone.html));
  assertStringIncludes(
    text,
    "What changed Q2 fiscal 2026 • Sales were $70.0B. • It lost $3.0B.",
  );
  assertStringIncludes(alone.chapters[0].cards[0].table!, "$70.0B");
  assertStringIncludes(alone.html, 'id="q-changes"');
  const huge = words(
    sectionOf(
      page([quarterRow(2025, 1, 0.001), quarterRow(2026, 70, 30)]).html,
    ),
  );
  assertStringIncludes(huge, "Sales went up from $1.0B to $70.0B.");
  assertStringIncludes(huge, "Net profit went up from $1.0M to $30.0B.");
});

Deno.test("exactly at a limit: the test gives a warning", () => {
  const pack = sampleApplePack();
  for (const row of pack.annual) row.free_cash_flow = row.net_income! * 0.8;
  assertStringIncludes(
    words(shortOf(sampleReport(pack))),
    "Over three years 80% of the profit arrived as free cash ■ Warning",
  );
});

Deno.test("a report without any year names no year, and thin reports have no paragraph without words", () => {
  const thin = sampleApplePack();
  thin.annual = thin.annual.map((r) => ({
    fiscal_year: r.fiscal_year,
    period_end: r.period_end,
    revenue: r.revenue,
  })) as never;
  for (const report of [{}, sampleReport(thin)]) {
    const r = renderDeepDiveV2(report as never, OPTS), text = words(r.html);
    assertEquals(/fiscal (-\d|0)\b/.test(text), false);
    assertEquals(text.includes("stays empty"), false);
    for (const ch of r.chapters) {
      for (const para of ch.story) {
        assert(para.body.trim(), `${ch.id}: ${para.lead}`);
      }
    }
    const fin = r.chapters.find((ch) => ch.id === "financials");
    const said = fin?.story.map((x) =>
      x.lead.split(",")[0]
    ).filter((x) => /^(First|Second|Third)$/.test(x)) ?? [];
    assertEquals(said, ["First", "Second", "Third"].slice(0, said.length));
  }
});

Deno.test("a price is set against the profit per share", () => {
  const pack = sampleApplePack();
  delete pack.annual.at(-1)!.debt_total;
  pack.price_at_filing = { value: 191, date: "2025-10-31", source: "test" };
  const html = buildDeepDiveV2Html(sampleReport(pack), OPTS);
  assertEquals(
    /<div class="pricebox[\s\S]*?class="kpis"/.exec(html)![0].includes("n/a"),
    false,
  );
  assertStringIncludes(
    html,
    '<b data-dd="pe">25.6x</b> the year\'s profit per share',
  );
});

Deno.test("a bank: nothing speaks of its cash or debt", () => {
  const pack = sampleBankPack();
  for (const row of pack.annual) row.eps_diluted = row.net_income! / 3e9;
  const r = renderDeepDiveV2(sampleReport(pack), OPTS);
  const short = words(sectionOf(r.html));
  assertEquals(/cash|debt|DCF/i.test(short), false, short);
  assertStringIncludes(short, "The tests that fit a bank");
  const ids = r.chapters.map((ch) => ch.id);
  assertEquals([ids.includes("value"), ids.includes("forecasts")], [
    true,
    false,
  ]);
  assertEquals(
    r.html.replace(/<style>[\s\S]*?<\/style>/g, "").includes('class="nodata"'),
    false,
  );
});

Deno.test("Short version: two losses that look the same are told as the same", () => {
  const pack = sampleApplePack();
  pack.annual.at(-2)!.net_income = -1_285_600_000;
  pack.annual.at(-1)!.net_income = -1_331_600_000;
  const said = points(buildContext(sampleReport(pack)));
  assertEquals(said.filter((one) => one.startsWith("It lost")), [
    "It lost $1.3B, about as much as a year before.",
  ]);
});

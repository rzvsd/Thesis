import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { buildMarketPulsePdf } from "../../exports/pulse/pdf.ts";
import { withoutFunds } from "../../reports/fund_rows.ts";
import { forReaders } from "../../reports/readable_links.ts";
import type { MarketPulseReport } from "./contracts.ts";
import { FUNDS } from "./official_funds.ts";
import { fundTape, officialIssue } from "./official_testdata.ts";
import { assertIncomingMarketPulseReport } from "./validation.ts";

const DAY = "2026-12-22";
const QUIET = {
  SPY: [728.62, 726.44, DAY],
  QQQ: [669.16, 668.9, DAY],
  GLD: [329.71, 328.4, DAY],
  USO: [142.56, 142.9, DAY],
  XLE: [61.44, 60.9, DAY],
  XLU: [43.1, 43.3, DAY],
} as const;
const LOUD = {
  ...QUIET,
  SPY: [718.42, 728.62, DAY],
  QQQ: [655.1, 669.16, DAY],
  USO: [138, 142.56, DAY],
} as const;

const issueOf = (report: MarketPulseReport) => report.editorial_issue!;
const pdfWords = (report: unknown): string =>
  [
    ...new TextDecoder().decode(buildMarketPulsePdf(report as MarketPulseReport).bytes).matchAll(
      /\((.*)\) Tj/g,
    ),
  ]
    .map((match) => match[1]).join(" ");

Deno.test("funds: a normal day is called normal, and IEX gets its credit", () => {
  const report = officialIssue({ tape: fundTape({ ...QUIET } as never) });
  assertIncomingMarketPulseReport(report);
  assertEquals(report.flags, []);
  const issue = issueOf(report);
  assertEquals(
    issue.headline,
    "A normal day for US shares and a quiet one for yields, the dollar and market stress",
  );
  assertStringIncludes(issue.lead, "The step of SPY, 0.3% up, is normal for one day. Yields, the dollar");
  assertStringIncludes(
    issue.signal_vs_noise[1].body,
    "SPY (0.3%), QQQ (0.0%), GLD (0.4%) and USO (0.2%) moved no more than on a normal day.",
  );
  assertEquals(
    issue.coverage_notes.at(-1),
    "Data provided for free by IEX. By accessing or using IEX Historical Data, you agree to the IEX Historical Data Terms of Use.",
  );
  const [spy] = report.sections.market_tape!.evidence;
  assertEquals(spy.excerpt, "SPY, 500 large US companies: $728.62, up 0.30% (22 December)");
  assertEquals(spy.url, "https://www.iex.io/legal/hist-data-terms");
  const words = pdfWords(report);
  assertStringIncludes(words, "Data provided for free by IEX.");
  assertStringIncludes(words, "https://www.iex.io/legal/hist-data-terms");
  assertStringIncludes(words, "XLU, utilities");
});

Deno.test("funds: a big step is the news, shares first and never as an index", () => {
  const issue = issueOf(officialIssue({ tape: fundTape({ ...LOUD } as never) }));
  assertEquals(issue.headline, "US shares fell, with SPY down 1.4%");
  assertEquals(issue.what_changed.slice(1).map((item) => item.body), [
    "SPY, a fund of 500 large US companies, fell 1.4% to $718.42. " +
    "QQQ, a fund of mostly large technology companies, fell 2.1%.",
    "USO, a fund that follows the oil price, fell 3.2% to $138.00.",
  ]);
  assertEquals(issue.what_changed[1].evidence.map((item) => item.excerpt.slice(0, 3)), ["SPY", "QQQ"]);
  assertEquals(/S&P|Nasdaq|Dow|Russell|undefined|NaN/.exec(JSON.stringify(issue)), null);
});

Deno.test("funds: the same closes as in the last issue are no news again", () => {
  const tape = fundTape({ ...LOUD } as never);
  const issue = issueOf(officialIssue({ tape, day: "2026-12-24", previous: officialIssue({ tape }) }));
  assertEquals(issue.headline, "No new market numbers since the last issue");
});

Deno.test("funds switched off: a stored issue is shown without a trace of them", async () => {
  for (const funds of [QUIET, LOUD]) {
    const stored = officialIssue({ tape: fundTape({ ...funds } as never) });
    const before = JSON.stringify(stored);
    const read = forReaders(() => Promise.resolve(stored));
    assertStringIncludes(JSON.stringify(await read("x")), "SPY");
    Deno.env.set("IEX_FUNDS", "off");
    try {
      const report = await read("x") as MarketPulseReport;
      assertIncomingMarketPulseReport(report);
      const text = JSON.stringify(report);
      for (const symbol of [...Object.keys(FUNDS), "XLE", "XLU", "IEX", "iex", "US shares"]) {
        assert(!new RegExp(`\\b${symbol}\\b`).test(text), symbol);
      }
      assertEquals(report.market_tape!.indices, []);
      assertEquals(report.market_tape!.cross_asset.map((move) => move.instrument_id), [
        "DGS10",
        "DGS2",
        "DTWEXBGS",
        "OFRFSI",
      ]);
      assertStringIncludes(
        report.market_tape!.summary,
        "The 10-year US government yield is 5.02%, unchanged;",
      );
      assertEquals(issueOf(report).headline, "The official numbers of the day");
      assert(!pdfWords(report).includes("SPY"));
    } finally {
      Deno.env.delete("IEX_FUNDS");
    }
    assertEquals(JSON.stringify(stored), before, "what is stored must not change");
  }
});

Deno.test("funds switched off: other reports are left alone", () => {
  const plain = officialIssue();
  assertEquals(withoutFunds(plain), plain);
  const deepDive = { sections: { a: { body: "The company trades with USO partners. IEX lists it." } } };
  assertEquals(withoutFunds(deepDive), deepDive);
  assertEquals(withoutFunds(undefined), undefined);
});

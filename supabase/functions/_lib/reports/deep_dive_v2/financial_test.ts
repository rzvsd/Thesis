// A bank gets no score, test or value that was made for a shop, and the page says why (finding 07, DECISIONS D34).
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import type { FactPack } from "./fact_pack.ts";
import { derive } from "./derive.ts";
import { buildChapters, buildContext, renderDeepDiveV2 } from "./render.ts";
import { sampleApplePack, sampleBankPack, sampleReport } from "./testdata_pack.ts";

const wordsOf = (pack: FactPack) => {
  const { html, problems } = renderDeepDiveV2(sampleReport(pack), { downloadUrl: "https://example.com/app" });
  assertEquals(problems, []);
  return html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
};
// As the real ones come: no debt, no equipment, a loss of cash in one year and none in the next (JPMorgan, Goldman Sachs).
const thinBank = () => {
  const pack = sampleBankPack();
  pack.annual = pack.annual.map((row, i) => {
    const thin = { ...row, eps_diluted: 4 + i, free_cash_flow: i % 2 ? -20e9 : undefined };
    delete thin.debt_total;
    delete thin.capex;
    return thin;
  });
  return pack;
};

Deno.test("a bank: no score for debt, no cash test, no model and no price range", () => {
  for (const pack of [sampleBankPack(), thinBank()]) {
    const { d } = buildContext(sampleReport(pack));
    assertEquals(d.financial, "bank");
    assertEquals(d.scorecard.map((row) => row.key), ["profitability", "growth"]);
    assertEquals([d.dcf, d.belowZero, d.runway], [null, null, null]);
    assertEquals(d.checks.map((check) => check.passes === null), [false, false, true, false]);
    assertEquals([...d.debt, ...d.fcf, ...d.cash, ...d.netCash].every((v) => v === null), true);
  }
});

Deno.test("a bank: the reason stands where it matters, and nothing says that a figure is missing", () => {
  // The last one reports in yen, so its share price is not compared (Orix).
  for (const pack of [sampleBankPack(), thinBank(), { ...thinBank(), currency: "JPY" }]) {
    const text = wordsOf(pack);
    assertStringIncludes(text, "It gets no score for debt and no value per share here");
    assertStringIncludes(text, "A bank takes in money and lends it out as its daily work");
    for (
      const wrong of [
        /net debt/i,
        /net cash/i,
        /years of (fiscal \d+ )?free cash flow/i,
        /(cash|debt|balance sheet)[^.]{0,40}not (both |fully )?on record/i,
        /Not reported for fiscal \d+:[^.]*(debt|cash|capital spending)/i,
        /model range of/i,
        /base (value|case)/i,
        /free cash flow, 3-year/i,
        /Forecasts chapter/,
      ]
    ) assertEquals(wrong.exec(text)?.[0], undefined, String(wrong));
  }
  const ids = buildChapters(buildContext(sampleReport(thinBank()))).flatMap((ch) =>
    ch.cards.map((card) => card.id)
  );
  for (const gone of ["fin-fcf", "fin-cash", "own-five", "val-range", "fc-fan", "fc-heat"]) {
    assertEquals(ids.includes(gone), false, gone);
  }
});

Deno.test("an ordinary company keeps every chapter and figure, also a health plan (UnitedHealth)", () => {
  const plan = { ...sampleApplePack(), sic: "6324" };
  assertEquals(
    derive(plan.annual, plan.splits),
    buildContext(sampleReport(plan)).d,
  );
  assertEquals(buildChapters(buildContext(sampleReport(plan))).some((ch) => ch.id === "forecasts"), true);
});

Deno.test("a bank: the count of the tests reads as one sentence each", () => {
  const one = sampleBankPack();
  one.annual = one.annual.slice(-1);
  assertEquals(/and [^.]*cannot be checked and/.exec(wordsOf(one))?.[0], undefined);
  assertEquals(/and [^.]*cannot be checked and/.exec(wordsOf(sampleBankPack()))?.[0], undefined);
});

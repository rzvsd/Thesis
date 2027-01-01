import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import {
  bigQuestion,
  checkStatus,
  checkText,
  dateText,
  monthOf,
  payoutText,
  shareSeries,
  shortName,
  tightest,
  tightestSentence,
} from "./story.ts";
import { buildContext } from "./render.ts";
import { sampleApplePack, sampleLossmakerPack, sampleReport } from "./testdata_pack.ts";
import type { Check } from "./derive.ts";

Deno.test("small text helpers", () => {
  assertEquals(shortName("Apple Inc."), "Apple");
  assertEquals(shortName("Example Bank Corp"), "Example Bank");
  assertEquals(shortName("Inc."), "Inc.");
  assertEquals(shortName("NEWS CORP"), "News Corp");
  // As the SEC writes them.
  const names: Array<[string, string, string]> = [
    ["CZNC", "CITIZENS\u00a0& NORTHERN CORP", "Citizens & Northern"],
    ["JPM", "Jpmorgan Chase & Co", "JPMorgan"],
    ["WFC", "WELLS FARGO & COMPANY/MN", "Wells Fargo"],
    ["TM", "TOYOTA MOTOR CORP/", "Toyota Motor"],
    ["PGR", "PROGRESSIVE CORP/OH/", "Progressive"],
    ["COST", "COSTCO WHOLESALE CORP /NEW", "Costco Wholesale"],
    ["NVO", "NOVO NORDISK A S", "Novo Nordisk"],
    ["MCD", "MCDONALDS CORP", "McDonald's"],
    ["GOOGL", "Alphabet Inc.", "Alphabet"],
  ];
  for (const [ticker, name, short] of names) assertEquals(shortName(name, ticker), short);
  assertEquals(dateText("2025-10-31"), "31 Oct 2025");
  assertEquals(dateText("junk"), "");
  assertEquals(monthOf("0927"), "September");
  assertEquals(monthOf(null), null);
  assertEquals(payoutText(1), "about all of the cash it made");
  assertStringIncludes(
    payoutText(1.2),
    "120% of the cash it made",
  );
  assertStringIncludes(payoutText(0.5), "50% of the cash it made");
  // Lithia Motors: half a million of free cash flow in five years, and "508,660% of the cash it made".
  assertEquals(payoutText(5086.6), "more than ten times the cash it made");
  assertStringIncludes(payoutText(9.5), "950% of the cash it made");
  assertEquals(shareSeries([15e9]).unit, "shares_b");
  assertEquals(shareSeries([48e6]).values, [48]);
  assertEquals(shareSeries([48e6]).text(48e6), "48.0M");
});

Deno.test("a test in words: what happened, then a limit that reads the right way round", () => {
  const sales = (current: number, threshold: number): Check => ({
    key: "revenue_growth",
    label: "",
    current,
    threshold,
    unit: "pct",
    direction: "above",
    passes: current > threshold,
    why: "",
  });
  for (
    const [current, threshold, says] of [
      [6.4, 2.1, "Sales grew 6.4%. Growth of 2.1% or less would be a warning."],
      [2.8, 4.7, "Sales grew 2.8%. Our limit is growth of 4.7%."],
      // Real cases: Tesla 2025 ("Our limit is 11%" read as if a fall of 2.9% were inside it) and Charter 2025.
      [-2.9, 11, "Sales fell 2.9%. Our limit is growth of 11%."],
      [-0.6, 0, "Sales fell 0.6%. Any fall is a warning."],
      [3, 0, "Sales grew 3.0%. Any fall would be a warning."],
      [-1, -3, "Sales fell 1.0%. A fall of 3% or more would be a warning."],
      [-5, -3, "Sales fell 5.0%. Our limit is a fall of 3%."],
    ] as const
  ) assertEquals(checkText(sales(current, threshold)), says);
  const shares = { ...sales(-2.2, 1), key: "share_count", direction: "below", passes: true } as Check;
  assertEquals(checkText(shares), "Share count fell 2.2%. A rise of 1% or more would be a warning.");
  assertEquals(
    checkText({ ...shares, current: 5.9, passes: false }),
    "Share count rose 5.9%. Our limit is a rise of 1%.",
  );
  // Close to the limit: enough decimals to see on which side of it.
  assertEquals(
    checkText({ ...shares, current: 0.97, passes: true }),
    "Share count rose 0.97%. A rise of 1% or more would be a warning.",
  );
  assertEquals(checkText(sales(2.12, 2.13)), "Sales grew 2.12%. Our limit is growth of 2.13%.");
  const cash = { ...sales(79.6, 80), key: "fcf_conversion" } as Check;
  assertEquals(
    checkText(cash),
    "Over three years 79.6% of the profit arrived as free cash. Our limit is 80% of the profit.",
  );
  assertEquals(
    checkText({ ...cash, current: 111, passes: true }).startsWith("Over three years 111% of"),
    true,
  );
});

Deno.test("checkStatus and tightest", () => {
  const base: Check = {
    key: "op_margin",
    label: "Operating margin stays above 10.0%",
    current: 11,
    threshold: 10,
    unit: "pct",
    direction: "above",
    passes: true,
    why: "",
  };
  assertEquals(checkStatus(base), "watch");
  assertEquals(checkStatus({ ...base, current: 20 }), "ok");
  assertEquals(checkStatus({ ...base, current: 5, passes: false }), "bad");
  assertEquals(checkStatus({ ...base, current: null, passes: null }), "none");
  const c = buildContext(sampleReport(sampleApplePack()));
  // One that does not hold comes first.
  const broken = c.d.checks.map((k) => k.key === "op_margin" ? { ...k, current: 5, passes: false } : k);
  assertEquals(tightest({ ...c.d, checks: broken })?.key, "op_margin");
  // Among those that hold, the closest to its line.
  const holding = { ...c.d, checks: c.d.checks.filter((check) => check.passes) };
  assertEquals(tightest(holding)?.key, "share_count");
  // The share-count line is 1%, so its Watch band is half a point.
  assertEquals(
    checkStatus({ ...base, key: "share_count", current: 0, threshold: 1, direction: "below" }),
    "ok",
  );
  assertEquals(
    checkStatus({ ...base, key: "share_count", current: 0.7, threshold: 1, direction: "below" }),
    "watch",
  );
  assertStringIncludes(tightestSentence(c), "in the Risks chapter");
  assertEquals(tightestSentence(c, true).includes("Risks chapter"), false);
});

Deno.test("the big question follows the data", () => {
  const apple = buildContext(sampleReport(sampleApplePack()));
  assertStringIncludes(bigQuestion(apple), "grew 6.4% in fiscal 2025, about as in a usual year");
  const loss = buildContext(sampleReport(sampleLossmakerPack()));
  assertStringIncludes(bigQuestion(loss), "Example Loss Co <Sample> lost $17.0M in fiscal 2025");
});

Deno.test("a warning of a test comes with the cause the report names (Sunbelt, 2026)", () => {
  const c = buildContext(sampleReport(sampleApplePack()));
  const quote = "In addition, the Company incurred $134 million of non-recurring costs.";
  const warns = (key: "op_margin" | "fcf_conversion") => ({
    ...c,
    f: { ...c.f, reasons: [{ of: "margin" as const, span: "year" as const, quote }] },
    d: { ...c.d, checks: c.d.checks.map((one) => ({ ...one, passes: one.key === key ? false : true })) },
  });
  assertStringIncludes(tightestSentence(warns("op_margin")), `gives a warning: `);
  assertStringIncludes(tightestSentence(warns("op_margin")), ` The company says: "${quote}"`);
  // The cash test is about three years: a sentence about one year does not explain it.
  assertEquals(tightestSentence(warns("fcf_conversion")).includes("The company says"), false);
  // No warning, no cause to name.
  assertEquals(tightestSentence({ ...c, f: warns("op_margin").f }).includes("The company says"), false);
});

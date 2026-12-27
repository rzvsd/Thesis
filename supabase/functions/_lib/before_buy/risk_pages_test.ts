import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { newParagraphs, riskPages } from "./risk_pages.ts";

const FIRE =
  "A fire in our only factory in Ohio would stop production of chairs for many months and customers would buy elsewhere instead.";
const TARIFFS =
  "New import duties on wood announced during the summer raise what every chair costs us, and competitors with local forests avoid them.";
const long = (paragraph: string) => Array(40).fill(paragraph).join("\n");
const report = (body: string) =>
  `Table of contents\nItem 1A. Risk Factors 12\nItem 1B. Unresolved Staff Comments 30\nItem 1. Business\nWe sell chairs.\nItem 1A. Risk Factors\n${body}\nItem 1B. Unresolved Staff Comments\nNone.\nItem 2. Properties`;

Deno.test("risk pages: the real part, not the line in the table of contents", () => {
  const pages = riskPages(report(long(FIRE)), "10-K")!;
  assertStringIncludes(pages, FIRE);
  assertEquals(pages.includes("Unresolved"), false);
});

Deno.test("risk pages: nothing when the part is short, has no end, or the form has none", () => {
  assertEquals(riskPages(report("See our annual report."), "10-K"), null);
  assertEquals(riskPages(`Item 1A. Risk Factors\n${long(FIRE)}`, "10-K"), null);
  assertEquals(riskPages(report(long(FIRE)), "40-F"), null);
});

Deno.test("risk pages: a new paragraph is found, a changed word is not new", () => {
  const before = `${FIRE}\nShort line.`;
  assertEquals(newParagraphs(`${FIRE.replace("many", "several")}\n${TARIFFS}\nAnother short line.`, before), [
    TARIFFS,
  ]);
  assertEquals(newParagraphs(FIRE, before), []);
});

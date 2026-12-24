import assert from "node:assert/strict";
import test from "node:test";

import { findFigures, unknownFigures, withoutUnknownFigures } from "../../src/section-sources/figures";

const SOURCE = [
  "- Revenue: $102.47 billion, against $94.93 billion (up 7.9%)",
  "- Gross margin: 47.2% of revenue, against 46.2% (up 1.0 percentage points)",
  "- Current assets divided by current liabilities: 0.89",
  "(dollars in millions) Services 28,750 15 %"
].join("\n");

const wrong = (text: string) => unknownFigures(text, SOURCE).map((figure) => figure.raw);

test("figures copied or rounded from the source pass", () => {
  assert.deepEqual(wrong("Revenue was $102.47 billion, up 7.9% from $94.9 billion."), []);
  assert.deepEqual(wrong("Revenue rose about 8 percent to $102 billion ($102,470 million)."), []);
  assert.deepEqual(wrong("The gross margin of 47.2% rose by 1 percentage point, or 100 basis points."), []);
  assert.deepEqual(wrong("The ratio is 0.89, so below 1."), []);
  assert.deepEqual(wrong("Services brought in $28.75 billion (15%)."), []);
});

test("figures from memory do not pass", () => {
  assert.deepEqual(wrong("Revenue was $94.9 billion, up 6.1%."), ["6.1%"]);
  assert.deepEqual(wrong("Net income of $27.5B and 2,300 new stores."), ["$27.5B", "2,300"]);
  assert.deepEqual(wrong("The ratio is 1.07."), ["1.07"]);
  // The same number with another unit is another figure.
  assert.deepEqual(wrong("Margin fell to 0.89%."), ["0.89%"]);
  assert.deepEqual(wrong("Revenue was $102.47 million."), ["$102.47 million"]);
});

test("a loss in the source is not a profit in the text", () => {
  const loss = [
    "- Net income: -$310.0 million",
    "- Net margin: -17.2% of revenue",
    "- Revenue: $1.80 billion (down 3.2%)",
    "(in millions) Other income (45) (12)%"
  ].join("\n");
  const bad = (text: string) => unknownFigures(text, loss).map((figure) => figure.raw);
  assert.deepEqual(bad("Net income was $310.0 million; net margin was 17.2%."), ["$310.0 million", "17.2%"]);
  assert.deepEqual(bad("Net income fell to $310 million."), ["$310 million"]);
  assert.deepEqual(bad("It made a net loss of $310.0 million. The net margin was -17.2%."), []);
  assert.deepEqual(bad("Revenue changed by -3.2% (to $1.8 billion)."), []);
  assert.deepEqual(bad("Revenue was -$1.80 billion."), ["-$1.80 billion"]);
  assert.deepEqual(bad("Other income fell 12% to a loss of $45 million."), []);
  assert.deepEqual(bad("Other income of $45 million grew 12%."), ["$45 million", "12%"]);
});

test("dates, years, form names and small counts are not figures to check", () => {
  assert.deepEqual(
    wrong("On 30 October 2026 the 10-K for fiscal 2026 (Q4, 52 weeks) named 3 products, the iPhone 17 and item 7A; see the 8-K of October 2, 2026."),
    []
  );
});

test("units are read next to the number", () => {
  const [a, b, c, d] = findFigures("EUR 22.00 billion, 120 bps, $3.5B and 14 the").map((f) => [f.kind, f.value]);
  assert.deepEqual([a, b, c, d], [["plain", 22e9], ["percent", 1.2], ["plain", 3.5e9], ["plain", 14]]);
});

test("only the sentence or the bullet with the wrong figure is cut", () => {
  assert.equal(
    withoutUnknownFigures("Revenue was $102.47 billion. Net income was $27.5 billion. The U.S. was strong.", SOURCE),
    "Revenue was $102.47 billion. The U.S. was strong."
  );
  assert.equal(
    withoutUnknownFigures("Overview:\n- Revenue rose 7.9%.\n- Apple Inc. earned $99 billion.\n\n- Margins rose.", SOURCE),
    "Overview:\n- Revenue rose 7.9%.\n\n- Margins rose."
  );
});

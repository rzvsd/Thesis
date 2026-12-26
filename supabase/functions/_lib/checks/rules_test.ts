import { assertEquals } from "jsr:@std/assert@1.0.13";
import { assertNewWords } from "../testing/old_words.ts";
import { evaluate, parseChecks } from "./rules.ts";
import { check, figuresOf } from "./testing.ts";
import { checksAlert } from "./words.ts";

const now = figuresOf("2026-09-30", "2026-10-28", {
  operating_margin: [38.2, 41],
  gross_margin: [40, 39],
  sales_growth: [3.1, 2],
  free_cash_flow: [-1250, 900],
});
const statusOf = (...checks: Parameters<typeof check>[]) =>
  evaluate(checks.map((c) => check(...c)), now).map((c) => c.status);

Deno.test("checks: above, below, right on the limit, and a number that is not there", () => {
  assertEquals(
    statusOf(["operating_margin", "above", 38.1], ["operating_margin", "above", 38.3], [
      "operating_margin",
      "below",
      38.3,
    ], ["operating_margin", "below", 38.1]),
    ["holds", "broken", "holds", "broken"],
  );
  assertEquals(statusOf(["gross_margin", "above", 40], ["gross_margin", "below", 40]), ["holds", "holds"]);
  assertEquals(statusOf(["net_margin", "above", -1000], ["net_margin", "below", 1000]), [
    "not_reported",
    "not_reported",
  ]);
  // No figures at all: nothing is broken either.
  assertEquals(evaluate([check("net_margin", "above", 1)], null)[0], {
    id: "net_margin",
    metric: "net_margin",
    direction: "above",
    limit: 1,
    status: "not_reported",
    value: null,
    period_end: null,
    basis: null,
    previous_value: null,
    previous_period_end: null,
  });
});

Deno.test("checks: a list is taken whole or not at all, and only ids the person has are kept", () => {
  const ok = { metric: "net_margin", direction: "above", limit: 10 };
  const saved = [check("net_margin", "above", 5, "mine")];
  let n = 0;
  const parse = (raw: unknown) => parseChecks(raw, saved, () => `new${++n}`);
  assertEquals(
    parse([{ ...ok, id: "mine" }, { ...ok, direction: "below", id: "mine" }, {
      ...ok,
      metric: "gross_margin",
      id: "somebody's",
    }]),
    [
      { ...ok, id: "mine" },
      { ...ok, direction: "below", id: "new1" },
      { ...ok, metric: "gross_margin", id: "new2" },
    ] as never,
  );
  assertEquals(parse([]), []);
  const bad: unknown[] = [
    undefined,
    "x",
    [null],
    [ok, ok],
    [{ ...ok, metric: "price" }],
    [{ ...ok, direction: "over" }],
    [{ ...ok, limit: "10" }],
    [{ ...ok, limit: NaN }],
    [{ ...ok, limit: 1000.1 }],
    [{ ...ok, limit: -1001 }],
    [{ ...ok, metric: "free_cash_flow", limit: 10_000_000_001 }],
    Array.from({ length: 6 }, () => ok),
  ];
  for (const raw of bad) assertEquals(typeof parse(raw), "string", JSON.stringify(raw));
  assertEquals(Array.isArray(parse([{ ...ok, metric: "free_cash_flow", limit: -10_000_000 }])), true);
});

Deno.test("alert text: how many hold, and the first that no longer does with its number", () => {
  const say = (...checks: Parameters<typeof check>[]) => {
    const { title, body } = checksAlert("MSFT", evaluate(checks.map((c) => check(...c)), now), "USD");
    assertNewWords([title, body], "the alert about checks");
    return [title, body];
  };
  const margin = ["operating_margin", "above", 40] as const;
  const gross = ["gross_margin", "above", 40] as const;
  // Sales growth was under 5% before too, so the margin is the news.
  assertEquals(say(["sales_growth", "above", 5], [...margin], [...gross]), [
    "MSFT: 1 of your 3 checks holds",
    "Operating margin was 38.2%, below your 40%.",
  ]);
  assertEquals(
    say([...margin], [...gross], ["sales_growth", "above", 1])[0],
    "MSFT: 2 of your 3 checks hold",
  );
  assertEquals(say([...gross], ["sales_growth", "above", 1]), [
    "MSFT: both of your checks hold",
    "Gross margin was 40%, right on your 40%.",
  ]);
  assertEquals(say(["free_cash_flow", "above", 5000]), [
    "MSFT: your check does not hold",
    "Free cash flow was -$1.25 billion, below your $5 billion.",
  ]);
  // A number that is not there is never called broken.
  assertEquals(say([...gross], ["net_margin", "above", 5]), [
    "MSFT: 1 of your 2 checks holds",
    "Profit margin is not reported this time.",
  ]);
  assertEquals(say(["net_margin", "above", 5])[0], "MSFT: your check has no number this time");
  // One does not hold and one has no number: that is not "none".
  assertEquals(
    say([...margin], ["net_margin", "above", 5])[0],
    "MSFT: 1 of your 2 checks does not hold",
  );
});

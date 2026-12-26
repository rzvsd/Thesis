import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { plainProblem, quoteStands, strangeNumbers, strangeSizes, wrongWay } from "./check.ts";
import { weekOf, weeksFrom } from "./week.ts";

const good = {
  headline: "Apple keeps 28 cents of every dollar it sells.",
  text: "In 2022 it kept 25 cents. The rest pays for making the products, for people, shops and taxes.",
  figure: "28¢",
};

Deno.test("a plain story passes, and each broken rule is named", () => {
  assertEquals(plainProblem(good), null);
  const refused = (change: Partial<typeof good>) => plainProblem({ ...good, ...change }) ?? "";
  assert(refused({ headline: "x".repeat(91) + "." }).includes("90"));
  assert(refused({ text: "Too short." }).includes("40"));
  assert(refused({ text: good.text + " You should buy the stock." }).includes("advice"));
  assert(refused({ text: good.text + " Net income rose too." }).includes("everyday"));
  assert(refused({ text: good.text + " Wow!" }).includes("Plain"));
  assert(refused({ headline: "Apple \u2014 the money machine." }).includes("Plain"));
  assert(refused({ figure: "123456789012345" }).includes("14"));
});

Deno.test("numbers and sizes that the source does not have are found", () => {
  const source = "Sales in 2026: $478.8 billion. It kept 28 cents.";
  assertEquals(strangeNumbers("In 2026 it sold $478.8 billion and kept 28 cents.", source), []);
  assertEquals(strangeNumbers("It sold $479 billion in 2025.", source), ["479", "2025"]);
  assertEquals(strangeSizes("Its sales doubled to the highest ever.", source), [
    "doubled",
    "highest",
    "ever",
  ]);
  assertEquals(strangeSizes("The highest profit.", "the highest yearly profit"), []);
});

Deno.test("a change told the wrong way round is found", () => {
  assert(wrongWay("Its sales fell to $5 billion.", "up"));
  assert(!wrongWay("Its sales rose to $5 billion.", "up"));
  assert(!wrongWay("They fell first, then grew.", "up"));
  assert(!wrongWay("Its sales fell.", null));
});

Deno.test("a quote must stand in the report, whatever the quotes and spaces look like", () => {
  const report =
    "Services net sales increased during 2026 due to higher net sales from the App Store’s  partners.";
  assert(
    quoteStands(
      "Services net sales increased during 2026 due to higher net sales from the App Store's partners.",
      report,
    ),
  );
  assert(
    !quoteStands(
      "Services net sales decreased during 2026 due to higher net sales from the App Store.",
      report,
    ),
  );
  assert(!quoteStands("Services", report));
});

Deno.test("a week is named after its Sunday", () => {
  assertEquals(weekOf(new Date("2026-12-26T23:59:00Z")), "2026-12-20");
  assertEquals(weekOf(new Date("2026-12-27T00:00:00Z")), "2026-12-27");
  assertEquals(weeksFrom("2026-12-27", 1), "2027-01-03");
  assertEquals(weeksFrom("2026-12-27", -3), "2026-12-06");
});

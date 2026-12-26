import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { aroundQuote, plainProblem, strangeNumbers, strangeSizes, wayOfText, wrongWay } from "./check.ts";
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
  assert(refused({ figure: "Buy now" }).includes("number"));
});

Deno.test("numbers and sizes that the source does not have are found", () => {
  const source = "Sales in 2026: $478.8 billion. It kept 28 cents.";
  assertEquals(strangeNumbers("In 2026 it sold $478.8 billion and kept 28 cents.", source), []);
  assertEquals(strangeNumbers("It sold $479 billion in 2025.", source), ["479 billion", "2025"]);
  assertEquals(strangeSizes("Its sales doubled to the highest ever.", source), [
    "doubled",
    "highest",
    "ever",
  ]);
  assertEquals(strangeNumbers("It sold $478.8 million.", source), ["478.8 million"]);
  assertEquals(strangeNumbers("$478.8B and 28¢", source), []);
  assertEquals(strangeSizes("A record summer, five times.", "it recorded sales every day"), [
    "record",
    "five",
  ]);
  assertEquals(strangeSizes("The highest profit.", "the highest yearly profit"), []);
});

Deno.test("a change told the wrong way round is found, in the headline alone too", () => {
  assert(wrongWay("Its sales fell.", "It sold for $5 billion.", "up"));
  assert(wrongWay("Apple keeps less of every dollar.", "So more goes to costs.", "up"));
  assert(wrongWay("Sales in one year.", "In 2024 its sales grew.", "down"));
  assert(!wrongWay("Its sales rose.", "They fell first.", "up"));
  assert(!wrongWay("Its sales fell.", "", null));
  assertEquals([wayOfText("Sales declined."), wayOfText("Sales rose."), wayOfText("Up and down.")], [
    "down",
    "up",
    null,
  ]);
});

Deno.test("a quote must be a whole sentence of the report", () => {
  const report =
    "One.\nWe do not expect that our new factory in Texas will open before the year 2027. It is big.\n" +
    "Sales increased due to higher sales from the App Store\u2019s  partners in 2026.\nFar away.\nFarther away.";
  assertEquals(aroundQuote("our new factory in Texas will open before the year 2027.", report), null);
  assertEquals(aroundQuote("Sales increased", report), null);
  const around = aroundQuote(
    "Sales increased due to higher sales from the App Store's partners in 2026.",
    report,
  )!;
  assert(around.includes("Texas") && around.includes("Far away") && !around.includes("Farther"));
});

Deno.test("a week is named after its Sunday", () => {
  assertEquals(weekOf(new Date("2026-12-26T23:59:00Z")), "2026-12-20");
  assertEquals(weekOf(new Date("2026-12-27T00:00:00Z")), "2026-12-27");
  assertEquals(weeksFrom("2026-12-27", 1), "2027-01-03");
  assertEquals(weeksFrom("2026-12-27", -3), "2026-12-06");
});

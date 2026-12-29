import { assertEquals } from "jsr:@std/assert@1.0.13";
import { EXAM } from "./companies.ts";
import { amounts, eventSentences } from "./print.ts";

Deno.test("the exam has 60 different companies", () => {
  assertEquals(new Set(EXAM).size, 60);
});

Deno.test("amounts are read in millions", () => {
  assertEquals(amounts("We paid $6.0 billion and $1,250 million, not $5."), [6000, 1250]);
});

Deno.test("only sentences about an event with a large amount are printed, each amount once", () => {
  const text = [
    "During 2024, the Company made a payment of $6.0 billion as a deposit in its tax litigation with the government. It rained.",
    "The deposit of $6.0 billion was paid in the third quarter of the year in the tax litigation with the government.",
    "A settlement of $3 million was paid in the third quarter of the year, which is a small amount for the company.",
  ].join("\n");
  assertEquals(eventSentences(text, 400).length, 1);
});

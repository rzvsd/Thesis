// What a company sells and what it hangs on, read by an AI from the first part of its yearly report. As with the events
// (events.ts) the AI only points: each point stands on a sentence that fixed code finds in the report.
import { type Ask, jsonIn } from "./events.ts";
import { findQuote, withoutRisks } from "./paragraphs.ts";

export interface Point {
  /** In plain words, written by the AI. Every number in it stands in the sentence. */
  words: string;
  /** The report's own sentence. */
  quote: string;
}

export interface Business {
  /** The things it sells, the largest first. */
  sells: Point[];
  /** Who pays for them. */
  customers: Point[];
  /** What a large part of the sales hangs on: one customer, one product, a patent that ends, a permit. */
  hangs_on: Point[];
  /** It has a finance business of its own that lends to the buyers of its products (Ford Credit): much of its debt then
   *  pays for those loans. Absent for all others. */
  lends?: Point;
}

const MAX_CHARS = 45_000;
const MIN_CHARS = 1_500;
const MOST = { sells: 4, customers: 2, hangs_on: 3 } as const;
const MAX_WORDS = 160;

const PART = /^(?:part\s+i\s*[.,-]?\s*)?/.source;
const START = new RegExp(
  `${PART}items?\\s*1\\s*(?:and\\s*2\\s*)?[.:-]?\\s*(?:description\\s+of\\s+)?(?:our\\s+)?business`,
  "gim",
);
const END = new RegExp(`${PART}item\\s*(?:1a|1b|1c|2|3)\\s*[.:-]`, "gim");

/** "Item 1. Business" of a yearly report. The table of contents names it too: the longest part is the real one. */
export function businessPart(text: string): string | undefined {
  const ends = [...text.matchAll(END)].map((one) => one.index);
  let best = "";
  for (const { index } of text.matchAll(START)) {
    const end = ends.find((one) => one > index);
    if (end !== undefined && end - index > best.length) best = text.slice(index, end);
  }
  // General Electric and Intel give their report an order of their own: what they do still comes first.
  const part = best.length >= MIN_CHARS ? best : withoutRisks(text).slice(0, 1.5 * MAX_CHARS);
  return part.length >= MIN_CHARS ? part.slice(0, best === part ? MAX_CHARS : 1.5 * MAX_CHARS) : undefined;
}

export function businessPrompt(company: string, part: string): string {
  return `Below is how ${company} describes its business in its yearly report. Tell a person who knows nothing about it:
"sells": what it sells, at most ${MOST.sells}, the most important first.
"customers": who pays for it, at most ${MOST.customers}.
"hangs_on": only if the text says so with a fact: one customer, product, country, permit or patent that a large part of
its sales hangs on, at most ${MOST.hangs_on}. Not general worries such as competition or the economy.
"lends": only if the company itself owns a finance business that gives loans or leases to the buyers of its products, as
Ford does with Ford Credit: at most 1. Not if a bank or another company gives them, and not for a bank itself.

For each point: "words": one short plain sentence, no praise, no advice, no difficult words, numbers only if they stand in
the quoted sentence; "quote": the sentence it comes from, copied letter by letter from the text.

Answer with JSON only:
{"sells":[{"words":"","quote":""}],"customers":[{"words":"","quote":""}],"hangs_on":[],"lends":[]}

TEXT
${part}`;
}

const LENDS = /\b(?:financ|loan|lend|leas|credit)/i;

/** Words that sell or advise. The report is full of them; a Deep Dive says what is. */
const PRAISE =
  /\b(leading|leader|best|world-class|innovative|premier|strong|unique|superior|trusted|iconic|cutting-edge|should|buy|invest in|undervalued|overvalued|attractive)\b/i;

function pointsIn(value: unknown, part: string, most: number): Point[] {
  const out: Point[] = [];
  for (const raw of Array.isArray(value) ? value : []) {
    const said = typeof raw?.words === "string" ? raw.words.replace(/\s+/g, " ").trim() : "";
    const place = typeof raw?.quote === "string" ? findQuote(part, raw.quote) : undefined;
    if (!said || !place || said.length > MAX_WORDS || PRAISE.test(said)) continue;
    const numbers: string[] = said.match(/\d[\d.,]*/g) ?? [];
    if (numbers.some((one) => !place.words.includes(one.replace(/[.,]$/, "")))) continue;
    out.push({ words: said, quote: place.words });
  }
  return out.slice(0, most);
}

/** Null when there is no such part, no answer, or nothing in it that says what the company sells. */
export async function readBusiness(company: string, text: string, ask: Ask): Promise<Business | null> {
  const part = businessPart(text);
  if (!part) return null;
  const read = jsonIn(await ask(businessPrompt(company, part)));
  if (!read) return null;
  const sells = pointsIn(read.sells, part, MOST.sells);
  if (sells.length === 0) return null;
  const lends = pointsIn(read.lends, part, 1).find((one) => LENDS.test(one.quote));
  return {
    sells,
    customers: pointsIn(read.customers, part, MOST.customers),
    hangs_on: pointsIn(read.hangs_on, part, MOST.hangs_on),
    ...(lends ? { lends } : {}),
  };
}

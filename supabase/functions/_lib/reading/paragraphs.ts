// Picks from a yearly report the paragraphs an AI has to read. Fixed rules, so nothing depends on a model's patience:
// every paragraph with an amount that matters, and the one before it, which often says what it is about.
import { amountsIn, unitOf } from "./amounts.ts";

/** Longer than this is a table without line ends; a sentence cannot be quoted from it. */
const MAX_PARAGRAPH = 6_000;
const MIN_WORDS = 8;

const RISKS = /^(?:part\s+i\s*[.,-]?\s*)?item\s*1a\s*[.:-]?\s*risk\s+factors/gim;
const AFTER_RISKS = /^(?:part\s+i\s*[.,-]?\s*)?item\s*(?:1b|1c|2)\s*[.:-]/gim;

/** The report without its risk factors: they tell what could happen, not what did. */
export function withoutRisks(text: string): string {
  const ends = [...text.matchAll(AFTER_RISKS)].map((one) => one.index);
  let from = 0;
  let to = 0;
  // The table of contents names the same headings: the longest such part is the real one.
  for (const { index } of text.matchAll(RISKS)) {
    const end = ends.find((one) => one > index);
    if (end !== undefined && end - index > to - from) [from, to] = [index, end];
  }
  return to - from > 2_000 ? text.slice(0, from) + text.slice(to) : text;
}

const isProse = (line: string) => line.split(" ").length >= MIN_WORDS && line.length <= MAX_PARAGRAPH;

/** Paragraphs with an amount of at least `floor`, each with the one before it, in the report's order. */
export function paragraphsAbove(text: string, floor: number): string[] {
  const lines = withoutRisks(text).split("\n");
  const unit = unitOf(text);
  const kept = new Set<number>();
  const seen = new Set<string>();
  lines.forEach((line, i) => {
    if (!isProse(line) || seen.has(line)) return;
    if (!amountsIn(line, unit).some((one) => one.value >= floor)) return;
    seen.add(line);
    if (i > 0 && lines[i - 1]!.length <= MAX_PARAGRAPH) kept.add(i - 1);
    kept.add(i);
  });
  return [...kept].sort((a, b) => a - b).map((i) => lines[i]!);
}

/** The paragraphs in parts of at most `size` characters, so that each is read with care. */
export function inParts(paragraphs: string[], size: number): string[] {
  const parts: string[] = [];
  let part = "";
  for (const one of paragraphs) {
    if (part && part.length + one.length + 1 > size) {
      parts.push(part);
      part = "";
    }
    part += (part ? "\n" : "") + one;
  }
  if (part) parts.push(part);
  return parts;
}

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Where a quoted sentence stands in the report: the report's own words, never the AI's. Spaces and signs may differ. */
export function findQuote(text: string, quote: string): { words: string; paragraph: string } | undefined {
  const wanted = letters(quote);
  if (wanted.length < 25) return undefined;
  for (const paragraph of text.split("\n")) {
    if (paragraph.length < quote.length / 2 || !letters(paragraph).includes(wanted)) continue;
    // Back to the report's own signs: walk to the letter where the quote starts and to the one where it ends.
    const at = letters(paragraph).indexOf(wanted);
    let count = 0;
    let from = 0;
    let to = paragraph.length;
    for (let i = 0; i < paragraph.length; i++) {
      const size = letters(paragraph[i]!).length;
      if (size === 0) continue;
      if (count === at) from = i;
      count += size;
      if (count >= at + wanted.length) {
        to = i + 1;
        break;
      }
    }
    const tail = /^[)"'%]*\.?["')]*/.exec(paragraph.slice(to))![0];
    const head = /[$€£¥("']*$/.exec(paragraph.slice(0, from))![0];
    return { words: (head + paragraph.slice(from, to) + tail).trim(), paragraph };
  }
  return undefined;
}

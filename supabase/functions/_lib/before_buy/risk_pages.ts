// The risk pages of a yearly report ("Item 1A. Risk Factors" of a 10-K, "Item 3.D" of a 20-F), and what is new in them
// since the year before.

/** Shorter than this is a line of the table of contents, or "see our annual report". */
const MIN_CHARS = 3_000;

const PART = /^(?:part\s+i{1,2}\s*[.,-]?\s*)?/.source;
const FORMS: Record<string, { start: RegExp; end: RegExp }> = {
  "10-K": {
    start: new RegExp(`${PART}items?\\s*1a\\s*[.:-]?\\s*(?:risk\\s+factors)?`, "gim"),
    end: new RegExp(
      `${PART}items?\\s*(?:1b|1c|2)\\s*[.:-]?\\s*(?:unresolved|cybersecurity|(?:description\\s+of\\s+)?propert)`,
      "gim",
    ),
  },
  "20-F": {
    start: /^(?:item\s*3\s*[.:-]?\s*)?d\s*[.:-]?\s*risk\s+factors|^item\s*3\s*[.:-]?\s*key\s+information/gim,
    end: /^item\s*4a?\s*[.:-]?\s*(?:information|unresolved)/gim,
  },
};

const places = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match.index);

/** From its heading to the next item. The table of contents names the same headings, so the longest part is the real one. */
export function riskPages(text: string, form: string): string | null {
  const patterns = FORMS[form.replace(/\/A$/, "")];
  if (!patterns) return null;
  const ends = places(text, patterns.end);
  let best = "";
  for (const start of places(text, patterns.start)) {
    const end = ends.find((place) => place > start);
    if (end !== undefined && end - start > best.length) best = text.slice(start, end);
  }
  return best.length >= MIN_CHARS ? best.trim() : null;
}

const wordsOf = (line: string) => new Set(line.toLowerCase().match(/[a-z]{4,}/g) ?? []);

/** Paragraphs of this year's risk pages of which most words stand in no paragraph of last year's. */
export function newParagraphs(now: string, before: string): string[] {
  const old = before.split("\n").map(wordsOf).filter((words) => words.size >= 5);
  // Which old paragraphs hold a word: only those are compared.
  const holds = new Map<string, number[]>();
  old.forEach((words, k) => words.forEach((word) => holds.set(word, [...holds.get(word) ?? [], k])));
  return now.split("\n").filter((line) => {
    const words = wordsOf(line);
    if (words.size < 12) return false;
    const shared = new Map<number, number>();
    for (const word of words) for (const k of holds.get(word) ?? []) shared.set(k, (shared.get(k) ?? 0) + 1);
    return Math.max(0, ...shared.values()) / words.size < 0.5;
  });
}

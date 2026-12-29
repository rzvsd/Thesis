// The sentences of a Deep Dive that judge, as plain text: what a second reader holds against the company's report
// (_lib/reading/review.ts, DECISIONS D40). Figures that are only copied are checked elsewhere (D22).
import { withCurrency } from "./format.ts";
import { buildChapters } from "./render.ts";
import { points } from "./short.ts";
import { bigQuestion, type Ctx } from "./story.ts";

const plain = (words: string) =>
  words.replace(/<[^>]+>/g, "").replace(/\s*\(\[\[ref:[^\]]+\]\][^)]*\)/g, "").replace(
    /\[\[ref:[^\]]+\]\]/g,
    "the chart",
  )
    .replace(/[^\p{L}\p{N}\p{P}\p{S}\s]/gu, "").replace(/\s+/g, " ").trim();

/** Chapters without a judgement on the business: a list of filings, the sources, how to use the price box. */
const NO_JUDGEMENT = new Set(["events", "links", "sources", "value", "action"]);

export function conclusionsOf(c: Ctx): string[] {
  return withCurrency(c.currency, () => {
    const { good, worry } = points(c);
    const chapters = buildChapters(c).filter((chapter) => !NO_JUDGEMENT.has(chapter.id));
    const all = [
      ...good.map((one) => `Good: ${one}`),
      ...worry.map((one) => `Worrying: ${one}`),
      `The question to ask: ${bigQuestion(c)}`,
      ...chapters.flatMap((chapter) => [
        `${chapter.verdict.lead} ${chapter.verdict.body}`,
        ...chapter.story.map((para) => `${para.lead} ${para.body}`),
        chapter.upshot ?? "",
      ]),
    ].map(plain).filter(Boolean);
    return [...new Set(all)];
  });
}

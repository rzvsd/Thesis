// The sentences of a Deep Dive that judge, as plain text: what a second reader holds against the company's report
// (_lib/reading/review.ts, DECISIONS D40). Figures that are only copied are checked elsewhere (D22).
import type { Conclude } from "../../reading/whole.ts";
import { withCurrency } from "./format.ts";
import { buildChapters, buildContext } from "./render.ts";
import { quarterView } from "./chapters_quarter.ts";
import { points, quarterPoints } from "./short.ts";
import { bigQuestion, type Ctx } from "./story.ts";

const plain = (words: string) =>
  words.replace(/<[^>]+>/g, "").replace(/\s*\(\[\[ref:[^\]]+\]\][^)]*\)/g, "").replace(
    /\[\[ref:[^\]]+\]\]/g,
    "the chart",
  )
    .replace(/[^\p{L}\p{N}\p{P}\p{S}\s]/gu, "").replace(/\s+/g, " ").trim();

/** Chapters without a judgement on the business: a list of filings, the sources, how to use the price box. */
const NO_JUDGEMENT = new Set(["events", "links", "sources", "value", "action", "quarter"]);

export function conclusionsOf(c: Ctx): string[] {
  return withCurrency(c.currency, () => {
    const { good, worry } = points(c);
    const chapters = buildChapters(c).filter((chapter) => !NO_JUDGEMENT.has(chapter.id));
    const all = [
      ...good.map((one) => `Good: ${one}`),
      ...worry.map((one) => `Worrying: ${one}`),
      `The question to ask: ${bigQuestion(c)}`,
      ...chapters.flatMap((chapter) => [
        // The last chapter answers the big question, which names the one-time amounts.
        `${
          chapter.id === "bottom" ? `${bigQuestion(c)} ` : ""
        }${chapter.verdict.lead} ${chapter.verdict.body}`,
        ...chapter.story.map((para) => `${para.lead} ${para.body}`),
        chapter.upshot ?? "",
      ]),
    ].map(plain).filter(Boolean);
    return [...new Set(all)];
  });
}

/** The same for the chapter on the newest quarter: held against the quarterly report. Empty without one. */
export function quarterConclusionsOf(c: Ctx): string[] {
  const q = quarterView(c.f);
  if (!q) return [];
  return withCurrency(c.currency, () => {
    const { good, worry } = quarterPoints(c, q);
    const chapter = buildChapters(c).find((one) => one.id === "quarter");
    return [
      ...good.map((one) => `Good: ${one}`),
      ...worry.map((one) => `Worrying: ${one}`),
      ...(chapter ? [chapter.verdict, chapter.story.at(-1)!].map((one) => `${one.lead} ${one.body}`) : []),
    ].map(plain).filter(Boolean);
  });
}

export const conclude: Conclude = (pack) => {
  const c = buildContext({ ticker: pack.ticker, schema_version: "2.1", fact_pack: pack });
  return { year: conclusionsOf(c), quarter: quarterConclusionsOf(c) };
};

// The sentences of a Deep Dive, as plain text: what a second reader holds against the company's report
// (_lib/reading/review.ts, DECISIONS D40). Figures that are only copied are checked elsewhere (D22).
import type { Conclusions } from "../../reading/review.ts";
import type { Conclude } from "../../reading/whole.ts";
import { withCurrency } from "./format.ts";
import { buildChapters, buildContext } from "./render.ts";
import { quarterView } from "./chapters_quarter.ts";
import { points, quarterPoints } from "./short.ts";
import { bigQuestion, type Ctx, type Para } from "./story.ts";

const plain = (words: string) =>
  words.replace(/<[^>]+>/g, "").replace(/\s*\(\[\[ref:[^\]]+\]\][^)]*\)/g, "").replace(
    /\[\[ref:[^\]]+\]\]/g,
    "the chart",
  )
    .replace(/[^\p{L}\p{N}\p{P}\p{S}\s]/gu, "").replace(/\s+/g, " ").trim();

/** Chapters without a judgement on the business: a list of filings, the sources, how to use the price box. */
const NO_JUDGEMENT = new Set(["events", "links", "sources", "value", "action", "quarter"]);

/** Each sentence once, and no empty part. */
function pageOf(groups: string[][]): Conclusions {
  const seen = new Set<string>();
  return groups.map((group) => group.map(plain).filter((one) => one && !seen.has(one) && seen.add(one)))
    .filter((group) => group.length > 0);
}
const paraText = (para: Para) => `${para.lead} ${para.body}`;

/** The short version first, then each chapter: a part holds what a reader sees together. */
export function conclusionsOf(c: Ctx): Conclusions {
  return withCurrency(c.currency, () =>
    pageOf([
      [...points(c), bigQuestion(c)],
      ...buildChapters(c).filter((chapter) => !NO_JUDGEMENT.has(chapter.id)).map((chapter) => [
        // The last chapter answers the big question.
        `${chapter.id === "bottom" ? `${bigQuestion(c)} ` : ""}${paraText(chapter.verdict)}`,
        ...chapter.story.map(paraText),
        chapter.upshot ?? "",
      ]),
    ]));
}

/** The same for the chapter on the newest quarter: held against the quarterly report. Empty without one. */
export function quarterConclusionsOf(c: Ctx): Conclusions {
  const q = quarterView(c.f);
  if (!q) return [];
  return withCurrency(c.currency, () => {
    const chapter = buildChapters(c).find((one) => one.id === "quarter");
    return pageOf([
      quarterPoints(c, q),
      chapter ? [chapter.verdict, chapter.story.at(-1)!].map(paraText) : [],
    ]);
  });
}

export const conclude: Conclude = (pack) => {
  const c = buildContext({ ticker: pack.ticker, schema_version: "2.1", fact_pack: pack });
  return { year: conclusionsOf(c), quarter: quarterConclusionsOf(c) };
};

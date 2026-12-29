// The last reader (DECISIONS D40): holds the conclusions of a finished Deep Dive against the company's own report and tries
// to prove them wrong. The AI only points at a sentence of the report; fixed code finds that sentence there, and three
// more readers have to agree. Where the statement is right and only lacks what the report says, the page shows that sentence
// beside it. What stands else is a reason not to hand the Deep Dive over.
import { amountsIn, unitOf } from "./amounts.ts";
import { type Ask, jsonIn, type OneTime, type Span } from "./events.ts";
import { findQuote, inParts, paragraphsAbove } from "./paragraphs.ts";

export interface Objection {
  /** The sentence of the Deep Dive. */
  conclusion: string;
  /** The report's own sentence that speaks against it. */
  quote: string;
  /** In a few words of the AI. For the log and the exam, never for a customer. */
  why: string;
}

export interface Review {
  objections: Objection[];
  /** The statement is right, and the page shows this sentence of the report beside it: Booking's sales fell because of one
   *  settlement of $900 million. */
  beside: Array<Objection & { from: Span }>;
  /** Raised by the first reader and not upheld. */
  dropped: Array<Objection & { reason: string }>;
}

const PART = 45_000;
const MAX_WHY = 300;
const VOTES = 3;
const NEEDED = 2;
/** More sentences than this mean that the page misses the story, and longer ones nobody reads. */
const MOST_BESIDE = 3;
const LONGEST_BESIDE = 700;

/** A figure that a company works out in its own way proves nothing against ours, which comes from its cash flow statement:
 *  McDonald's calls its free cash flow of 2025 "a decrease" where its own table shows a rise. */
const OWN_MEASURE = /^\W*(?:our |the company's )?(?:free cash flow|adjusted|non-GAAP)\b/i;

/** The sentences of a page, together with those that stand beside them: what one says of a one-time amount need not be said
 *  again in the next. */
export type Conclusions = string[][];

const numbered = (groups: Conclusions) => {
  let n = 0;
  return groups.map((group, i) =>
    `PART ${i + 1} OF THE PAGE\n${group.map((one) => `[${++n}] ${one}`).join("\n")}`
  ).join("\n\n");
};
const MAX_BESIDE = 2_500;

export function objectPrompt(
  company: string,
  conclusions: Conclusions,
  part: string,
  span: Span = "year",
): string {
  return `A program wrote the statements below about ${company}, from the figures of its ${span}s alone. It never read the report. You read a
part of the company's ${span}ly report. Find the statements that would lead a reader to a WRONG conclusion about the business,
because the report says otherwise.

Such as: the statement calls something a weakness, but the report says that one single payment or charge caused it and the
statement does not say so; the statement says that something fell, and the report says that it rose; the statement calls
growth real, but the report says that it came from a bought business or an extra week.

Do NOT report: rounding; a statement that is right but could say more; other names for the same thing; a measure that the company defines in its own
way (adjusted, non-GAAP, marked with a star, its own "free cash flow"); ${
    span === "year"
      ? "statements on a single quarter or on another year than the text"
      : "an amount of six or nine months held against one of the three months that the statements are about"
  }; opinions; things the report hopes for; a limit that you find too strict.
Statements under one PART stand together on the page and are read together: what one of them says counts for the others too.
Most statements are right. An empty list is a good answer.

Answer with JSON only:
{"wrong":[{"n":3,"quote":"the sentence of the report that proves it, copied letter by letter","why":"at most 25 simple words"}]}

STATEMENTS
${numbered(conclusions)}

REPORT
${part}`;
}

export function upholdPrompt(
  company: string,
  raised: Objection[],
  beside: (one: Objection) => string = () => "",
): string {
  return `Someone objects to statements that a program wrote about ${company}. Try to prove each objection wrong. The statements
stand; an objection counts only if the sentence of the report really shows that the statement would lead a reader to a
wrong conclusion about the business.

An objection fails if: both can be true at the same time; the statement, or what stands beside it, already says it; the sentence is about another
period than the statement, a part of the company or another figure; the amount is small against the figure in the statement; it is about a measure that the company defines in its own way (adjusted, non-GAAP, its own "free cash flow"); it only
adds a detail or a cause that does not change the conclusion; it names a cause without saying how large it was, or one that explains
less than about half of the change; the statement only gives an amount or how it changed, without judging it, and that is right.

For each one answer "holds": true or false.
Answer with JSON only: {"objections":[{"n":1,"holds":false}]}

${
    raised.map((one, i) =>
      `[${i + 1}] Statement: ${one.conclusion}\n${beside(one)}Report: ${one.quote}\nObjection: ${one.why}`
    ).join("\n\n")
  }`;
}

export function besidePrompt(company: string, upheld: Objection[]): string {
  return `A page for private investors makes these statements about ${company}. Each leaves out something that the company's report
says. The page could show that sentence of the report, word for word, right below the statement.

For each one answer "fix":
"beside" if the statement itself is right, and a careful reader who sees both comes to the right conclusion;
"untrue" if a figure, a direction, a period or a cause in the statement is wrong, if the two contradict each other, if the
sentence cannot be understood by itself, or if the reader would still be misled.

Answer with JSON only: {"objections":[{"n":1,"fix":"beside"}]}

${
    upheld.map((one, i) =>
      `[${i + 1}] Statement: ${one.conclusion}\nReport: ${one.quote}\nLeft out: ${one.why}`
    ).join("\n\n")
  }`;
}

const listOf = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter((one): one is Record<string, unknown> =>
    !!one && typeof one === "object"
  );

/** Null when it could not be read to its end: then nobody has tried to prove the conclusions wrong. */
export async function reviewConclusions(
  company: string,
  page: Conclusions,
  text: string,
  floor: number,
  ask: Ask,
  events: OneTime[] = [],
  span: Span = "year",
): Promise<Review | null> {
  const unit = unitOf(text), conclusions = page.flat();
  const nextTo = ({ conclusion }: Objection) => {
    const others = page.find((group) => group.includes(conclusion))!.filter((one) => one !== conclusion).join(
      " ",
    );
    return others ? `Beside it on the page: ${others.slice(0, MAX_BESIDE)}\n` : "";
  };
  const usual = events.filter((one) => one.comes_back).map((one) => one.amount);
  const askTwice = async (prompt: string, field: string) => {
    for (let i = 0; i < 2; i++) {
      const read = jsonIn(await ask(prompt));
      if (Array.isArray(read?.[field])) return listOf(read[field]);
    }
    return null;
  };
  const parts = inParts(paragraphsAbove(text, floor), PART);
  if (parts.length === 0 || conclusions.length === 0) return null;
  const answers = await Promise.all(
    parts.map((part) => askTwice(objectPrompt(company, page, part, span), "wrong")),
  );
  if (answers.some((one) => one === null)) return null;
  const raised: Objection[] = [];
  const dropped: Review["dropped"] = [];
  for (const raw of answers.flatMap((one) => one!)) {
    const conclusion = conclusions[Number(raw.n) - 1];
    const said = typeof raw.quote === "string" ? raw.quote : "";
    const why = typeof raw.why === "string" ? raw.why.replace(/\s+/g, " ").trim().slice(0, MAX_WHY) : "";
    if (!conclusion || !why) continue;
    const place = findQuote(text, said);
    if (!place) dropped.push({ conclusion, quote: said.slice(0, MAX_WHY), why, reason: "not in the report" });
    else if (OWN_MEASURE.test(place.words)) {
      dropped.push({ conclusion, quote: place.words, why, reason: "the company's own measure" });
    } else if (amountsIn(place.words, unit).some((one) => usual.includes(one.value))) {
      dropped.push({ conclusion, quote: place.words, why, reason: "it comes back every year" });
    } else if (!raised.some((one) => one.conclusion === conclusion && one.quote === place.words)) {
      raised.push({ conclusion, quote: place.words, why });
    }
  }
  if (raised.length === 0) return { objections: [], beside: [], dropped };
  const votes = (await Promise.all(
    Array.from({ length: VOTES }, () => askTwice(upholdPrompt(company, raised, nextTo), "objections")),
  )).flatMap((vote) => vote ? [new Map(vote.map((one) => [Number(one.n) - 1, one.holds === true]))] : []);
  if (votes.length < NEEDED) return null;
  const upheld = raised.filter((one, i) => {
    const holds = votes.filter((vote) => vote.get(i)).length >= NEEDED;
    if (!holds) dropped.push({ ...one, reason: "not upheld" });
    return holds;
  });
  if (upheld.length === 0) return { objections: [], beside: [], dropped };
  const fixes = (await Promise.all(
    Array.from({ length: VOTES }, () => askTwice(besidePrompt(company, upheld), "objections")),
  )).map((vote) => new Map((vote ?? []).map((one) => [Number(one.n) - 1, one.fix === "beside"])));
  const shown = new Set(
    upheld.filter((one, i) =>
      one.quote.length <= LONGEST_BESIDE && fixes.filter((vote) => vote.get(i)).length >= NEEDED
    ).map((one) => one.quote),
  );
  // One sentence on the page answers all that rest on it.
  const isBeside = upheld.map((one) => shown.has(one.quote));
  const beside = upheld.filter((_, i) => isBeside[i]);
  return new Set(beside.map((one) => one.quote)).size > MOST_BESIDE
    ? { objections: upheld, beside: [], dropped }
    : {
      objections: upheld.filter((_, i) => !isBeside[i]),
      beside: beside.map((one) => ({ ...one, from: span })),
      dropped,
    };
}

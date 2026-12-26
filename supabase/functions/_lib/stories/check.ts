// The rules a weekly story must pass, whoever wrote it. Pure and without imports: the job that asks the AI
// (jobs/stories/run.mts) uses the same rules before it sends a story, and the api checks again before it stores one.

export const MAX_HEADLINE = 90;
export const MAX_TEXT = 320;
export const MAX_FIGURE = 14;

export interface StoryDraft {
  headline: string;
  text: string;
  figure: string | null;
}

// Words that tell a person what to do with a share, or call it a bargain.
const ADVICE =
  /\b(undervalued|overvalued|bargain|price target|should (?:buy|sell|hold|own)|worth (?:buying|owning)|good (?:buy|investment)|time to (?:buy|sell)|(?:buy|sell|hold) (?:the|its|this) (?:stock|shares?)|investors should|you should)\b/i;
// docs/app-redesign/WORDS.md: words the app does not use.
const OLD_WORDS =
  /\b(revenues?|net income|year over year|yoy|bps|basis points|earnings|filings?|10-[kq]|20-f|gaap|ebitda|fiscal|free cash flow|capex|capital expenditures?)\b/i;
// Sizes in words. The number check does not see them, so they are only allowed when the source says them too.
const SIZE_WORDS =
  /\b(doubled?|doubling|tripled?|tripling|quadrupled?|twice|halved|half|thirds?|quarter of|tenfold|times as|record|highest|lowest|best|worst|largest|biggest|smallest|ever|never|always|every year)\b/gi;

export function plainProblem({ headline, text, figure }: StoryDraft): string | null {
  if (headline.length < 12 || headline.length > MAX_HEADLINE) {
    return `The headline must have 12 to ${MAX_HEADLINE} characters.`;
  }
  if (text.length < 40 || text.length > MAX_TEXT) return `The text must have 40 to ${MAX_TEXT} characters.`;
  if (figure !== null && (figure.length === 0 || figure.length > MAX_FIGURE)) {
    return `The figure must have at most ${MAX_FIGURE} characters.`;
  }
  const all = `${headline}\n${text}`;
  if (/[<>{}[\]*#_`|\u2013\u2014!]|https?:/.test(all)) {
    return "Plain sentences only: no markup, no links, no dashes and no exclamation marks.";
  }
  if (!/[.?]$/.test(headline) || !/[.?]$/.test(text)) {
    return "The headline and the text must end like a sentence.";
  }
  const advice = ADVICE.exec(all)?.[0];
  if (advice) return `No advice about shares: "${advice}".`;
  const old = OLD_WORDS.exec(all)?.[0];
  if (old) return `Use an everyday word instead of "${old}".`;
  return null;
}

const numbersOf = (text: string) => (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ""));

// Every number must stand in the source with the same digits. The job also allows a rounded amount
// (section-sources/figures.ts of the Deep Dive); here a number is only looked at by its digits.
export function strangeNumbers(text: string, source: string): string[] {
  const known = new Set(numbersOf(source));
  return [...new Set(numbersOf(text).filter((n) => !known.has(n)))];
}

export function strangeSizes(text: string, source: string): string[] {
  const known = source.toLowerCase();
  return [
    ...new Set((text.match(SIZE_WORDS) ?? []).map((w) => w.toLowerCase()).filter((w) => !known.includes(w))),
  ];
}

const UP = /\b(rose|risen|grew|grown|up|more|higher|increased?|gained|climbed)\b/i;
const DOWN = /\b(fell|fallen|shrank|shrunk|down|less|fewer|lower|decreased?|dropped|declined|lost)\b/i;

// A story about a change must not tell it the wrong way round.
export function wrongWay(text: string, way: "up" | "down" | null): boolean {
  if (way === null) return false;
  const [right, wrong] = way === "up" ? [UP, DOWN] : [DOWN, UP];
  return wrong.test(text) && !right.test(text);
}

const squeeze = (text: string) =>
  text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim()
    .toLowerCase();

// The sentence the AI says it used really stands in the report.
export function quoteStands(quote: string, source: string): boolean {
  const q = squeeze(quote);
  return q.length >= 40 && squeeze(source).includes(q);
}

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
const SIZE_WORDS = new RegExp(
  "\\b(doubled?|doubling|tripled?|tripling|quadrupled?|twice|halved|half|thirds?|a quarter of|three quarters|" +
    "\\w+fold|times as|record|highest|lowest|best|worst|largest|biggest|smallest|fastest|ever|never|always|every year|" +
    "two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|dozens?|hundreds?|thousands?)\\b",
  "gi",
);

export function plainProblem({ headline, text, figure }: StoryDraft): string | null {
  if (headline.length < 12 || headline.length > MAX_HEADLINE) {
    return `The headline must have 12 to ${MAX_HEADLINE} characters.`;
  }
  if (text.length < 40 || text.length > MAX_TEXT) return `The text must have 40 to ${MAX_TEXT} characters.`;
  if (figure !== null && (figure.length === 0 || figure.length > MAX_FIGURE)) {
    return `The figure must have at most ${MAX_FIGURE} characters.`;
  }
  if (figure !== null && !/\d/.test(figure)) return "The figure must be a number.";
  const all = `${headline}\n${text}${figure === null ? "" : `\n${figure}`}`;
  const problem = wordsProblem(all);
  if (problem) return problem;
  return /[.?]$/.test(headline) && /[.?]$/.test(text)
    ? null
    : "The headline and the text must end like a sentence.";
}

// What no text by an AI may have in it, however long it is.
export function wordsProblem(all: string): string | null {
  if (/[<>{}[\]*#_`|\u2013\u2014!]|https?:/.test(all)) {
    return "Plain sentences only: no markup, no links, no dashes and no exclamation marks.";
  }
  const advice = ADVICE.exec(all)?.[0];
  if (advice) return `No advice about shares: "${advice}".`;
  const old = OLD_WORDS.exec(all)?.[0];
  if (old) return `Use an everyday word instead of "${old}".`;
  return null;
}

const UNITS: Record<string, string> = {
  t: "trillion",
  b: "billion",
  bn: "billion",
  m: "million",
  "%": "percent",
  "¢": "cent",
  cents: "cent",
};
const AMOUNT =
  /(\d[\d,]*(?:\.\d+)?)(?:\s?(trillion|billion|million|percent|cents?|bn|[TBM](?![A-Za-z])|%|¢))?/gi;

// Every number with its unit: "$3.1B" and "$3.1 billion" are the same, "$3.1 million" is not.
function amountsOf(text: string): Array<{ raw: string; value: string; unit: string }> {
  return [...text.matchAll(AMOUNT)].map((m) => {
    const unit = (m[2] ?? "").toLowerCase();
    return { raw: m[0].trim(), value: String(Number(m[1].replace(/,/g, ""))), unit: UNITS[unit] ?? unit };
  });
}

// Every number of the text must stand in the source, with the same unit. "From 25 to 28 cents" leaves the unit out once:
// a number without one only has to be there.
export function strangeNumbers(text: string, source: string): string[] {
  const known = amountsOf(source);
  const strange = amountsOf(text).filter((a) =>
    !known.some((k) => k.value === a.value && (a.unit === "" || a.unit === k.unit))
  );
  return [...new Set(strange.map((a) => a.raw))];
}

export function strangeSizes(text: string, source: string): string[] {
  const words = (value: string) => (value.match(SIZE_WORDS) ?? []).map((w) => w.toLowerCase());
  const known = new Set(words(source));
  return [...new Set(words(text).filter((w) => !known.has(w)))];
}

const UP =
  /\b(rose|risen|ris(?:es|ing)|gr[eo]w(?:n|s|ing|th)?|up|more|higher|increas\w+|gain(?:s|ed)?|climb\w*|jump\w*|expand\w*)\b/i;
const DOWN =
  /\b(fell|fall(?:s|en|ing)?|shr[aiu]nk\w*|down|less|fewer|lower|decreas\w+|drop\w*|declin\w+|slip\w*|smaller)\b/i;

// A story about a change must not tell it the wrong way round. The headline is looked at alone, because a person may read
// nothing else.
export function wrongWay(headline: string, text: string, way: "up" | "down" | null): boolean {
  if (way === null) return false;
  const [right, wrong] = way === "up" ? [UP, DOWN] : [DOWN, UP];
  return [headline, `${headline}\n${text}`].some((part) => wrong.test(part) && !right.test(part));
}

// The way a sentence goes, when it goes only one.
export function wayOfText(text: string): "up" | "down" | null {
  return UP.test(text) === DOWN.test(text) ? null : UP.test(text) ? "up" : "down";
}

const squeeze = (text: string) =>
  text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim();

// The part of the report that the quote stands in: its paragraph and the ones beside it. null: the quote is not a whole
// sentence of the report. Half a sentence can say the opposite of the whole ("we do not expect that our factory will open").
export function aroundQuote(quote: string, source: string): string | null {
  const q = squeeze(quote).toLowerCase();
  if (q.length < 40) return null;
  const lines = source.split("\n").map(squeeze).filter((line) => line.length > 0);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].toLowerCase();
    const at = line.indexOf(q);
    if (at < 0) continue;
    const before = line.slice(0, at);
    const after = line.slice(at + q.length);
    const starts = /(^|[.!?:;\u2022]["')]?)\s*$/.test(before);
    const ends = /[.!?]["')]?$/.test(q) ? /^(\s|$)/.test(after) : /^[.!?]?\s*$/.test(after);
    if (starts && ends) return lines.slice(Math.max(0, i - 1), i + 2).join("\n");
  }
  return null;
}

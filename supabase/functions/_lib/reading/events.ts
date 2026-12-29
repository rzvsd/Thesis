// One-time events of a company, read by an AI from its yearly report (DECISIONS D37, step 4). The AI only points at a
// sentence and says what it means. Fixed code checks that the sentence and the amount stand in the report; a second
// reading tries to refute what is left. What fails is left out: a missing event is better than an invented one.
import { type Amount, amountsIn, unitOf } from "./amounts.ts";
import { findQuote, inParts, paragraphsAbove } from "./paragraphs.ts";

export interface FiscalYear {
  /** "2025-12-31" */
  end: string;
  /** What the company calls it: 2025. */
  name: number;
}

/** What kind of event it is. The AI only sorts; what a kind means for the numbers is decided by fixed code. */
export const KINDS = {
  written_down:
    "goodwill, brands, plants, buildings, stock or other things the company owns were written down",
  sale: "a gain or loss because a business, a stake or a building was sold or given up",
  paper: "shares held in other companies, or a contract, became worth more or less on paper",
  court: "a court case, settlement, fine or claim",
  tax: "a change of tax law, a disputed tax, a tax allowance booked or released",
  bought: "a payment for an earlier purchase of a business, or a change of what is owed for it",
  research: "bought research written off at once",
  restructuring: "closing sites, letting people go, ending contracts, cancelling a product",
  pension: "a settlement of pensions",
  debt: "a gain or loss on paying back or exchanging debt",
  currency: "a gain or loss on exchange rates",
  accident: "an accident, strike, storm, recall, cyber attack, or insurance money for one",
  ahead: "customers paid a large amount ahead",
} as const;
export type Kind = keyof typeof KINDS;

export interface OneTime {
  kind: Kind;
  /** The same kind, of about the same size, in each of the years read: then it is no longer a one-time event. */
  comes_back: boolean;
  year_end: string;
  amount: number;
  /** Where it changed the year: the profit, or the cash the business itself brought in. */
  shows: "profit" | "cash";
  effect: "+" | "-";
  /** In a few plain words. The only words here that the AI wrote. */
  what: string;
  /** The report's own sentence. */
  quote: string;
}

export interface Reading {
  events: OneTime[];
  /** What was found and not believed, with the reason: for the exam and the log, never for a customer. */
  dropped: Array<{ why: string; what: string; quote: string }>;
}

/** Null when there is no answer (no connection, or the money of this run is used up). */
export type Ask = (prompt: string) => Promise<string | null>;

const PART = 24_000;
const MAX_WHAT = 90;

const yearsOf = (years: FiscalYear[]) => years.map((one) => `${one.end} (called ${one.name})`).join(", ");

const LOOK_FOR =
  `Look for: assets, goodwill, brands or stock written down; court cases, settlements, fines; a disputed tax paid or
deposited; a tax allowance booked or released; a gain or loss on the sale of a business, a stake or a building; large
gains or losses on investments that are worth more or less on paper; a payment that depended on how a bought business
did, or a change of what is owed for it; a restructuring; a pension settlement; fees for ending a contract; loss or gain
on paying back or exchanging debt; a strike, an accident, a recall; an insurance payout; a large gain or loss on exchange rates; a large amount paid ahead by
customers; bought research written off at once.`;

export function findPrompt(company: string, years: FiscalYear[], floor: number, part: string): string {
  return `You read a part of the yearly report of ${company}. Find the one-time events that made a year's profit, or the cash
from its operating activities, higher or lower than the business itself earns in a normal year.

Years: ${yearsOf(years)}. Leave out other years.

${LOOK_FOR}

Leave out: normal costs and sales, interest, wages, depreciation, dividends, share buybacks, new loans, purchases of
buildings and machines, the price paid to buy a company, amounts below ${
    Math.floor(floor / 1e5) / 10
  } million, amounts only expected or possible, balances at a day, totals
over several years, a court's verdict that the text does not say was booked or paid in that year.

Answer with JSON only:
{"events":[{"quote":"the whole sentence, copied letter by letter from the text","amount":"the amount as written in it",
"year_end":"one of the days above","shows":"profit" or "cash","effect":"+" or "-","what":"at most 8 simple words"}]}
"cash" only if the text says that this amount was paid or received in that year and it belongs to operating activities.
One entry for each amount and year. If one sentence gives the amounts of two years, make two entries. If there is
nothing, answer {"events":[]}.

TEXT
${part}`;
}

export function refutePrompt(company: string, years: FiscalYear[], found: Found[]): string {
  const list = found.map((one, i) =>
    `[${i + 1}] Claim: in the year ended ${one.year_end}, ${one.amount.words} made the ${
      one.shows === "cash" ? "cash from operating activities" : "profit"
    } ${
      one.effect === "+" ? "higher" : "lower"
    }: ${one.what}.\nSentence: ${one.quote}\nAround it: ${one.around}`
  ).join("\n\n");
  return `Another reader took these claims from the yearly report of ${company}. Try to prove each one wrong. Use only the text
given with it.

Years: ${yearsOf(years)}.

For each claim answer:
"year": true only if this is the amount of that one year (not of another year, several years together, a balance at a day,
something only expected, or how much more or less it was than the year before).
"shows": "profit", "cash" or "neither": what this amount changed in that year. "cash" is cash from operating activities
that was paid or received; "profit" is income or expense in the income statement; the price paid for a business and new
loans are "neither".
"effect": "+" if it made it higher, "-" if lower.
"kind": one of these, or "ordinary" for a normal cost or income of running the business (sales, wages, interest,
depreciation, pay in shares, usual tax, hedges of raw materials, usual changes of what is owed):
${Object.entries(KINDS).map(([kind, words]) => `  "${kind}": ${words}`).join("\n")}
"part_of": the number of another claim of the same year whose amount already includes this one, or null.

Answer with JSON only: {"claims":[{"n":1,"year":true,"shows":"profit","effect":"-","kind":"sale","part_of":null}]}

${list}`;
}

export interface Found {
  quote: string;
  around: string;
  amount: Amount;
  year_end: string;
  shows: "profit" | "cash";
  effect: "+" | "-";
  what: string;
}

/** The first JSON object of an answer, or undefined. */
export function jsonIn(answer: string | null): Record<string, unknown> | undefined {
  const from = answer?.indexOf("{") ?? -1;
  const to = answer?.lastIndexOf("}") ?? -1;
  if (!answer || from < 0 || to <= from) return undefined;
  try {
    const value = JSON.parse(answer.slice(from, to + 1));
    return value && typeof value === "object" ? value : undefined;
  } catch {
    return undefined;
  }
}

/** A year's profit changes when an amount is booked, not when a court or a contract names it. */
const IS_BOOKED =
  /\b(?:un)?(?:record|recogni[sz]|charge|gain|loss|expense|impair|benefit|income|cost|incur|wr(?:ite|ote|itten)|earnings|profit|provision|accru|net\b)/i;

const listOf = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter((one): one is Record<string, unknown> =>
    !!one && typeof one === "object"
  );
const wordsOf = (value: unknown) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";

/** Whether the words name this year: "2025", "fiscal 2026", or for a year to January also the year before. */
function namesYear(words: string, year: FiscalYear): boolean {
  return [...new Set([String(year.name), year.end.slice(0, 4)])].some((one) => words.includes(one));
}

/** What the AI pointed at, held against the report. Gives the claim in the report's own words, or why it fails. */
export function checkFound(
  raw: Record<string, unknown>,
  text: string,
  years: FiscalYear[],
  floor: number,
  unit = unitOf(text),
): Found | string {
  const place = findQuote(text, wordsOf(raw.quote));
  if (!place) return "the sentence is not in the report";
  const said = amountsIn(wordsOf(raw.amount), unit)[0];
  const amount = said && amountsIn(place.words, unit).find((one) => one.value === said.value);
  if (!amount) return "the amount is not in the sentence";
  if (amount.value < floor) return "too small to matter";
  const year = years.find((one) => one.end === raw.year_end);
  if (!year) return "not one of the years";
  const lines = text.split("\n");
  const at = lines.indexOf(place.paragraph);
  const before = lines.slice(Math.max(0, at - 6), at).join("\n").slice(-1_500);
  if (!namesYear(place.paragraph, year) && !namesYear(before, year)) return "the year is not named there";
  if (raw.shows !== "profit" && raw.shows !== "cash") return "neither profit nor cash";
  if (raw.shows === "profit" && !IS_BOOKED.test(place.words)) return "not said to be booked";
  if (raw.effect !== "+" && raw.effect !== "-") return "no direction";
  const what = wordsOf(raw.what).replace(/[.]$/, "");
  // A number in the AI's own words has to stand in the report too.
  const seen = `${place.paragraph} ${year.name} ${year.end}`;
  const isMadeUp = (what.match(/\d[\d.,]*/g) ?? []).some((one) => !seen.includes(one.replace(/[.,]$/, "")));
  if (!what || what.length > MAX_WHAT || isMadeUp) return "no usable words";
  const start = Math.max(0, place.paragraph.indexOf(place.words) - 700);
  const around = `${before}\n${place.paragraph.slice(start, start + place.words.length + 1_400)}`.trim();
  return {
    quote: place.words,
    around,
    amount,
    year_end: year.end,
    shows: raw.shows,
    effect: raw.effect,
    what,
  };
}

const kindOf = (value: unknown): Kind | undefined =>
  typeof value === "string" && Object.hasOwn(KINDS, value) ? value as Kind : undefined;

/** Marks what comes back: Eli Lilly writes off bought research of 2.9 to 3.8 billion every year. */
export function withRepeats(events: Array<Omit<OneTime, "comes_back">>, years: FiscalYear[]): OneTime[] {
  const total = (one: Omit<OneTime, "comes_back">, end: string) =>
    events.filter((other) =>
      other.year_end === end && other.kind === one.kind && other.shows === one.shows &&
      other.effect === one.effect
    ).reduce((sum, other) => sum + other.amount, 0);
  return events.map((one) => {
    const sums = years.map((year) => total(one, year.end));
    return { ...one, comes_back: years.length >= 3 && Math.min(...sums) * 2 > Math.max(...sums) };
  });
}

const isSame = (a: Found, b: Found) =>
  a.year_end === b.year_end && a.shows === b.shows && a.effect === b.effect &&
  Math.abs(a.amount.value - b.amount.value) <= Math.max(a.amount.room, b.amount.room);

export async function readEvents(
  company: string,
  text: string,
  years: FiscalYear[],
  floor: number,
  ask: Ask,
): Promise<Reading | null> {
  const parts = inParts(paragraphsAbove(text, floor), PART);
  const dropped: Reading["dropped"] = [];
  const found: Found[] = [];
  const askTwice = async (prompt: string) => {
    const read = jsonIn(await ask(prompt));
    return Array.isArray(read?.events) || Array.isArray(read?.claims) ? read : jsonIn(await ask(prompt));
  };
  const unit = unitOf(text);
  const answers = await Promise.all(parts.map((part) => askTwice(findPrompt(company, years, floor, part))));
  for (const read of answers) {
    // A part nobody read could hold the one event that matters.
    if (!Array.isArray(read?.events)) return null;
    for (const raw of listOf(read!.events)) {
      const one = checkFound(raw, text, years, floor, unit);
      if (typeof one === "string") {
        dropped.push({ why: one, what: wordsOf(raw.what), quote: wordsOf(raw.quote) });
      } else {
        const same = found.findIndex((other) => isSame(one, other));
        if (same < 0) found.push(one);
        // The more exact amount of the two: 5,995 million rather than 6.0 billion.
        else if (one.amount.room < found[same]!.amount.room) found[same] = one;
      }
    }
  }
  if (found.length === 0) return { events: [], dropped };
  const second = await askTwice(refutePrompt(company, years, found));
  if (!second) return null;
  const said = new Map(listOf(second.claims).map((one) => [one.n, one]));
  const doubt = (i: number): string | undefined => {
    const one = said.get(i + 1);
    const claim = found[i];
    if (!claim) return "no such claim";
    if (!one) return "second reader: no answer";
    if (one.year !== true) return "second reader: not that year";
    if (!kindOf(one.kind)) return "second reader: ordinary";
    if (one.shows !== claim.shows) return `second reader: ${wordsOf(one.shows) || "neither"}`;
    if (one.effect !== claim.effect) return "second reader: the other direction";
  };
  const events: Array<Omit<OneTime, "comes_back">> = [];
  found.forEach(({ quote, amount, year_end, shows, effect, what }, i) => {
    const whole = Number(said.get(i + 1)?.part_of ?? 0) - 1;
    const isInside = whole >= 0 && whole !== i && doubt(whole) === undefined &&
      found[whole]!.year_end === year_end && found[whole]!.shows === shows &&
      found[whole]!.amount.value > amount.value;
    const why = doubt(i) ?? (isInside ? "already inside a larger one" : undefined);
    if (why) dropped.push({ why, what: `${what} (${amount.words}, ${year_end}, ${shows})`, quote });
    else {events.push({
        kind: kindOf(said.get(i + 1)?.kind)!,
        year_end,
        amount: amount.value,
        shows,
        effect,
        what,
        quote,
      });}
  });
  return { events: withRepeats(events, years), dropped };
}

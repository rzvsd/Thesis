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
  program: "a loss booked at once on a contract or a program that will cost more than it brings in",
  accident: "an accident, strike, storm, recall, cyber attack, or insurance money for one",
  ahead: "customers paid a large amount ahead",
  added:
    "sales that came with a bought business or an extra week, or that went away with a business that was sold, or that make up for past costs such as those of a storm",
} as const;
export type Kind = keyof typeof KINDS;

const SHOWS = ["profit", "cash", "sales"] as const;
/** What an event changed. "sales": sales that the business as it was did not make itself (Home Depot, 2025). */
export type Shows = typeof SHOWS[number];
export const isShows = (value: unknown): value is Shows => SHOWS.some((one) => one === value);

export interface OneTime {
  kind: Kind;
  /** The same kind, of about the same size, in each of the years read: then it is no longer a one-time event. */
  comes_back: boolean;
  year_end: string;
  amount: number;
  /** Where it changed the year: the profit, or the cash the business itself brought in. */
  shows: Shows;
  effect: "+" | "-";
  /** Where the report puts it: in the operating income, or outside it, as Coca-Cola does with the charge on its bottlers
   *  in Africa. Missing when the report does not say. */
  place?: "operating" | "outside";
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

/** What the report tells about. A quarterly report also gives the amounts of six or nine months. */
export type Span = "year" | "quarter";

const yearsOf = (years: FiscalYear[], span: Span) =>
  span === "year"
    ? `Years: ${years.map((one) => `${one.end} (called ${one.name})`).join(", ")}.`
    : `Periods: ${
      years.map((one) => `the three months ended ${one.end}`).join(", ")
    }. An amount for six or nine
months, or for a year, is NOT the amount of such a period.`;

const LOOK_FOR =
  `Look for: assets, goodwill, brands or stock written down; court cases, settlements, fines; a disputed tax paid or
deposited; a tax allowance booked or released; a gain or loss on the sale of a business, a stake or a building; large
gains or losses on investments that are worth more or less on paper; a payment that depended on how a bought business
did, or a change of what is owed for it; a loss booked at once on a contract or program (a reach-forward loss); a restructuring; a pension settlement; fees for ending a contract; loss or gain
on paying back or exchanging debt; a strike, an accident, a recall; an insurance payout; a large gain or loss on exchange rates; a large amount paid ahead by
customers; bought research written off at once.`;

export function findPrompt(
  company: string,
  years: FiscalYear[],
  floor: number,
  part: string,
  span: Span = "year",
): string {
  return `You read a part of the ${span}ly report of ${company}. Find the one-time events that made the profit of a ${span}, or the cash
from its operating activities, higher or lower than the business itself earns in a normal ${span}.

${yearsOf(years, span)} Leave out other ones.

${LOOK_FOR}

Also look for sales that did not come from the business as it was: how much a bought business or an extra week added to the
sales of a year, how much a sold business took away, or how much of the sales only made up for past costs, such as those
of a storm. For these "shows" is "sales".

Leave out: normal costs and sales, interest, wages, depreciation, dividends, share buybacks, new loans, purchases of
buildings and machines, the price paid to buy a company, amounts below ${
    Math.floor(floor / 1e5) / 10
  } million, amounts only expected or possible, balances at a day, totals
over several years, a court's verdict that the text does not say was booked or paid in that year.

Answer with JSON only:
{"events":[{"quote":"the whole sentence, copied letter by letter from the text","amount":"the amount as written in it",
"year_end":"one of the days above","shows":"profit", "cash" or "sales","effect":"+" or "-","what":"at most 8 simple words"}]}
"cash" only if the text says that this amount was paid or received in that year and it belongs to operating activities.
One entry for each amount and year. If one sentence gives the amounts of two years, make two entries. If there is
nothing, answer {"events":[]}.

TEXT
${part}`;
}

export function refutePrompt(
  company: string,
  years: FiscalYear[],
  found: Found[],
  span: Span = "year",
): string {
  const list = found.map((one, i) =>
    `[${i + 1}] Claim: in the ${
      span === "year" ? "year" : "three months"
    } ended ${one.year_end}, ${one.amount.words} made the ${
      one.shows === "cash" ? "cash from operating activities" : one.shows
    } ${
      one.effect === "+" ? "higher" : "lower"
    }: ${one.what}.\nSentence: ${one.quote}\nAround it: ${one.around}`
  ).join("\n\n");
  return `Another reader took these claims from the ${span}ly report of ${company}. Try to prove each one wrong. Use only the text
given with it.

${yearsOf(years, span)}

For each claim answer:
"year": true only if this is the amount of that one ${
    span === "year" ? "year (not" : "period of three months (not of six or nine months,"
  } of another year, several years together, a balance at a day,
something only expected, an amount of only a subsidiary that files the same report, or how much more or less it was than the year before).
"shows": "profit", "cash", "sales" or "neither": what this amount changed in that year. "cash" is cash from operating activities
that was paid or received, also a later payment for a business bought earlier if the text counts it there; "profit" is income or expense in the income statement; "sales" only if it is
sales that a bought business or an extra week added, that a sold business took away, or that only make up for past costs
such as those of a storm; the price paid when a business is bought and new
loans are "neither".
"effect": "+" if it made it higher, "-" if lower.
"kind": one of these, or "ordinary" for a normal cost or income of running the business (sales, wages, interest,
depreciation, pay in shares, usual tax, hedges of raw materials, usual changes of what is owed):
${Object.entries(KINDS).map(([kind, words]) => `  "${kind}": ${words}`).join("\n")}
"operating": "yes" if the text says that this amount is part of operating income, operating expenses or the operating
earnings of a part of the company; "no" if it says that it stands outside (other income or expense, non-operating items,
income from other companies, interest, tax); else "unsaid".
"part_of": the number of another claim of the same year whose amount already includes this one, or null.

Answer with JSON only: {"claims":[{"n":1,"year":true,"shows":"profit","effect":"-","kind":"sale","operating":"yes","part_of":null}]}

${list}`;
}

export interface Found {
  quote: string;
  around: string;
  amount: Amount;
  year_end: string;
  shows: Shows;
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
  /\b(?:un)?(?:record|recogni[sz]|charge|gain|loss|expense|impair|benefit|income|cost|incur|wr(?:ite|ote|itten)|earnings|profit|provision|accru|net\b|change in (?:fair )?value)/i;

/** The report's own words for a place outside the operating income. */
const OUTSIDE =
  /(?:record|includ|recogni[sz]|report|reflect|present|classif|line item)[^.]{0,80}\b(?:in|within|under|item|as|to)\s+["“”']?(?:other\s+(?:income|expense|\(?income|non-?operating|loss)|non-?operating|equity\s+(?:income|method|earnings))/i;

/** Whether a sentence of the report with this very amount puts it there. */
export function isOutside(text: string, amount: Amount): boolean {
  return text.split("\n").some((paragraph) =>
    paragraph.includes(amount.words) &&
    paragraph.split(/(?<=[a-z)%"”]\.)\s+(?=[A-Z(])/).some((one) =>
      one.includes(amount.words) && OUTSIDE.test(one)
    )
  );
}

/** Not events, whatever a reader says: customers of a subscription always pay ahead, and a company with losses adds to its
 *  tax allowance every year without that costing it anything. A bank lists what its trades gained and lost each quarter. */
const NO_EVENT =
  /deferred revenue|progress billings|contract liabilities|payments received in excess|\blevel 3\b|due to market movements|holding period (?:gains|losses)|valuation allowance (?:on [^.]{0,60} )?increased/i;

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
  if (!isShows(raw.shows)) return "neither profit nor cash";
  if (raw.shows === "sales" && !/\b(?:sales|revenues?)\b/i.test(place.words)) return "not said to be sales";
  if (raw.shows === "profit" && !IS_BOOKED.test(place.words)) return "not said to be booked";
  if (NO_EVENT.test(place.words)) return "the usual course of a business";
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
    return {
      ...one,
      comes_back: one.shows !== "sales" && years.length >= 3 && Math.min(...sums) * 2 > Math.max(...sums),
    };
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
  span: Span = "year",
): Promise<Reading | null> {
  const parts = inParts(paragraphsAbove(text, floor), PART);
  const dropped: Reading["dropped"] = [];
  const found: Found[] = [];
  const askTwice = async (prompt: string) => {
    const read = jsonIn(await ask(prompt));
    return Array.isArray(read?.events) || Array.isArray(read?.claims) ? read : jsonIn(await ask(prompt));
  };
  const unit = unitOf(text);
  // Two first readers: what one passes over the other finds, and the second readers sort out what is wrong.
  const answers = await Promise.all(
    [...parts, ...parts].map((part) => askTwice(findPrompt(company, years, floor, part, span))),
  );
  for (const read of answers) {
    // A part nobody read could hold the one event that matters.
    if (!Array.isArray(read?.events)) return null;
    for (const raw of listOf(read!.events)) {
      const one = checkFound(raw, text, years, floor, unit);
      if (typeof one === "string") {
        const [what, quote] = [wordsOf(raw.what), wordsOf(raw.quote)];
        if (!dropped.some((drop) => drop.why === one && drop.quote === quote)) {
          dropped.push({ why: one, what, quote });
        }
      } else {
        const same = found.findIndex((other) => isSame(one, other));
        if (same < 0) found.push(one);
        // The more exact amount of the two: 5,995 million rather than 6.0 billion.
        else if (one.amount.room < found[same]!.amount.room) found[same] = one;
      }
    }
  }
  if (found.length === 0) return { events: [], dropped };
  const votes = await votesOn(found, (some) => askTwice(refutePrompt(company, years, some, span)));
  if (!votes) return null;
  const doubts = found.map((claim, i) => mostCommon(votes.map((vote) => doubt(claim, vote[i]))));
  const events: Array<Omit<OneTime, "comes_back">> = [];
  found.forEach(({ quote, amount, year_end, shows, effect, what }, i) => {
    const whole = found[mostCommon(votes.map((vote) => vote[i]?.whole)) ?? -1];
    const isInside = whole && whole !== found[i] && doubts[found.indexOf(whole)] === undefined &&
      whole.year_end === year_end && whole.shows === shows && whole.amount.value > amount.value;
    const why = doubts[i] ?? (isInside ? "already inside a larger one" : undefined);
    if (why) return dropped.push({ why, what: `${what} (${amount.words}, ${year_end}, ${shows})`, quote });
    const kind = mostCommon(votes.flatMap((vote) => kindOf(vote[i]?.raw.kind) ?? []))!;
    const said = mostCommon(votes.map((vote) => vote[i]?.raw.operating));
    const place = shows !== "profit"
      ? undefined
      : said === "no" || isOutside(text, amount)
      ? "outside" as const
      : said === "yes"
      ? "operating" as const
      : undefined;
    events.push({
      kind,
      year_end,
      amount: amount.value,
      shows,
      effect,
      ...(place ? { place } : {}),
      what,
      quote,
    });
  });
  return { events: withRepeats(events, years), dropped };
}

/** What one second reader said of a claim, and the place in the list of the larger one that holds it. */
interface Said {
  raw: Record<string, unknown>;
  whole?: number;
}

const VOTES = 3;

/** Three second readers, one of them with the claims the other way round: one alone called Coca-Cola's payment of 6.1
 *  billion for fairlife a cash payment of the business in two tests and not in the third. Null with fewer than two. */
async function votesOn(
  found: Found[],
  read: (some: Found[]) => Promise<Record<string, unknown> | undefined>,
): Promise<Array<Array<Said | undefined>> | null> {
  const orders = Array.from({ length: VOTES }, (_, k) => {
    const order = found.map((_, i) => i);
    return k === 1 ? order.reverse() : order;
  });
  const answers = await Promise.all(orders.map((order) => read(order.map((i) => found[i]!))));
  const votes = answers.flatMap((answer, k) => {
    if (!answer) return [];
    const order = orders[k]!;
    const said = new Map(listOf(answer.claims).map((one) => [Number(one.n) - 1, one]));
    return [found.map((_, i) => {
      const raw = said.get(order.indexOf(i));
      return raw && { raw, whole: order[Number(raw.part_of ?? 0) - 1] };
    })];
  });
  return votes.length >= 2 ? votes : null;
}

/** What at least two said. When no two said the same, a doubt counts more than none. */
function mostCommon<T>(all: T[]): T | undefined {
  const twice = all.findIndex((one, i) => all.indexOf(one) !== i);
  return twice >= 0 ? all[twice] : all.find((one) => one !== undefined);
}

function doubt(claim: Found, vote: Said | undefined): string | undefined {
  if (!vote) return "second reader: no answer";
  const { year, kind, shows, effect } = vote.raw;
  if (year !== true) return "second reader: not that year";
  if (!kindOf(kind)) return "second reader: ordinary";
  if ((kind === "added") !== (claim.shows === "sales")) return "second reader: another kind";
  if (shows !== claim.shows) return `second reader: ${wordsOf(shows) || "neither"}`;
  if (effect !== claim.effect) return "second reader: the other direction";
}

// Why a main figure moved, in the company's own words (DECISIONS D41). The page states what the figures did; an AI looks
// for the sentence of the report that says why, and fixed code finds that sentence there. Three others then pick, without
// knowing who found it. No clear sentence is no reason: the page stays silent.
import { type Ask, jsonIn, type Span } from "./events.ts";
import { findQuote, inParts, withoutRisks } from "./paragraphs.ts";

/** The figures whose change can be explained, in the words the reader is asked with. */
export const MEASURES = {
  sales: "total sales (revenue) of the whole company",
  margin: "operating profit, or the operating margin, of the whole company",
  profit: "net profit (net income or net loss) of the whole company",
  cash: "cash from operating activities, or free cash flow",
  shares: "the number of its shares",
  bills: "accounts receivable",
  goods: "inventories",
} as const;
export type Measure = keyof typeof MEASURES;
export const isMeasure = (value: unknown): value is Measure =>
  typeof value === "string" && Object.hasOwn(MEASURES, value);

/** What a figure did, as the page says it: "Sales fell 1.3% to $8.9B". */
export interface Moved {
  of: Measure;
  words: string;
}

export interface Reason {
  of: Measure;
  span: Span;
  /** The report's own sentence. */
  quote: string;
}

/** A year or a quarter, as far as this needs it. */
export interface Figures {
  revenue?: number | null;
  operating_income?: number | null;
  net_income?: number | null;
  operating_cash_flow?: number | null;
  free_cash_flow?: number | null;
  /** The average number of shares of the year: one report gives it for two years (DECISIONS D43). */
  shares_basic?: number | null;
  receivables?: number | null;
  inventory?: number | null;
  recounted_since?: number | null;
  /** Figures that no report gives beside the year after (linked.ts in the fact pack). */
  unlinked?: string[] | null;
}

/** Smaller steps, in percent, are no change that needs a reason. */
const SMALL = 0.5;
const MANY_SHARES = 1;
const POINTS = 0.3;
/** Bills and goods are only shown when they run ahead of sales by this many points. */
const AHEAD_OF_SALES = 10;

const isNum = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const money = (value: number) =>
  `${(value / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 })} million`;

/** What moved between two of them, in words for the readers. */
export function movedIn(now: Figures, before: Figures | null | undefined): Moved[] {
  if (!before || (now.recounted_since ?? 0) !== (before.recounted_since ?? 0)) return [];
  const step = (field: Exclude<keyof Figures, "unlinked">) => {
    const [a, b] = [before[field], now[field]];
    // No reader is asked for the reason of a change that no report shows.
    if (before.unlinked?.includes(field)) return null;
    return isNum(a) && isNum(b)
      ? { a, b, percent: a > 0 ? (b / a - 1) * 100 : b === a ? 0 : Infinity }
      : null;
  };
  const went = (
    of: Measure,
    name: string,
    field: Exclude<keyof Figures, "unlinked">,
    least = SMALL,
  ): Moved[] => {
    const one = step(field);
    if (!one || Math.abs(one.percent) < least) return [];
    return [{
      of,
      words: `${name} went ${one.b > one.a ? "up" : "down"} from ${money(one.a)} to ${money(one.b)}`,
    }];
  };
  const sales = step("revenue"), profit = step("operating_income");
  const margin = sales && profit && sales.a > 0 && sales.b > 0
    ? { a: profit.a / sales.a * 100, b: profit.b / sales.b * 100 }
    : null;
  const ahead = (field: "receivables" | "inventory") =>
    isNum(step(field)?.percent) && isNum(sales?.percent)
      ? step(field)!.percent - sales!.percent > AHEAD_OF_SALES
      : false;
  return [
    ...went("sales", "sales", "revenue"),
    ...(margin && Math.abs(margin.b - margin.a) >= POINTS
      ? [{
        of: "margin" as const,
        words: `the operating margin went ${margin.b > margin.a ? "up" : "down"} from ${
          margin.a.toFixed(1)
        }% to ${margin.b.toFixed(1)}% of sales, operating profit from ${money(profit!.a)} to ${
          money(profit!.b)
        }`,
      }]
      : []),
    ...went("profit", "net profit", "net_income"),
    ...(step("free_cash_flow")
      ? went("cash", "free cash flow", "free_cash_flow").map((one) => ({
        ...one,
        words: `${one.words}${
          step("operating_cash_flow")
            ? `, cash from operating activities from ${money(step("operating_cash_flow")!.a)} to ${
              money(step("operating_cash_flow")!.b)
            }`
            : ""
        }`,
      }))
      : went("cash", "cash from operating activities", "operating_cash_flow")),
    ...went("shares", "the average number of shares", "shares_basic", MANY_SHARES),
    ...(ahead("receivables") ? went("bills", "accounts receivable", "receivables") : []),
    ...(ahead("inventory") ? went("goods", "inventories", "inventory") : []),
  ];
}

const PART = 45_000;
const VOTES = 3;
const NEEDED = 2;
/** Of each figure: how many the readers may name and how many the page shows. */
const MOST_FOUND = 4;
const MOST_SHOWN = 2;
/** Nobody reads a longer one, and a shorter one says nothing. */
const LONGEST = 520;
const SHORTEST = 40;

const CAUSE =
  /\b(?:due to|because|driven|drove|reflect|result(?:ed|ing|s)? (?:of|from|in)|attribut|primarily|mainly|largely|offset|as a result|impact|includ|contribut|relat(?:ed|ing) to|partially|caused|led by|in connection with|issued|recorded|recogni[sz]ed|benefit|charge|gain|loss|acqui|sale of|completed)/i;
const TELLS_OF =
  /\b(?:sales|revenues?|income|earnings|profit|margin|loss|cash (?:provided|used|flows?|from|generated)|operating activities|shares|receivables?|inventor(?:y|ies))\b/i;
/** Hopes and plans are no reason for what happened. */
const AHEAD =
  /\b(?:we (?:expect|anticipate|believe|plan|intend)|is expected to|are expected to|will (?:continue|be|result)|outlook|guidance|could|may (?:be|result|cause))\b/i;
/** Its own measure cannot explain ours: "adjusted operating income rose". */
const OWN_MEASURE =
  /\b(?:adjusted|non-gaap|organic|constant[- ]currency|currency[- ]neutral|core (?:earnings|eps|operating)|FCF)\b|\*/i;
/** "$4,422" in a report that counts in millions reads as four thousand dollars. */
const NO_UNIT = /\$\s?\d{1,3},\d{3}(?:\.\d+)?(?![\d,]|\s*(?:million|billion|thousand))/i;

/** Gross profit alone is no reason for net profit: much stands between the two. */
const OF_GROSS = /\bgross (?:profit|margin)/i;
const OF_NET =
  /\b(?:net (?:income|loss|earnings|profit)|earnings|(?:income|loss|profit) (?:before|for the|after)|operating (?:income|profit|loss)|tax)/i;
/** The sum of several quarters is another period than the last one. */
const SEVERAL_QUARTERS = /\b(?:six|nine)[- ]months?\b|\byear[- ]to[- ]date\b/i;
const ONE_QUARTER = /\bthree[- ]months?\b|\bquarter\b/i;

/** Is this sentence on another figure, or on another period, than the change it is given for? */
export const isBeside = (words: string, of: Measure, span: Span): boolean =>
  (of === "profit" && OF_GROSS.test(words) && !OF_NET.test(words)) ||
  (span === "quarter" && SEVERAL_QUARTERS.test(words) && !ONE_QUARTER.test(words));

/** A sentence of a report that a reader can take as it stands: nobody reads a longer one. */
export const isPlain = (words: string): boolean =>
  words.length <= LONGEST && /^["“'(]?[A-Z0-9$]/.test(words) && !OWN_MEASURE.test(words) &&
  !NO_UNIT.test(words);

/** The paragraphs that tell why something moved. */
export function telling(text: string): string[] {
  const seen = new Set<string>();
  return withoutRisks(text).split("\n").filter((line) => {
    if (line.length > 6_000 || line.split(" ").length < 12 || seen.has(line)) return false;
    seen.add(line);
    return CAUSE.test(line) && TELLS_OF.test(line) &&
      /\b(?:increas|decreas|higher|lower|declin|grew|rose|fell|compared|change|includ|recorded|recogni[sz]ed|issued)/i
        .test(line);
  });
}

const list = (moved: Moved[]) =>
  moved.map((one) => `"${one.of}" (${MEASURES[one.of]}): ${one.words}`).join("\n");

export function reasonPrompt(company: string, moved: Moved[], part: string, span: Span): string {
  return `Below is a part of the ${span}ly report of ${company}. These figures changed against the same ${span} a year before:
${list(moved)}

For each of them find the sentences in the text that say WHY it changed, best first, at most 2 for each. Copy each sentence
whole, letter by letter. Only the change of this figure of the whole company, for this ${span} against the year before.
Prefer the sentence that names the largest cause, above all a one-time cause: a purchase or sale of a business, a
settlement, a charge, a gain, a tax item. Not a part of the company alone, not another period, not a hope for the future.
If the text does not say why, leave the figure out. That is a good answer.

Answer with JSON only: {"reasons":[{"of":"sales","quote":"the whole sentence"}]}

TEXT
${part}`;
}

export interface Found {
  of: Measure;
  quote: string;
}

export function pickPrompt(company: string, moved: Moved[], found: Found[], span: Span): string {
  return `A page tells private investors how the figures of ${company} changed in a ${span}, and shows below each change one
sentence of the company's report that says why. Below stand the changes and the sentences proposed for them.

For each sentence answer "fits": true only if all of this holds:
- it is about this figure of the whole company, and about this ${span} against the year before;
- it says or clearly shows why the figure moved this way, and it does not say that the figure moved the other way;
- the cause it names is the largest one, or a one-time cause large enough to change what a reader thinks of the change;
- a reader who sees only this sentence understands it. "Related to this matter" without the matter fails.
Then give "rank": 1 for the best sentence of each figure, 2 for the next. When in doubt, false.

Answer with JSON only: {"picks":[{"n":1,"fits":true,"rank":1}]}

CHANGES
${list(moved)}

SENTENCES
${found.map((one, i) => `[${i + 1}] for "${one.of}": ${one.quote}`).join("\n")}`;
}

const listOf = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter((one): one is Record<string, unknown> =>
    !!one && typeof one === "object"
  );

/** The sentence speaks of the change of the year before: it names an older year and not the newest one. Bunge's report on
 *  2025 also tells of 2024 against 2023. The year before alone can be right: a charge that did not come again. */
export function isOlder(quote: string, newest: { fiscal_year: number; period_end: string }): boolean {
  const own = [newest.fiscal_year, Number(newest.period_end.slice(0, 4))];
  const named = [...quote.matchAll(/\b20\d\d\b/g)].map(([year]) => Number(year));
  return !named.some((year) => year >= Math.min(...own)) && named.some((year) => year < Math.min(...own) - 1);
}

/** What the reader pointed at, held against the report. Undefined: not there, or no reason for a change. */
export function checkReason(
  raw: Record<string, unknown>,
  text: string,
  moved: Moved[],
  span: Span = "year",
  newest?: { fiscal_year: number; period_end: string },
): Found | undefined {
  const of = raw.of;
  if (!isMeasure(of) || !moved.some((one) => one.of === of) || typeof raw.quote !== "string") {
    return undefined;
  }
  const quote = findQuote(text, raw.quote)?.words;
  if (!quote || quote.length < SHORTEST || !isPlain(quote) || isBeside(quote, of, span)) return undefined;
  if (newest && isOlder(quote, newest)) return undefined;
  return CAUSE.test(quote) && !AHEAD.test(quote) ? { of, quote } : undefined;
}

/** Null when it could not be read to its end. An empty list: the report gives no clear reason. */
export async function readReasons(
  company: string,
  text: string,
  moved: Moved[],
  ask: Ask,
  span: Span = "year",
  newest?: { fiscal_year: number; period_end: string },
): Promise<Reason[] | null> {
  if (moved.length === 0) return [];
  const askTwice = async (prompt: string, field: string) => {
    for (let i = 0; i < 2; i++) {
      const read = jsonIn(await ask(prompt));
      if (Array.isArray(read?.[field])) return listOf(read[field]);
    }
    return null;
  };
  const parts = inParts(telling(text), PART);
  // Two first readers: what one passes over the other finds.
  const answers = await Promise.all(
    [...parts, ...parts].map((part) => askTwice(reasonPrompt(company, moved, part, span), "reasons")),
  );
  if (answers.some((one) => one === null)) return null;
  const found: Found[] = [];
  for (const raw of answers.flatMap((one) => one!)) {
    const one = checkReason(raw, text, moved, span, newest);
    const known = one && found.filter((other) => other.of === one.of);
    if (!one || !known || known.length >= MOST_FOUND || known.some((other) => other.quote === one.quote)) {
      continue;
    }
    found.push(one);
  }
  if (found.length === 0) return [];
  const votes = (await Promise.all(
    Array.from({ length: VOTES }, () => askTwice(pickPrompt(company, moved, found, span), "picks")),
  )).flatMap((vote) => vote ? [new Map(vote.map((one) => [Number(one.n) - 1, one]))] : []);
  if (votes.length < NEEDED) return null;
  const scored = found.flatMap((one, i) => {
    const yes = votes.flatMap((vote) => vote.get(i)?.fits === true ? [Number(vote.get(i)!.rank) || 9] : []);
    return yes.length >= NEEDED
      ? [{ ...one, rank: yes.reduce((sum, rank) => sum + rank, 0) / yes.length }]
      : [];
  });
  return moved.flatMap(({ of }) =>
    scored.filter((one) => one.of === of).sort((a, b) => a.rank - b.rank).slice(0, MOST_SHOWN)
      .map(({ quote }) => ({ of, span, quote }))
  );
}

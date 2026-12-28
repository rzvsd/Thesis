// The Headlines of a Pulse made of real numbers: what moved the whole market in the last days, never one company.
// Two free sources that anyone may show: what the central banks and the statistics offices publish (jobs/data/
// news_ingest.py) and the numbers of the US labour office, on the days of calendar_data.ts. An official source is quiet
// on most days, so the headlines reach back a week and each one carries its own day.
import { CALENDAR } from "../../today/calendar_data.ts";
import { clipHeadline } from "../news.ts";
import type { MarketPulseHeadlineItem } from "./contracts.ts";

export const HEADLINE_DAYS = 7;
const MAX_HEADLINES = 5;
const MAX_CHARS = 140;
const DAY_MS = 86_400_000;

export interface MarketHeadline {
  title: string;
  /** Who published it and when: "Federal Reserve, 21 December". */
  source: string;
  url?: string;
  publishedAt: string;
}

interface Observation {
  registry_id?: string;
  value?: number;
  period?: string;
}

const SOURCES: Record<string, string> = {
  BEA: "US Bureau of Economic Analysis",
  ECB: "European Central Bank",
  EIA: "US Energy Information Administration",
  SEC: "US markets regulator (SEC)",
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// Court cases, people, events and paperwork: official, but nothing that moves a market.
const NOT_FOR_THE_MARKET =
  /\b(?:charg(?:es|ed)|fraud|penalt(?:y|ies)|settle[sd]?|judge?ments?|enforcement actions?|appoint(?:s|ed|ment)|named?s?|nominat\w+|resign\w*|retire(?:s|d|ment)?|applications? by|approval of|webcasts?|agenda|advisory|roundtables?|seminars?|conferences?|interview|whistleblowers?|requests? comment|statistical release)\b/i;
// "Isabel Schnabel: Interview with ...", a speech or an interview of one person.
const ONE_PERSON = /^(?:\p{Lu}[\p{L}.'’-]*\s+){1,3}\p{Lu}[\p{L}'’-]+:\s/u;
// The numbers and decisions that everybody waits for come before the rest.
const BIG_NEWS =
  /\b(?:gdp|gross domestic product|personal income|inflation|consumer prices|federal funds|fomc|open market committee|interest rates?|monetary policy (?:decision|statement)s?|international trade|unemployment)\b/i;

const QUARTERS: Record<string, string> = {
  "1": "January to March",
  "2": "April to June",
  "3": "July to September",
  "4": "October to December",
};

/** The fixed names of the big releases in everyday words. Any other title stays as its publisher wrote it. */
const PLAIN: [RegExp, (match: RegExpExecArray) => string][] = [
  [/^Personal Income and Outlays,? (\w+ \d{4})$/i, (m) => `What Americans earned and spent in ${m[1]}`],
  [
    /^(?:GDP|Gross Domestic Product)\b.*?\b([1-4])(?:st|nd|rd|th) Quarter.*?(\d{4})/i,
    (m) => `How much the US economy grew from ${QUARTERS[m[1]]} ${m[2]}`,
  ],
  [
    /^U\.S\. International Trade in Goods and Services,? (\w+ \d{4})$/i,
    (m) => `What the US bought from and sold to other countries in ${m[1]}`,
  ],
  [
    /^Federal Reserve issues FOMC statement$/i,
    () => "The US central bank, the Fed, decided on interest rates",
  ],
  [
    /^Minutes of the Federal Open Market Committee,? (.+)$/i,
    (m) => `The notes of the Fed’s meeting of ${m[1]} are out`,
  ],
  [/^Monetary policy decisions?$/i, () => "The European Central Bank decided on interest rates"],
];

export function plainTitle(title: string): string {
  const text = title.replace(/\s+/g, " ").replace(/[.\s]+$/, "").trim();
  for (const [pattern, words] of PLAIN) {
    const match = pattern.exec(text);
    if (match) return words(match);
  }
  return clipHeadline(text, MAX_CHARS);
}

/** News for everybody: not the filing of one company, not a court case, not one person's speech. */
export function isMarketWide(item: MarketPulseHeadlineItem): boolean {
  return item.source_name !== "SEC EDGAR" && !NOT_FOR_THE_MARKET.test(item.headline) &&
    !ONE_PERSON.test(item.headline);
}

const dayWords = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/** The month before `day`, as the labour office names its period: "2026-12". */
function monthBefore(day: string): string {
  const [year, month] = day.split("-").map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
}

const LABOUR_OFFICE = "US Bureau of Labor Statistics";
const NUMBERS: Record<string, { id: string; url: string; words: (value: string, month: string) => string }> =
  {
    cpi: {
      id: "BLS_CPI_U_ALL_ITEMS",
      url: "https://www.bls.gov/cpi/",
      words: (value, month) => `US consumer prices in ${month} were ${value}% higher than a year earlier`,
    },
    jobs: {
      id: "BLS_UNEMPLOYMENT_RATE",
      url: "https://www.bls.gov/ces/",
      words: (value, month) => `${value}% of US workers were without a job in ${month}`,
    },
  };

/** The labour office has no list of news. Its big days are in our calendar, and the number itself is in this issue. */
function numberHeadlines(observations: Observation[], since: number, until: number): MarketHeadline[] {
  return CALENDAR.flatMap((row) => {
    const number = NUMBERS[row.id.split(":")[0]];
    const at = Date.parse(`${row.date}T13:30:00.000Z`);
    if (!number || at < since || at > until) return [];
    const read = observations.find((entry) => entry.registry_id === number.id);
    // The number of an earlier month would be old news under a new date.
    if (typeof read?.value !== "number" || read.period !== monthBefore(row.date)) return [];
    const words = number.words(read.value.toFixed(1), MONTHS[Number(read.period.slice(5, 7)) - 1]);
    return [{
      title: words.charAt(0).toUpperCase() + words.slice(1),
      source: `${LABOUR_OFFICE}, ${dayWords(row.date)}`,
      url: number.url,
      publishedAt: new Date(at).toISOString(),
    }];
  });
}

/** At most five, the big ones first and then the newest. */
export function marketHeadlines(input: {
  items: MarketPulseHeadlineItem[];
  observations: Observation[];
  cycleEnd: string;
}): MarketHeadline[] {
  const until = Date.parse(input.cycleEnd);
  const since = until - HEADLINE_DAYS * DAY_MS;
  const published = input.items.filter(isMarketWide).flatMap((item) => {
    const at = Date.parse(item.published_at ?? "");
    if (!(at >= since && at <= until)) return [];
    const publishedAt = new Date(at).toISOString();
    return [{
      title: plainTitle(item.headline),
      source: `${SOURCES[item.source_name] ?? item.source_name}, ${dayWords(publishedAt)}`,
      ...(item.source_url ? { url: item.source_url } : {}),
      publishedAt,
      big: BIG_NEWS.test(item.headline),
    }];
  });
  const numbers = numberHeadlines(input.observations, since, until).map((entry) => ({ ...entry, big: true }));
  const seen = new Set<string>();
  return [...numbers, ...published]
    .sort((a, b) => Number(b.big) - Number(a.big) || b.publishedAt.localeCompare(a.publishedAt))
    .filter((entry) => !seen.has(entry.title) && seen.add(entry.title))
    .slice(0, MAX_HEADLINES)
    .map(({ big: _big, ...entry }) => entry);
}

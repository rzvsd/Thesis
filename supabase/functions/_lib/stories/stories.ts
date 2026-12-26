// "This week's stories" (docs/rebuild/DECISIONS.md D19). The api says what each company's next story can be about, checks
// what the job wrote (jobs/stories/run.mts) and stores it. The big number, the bars and the source of a number story are
// worked out here again, so the job cannot change them.
import { type CompanyDeps, readCompany } from "../sec/company.ts";
import type { InsiderStore } from "../sec/insider_store.ts";
import { summarize, yearBefore } from "../sec/insider_trades.ts";
import type { CompanySecRow } from "../sec/store.ts";
import { plainName } from "../today/company_words.ts";
import { plainProblem, strangeNumbers, strangeSizes, wrongWay } from "./check.ts";
import { newestReport, nextFact, type StoryFact, storyFacts, type StorySource } from "./facts.ts";
import type { StoryRow, StoryStore } from "./store.ts";
import { weekOf, WEEKS_SHOWN, weeksFrom } from "./week.ts";

const DAY = 86_400_000;
// The numbers file of a company is megabytes, and a call may use about two seconds of processor time.
export const COMPANIES_PER_CALL = 4;
const REREAD_AFTER_MS = DAY;
// Boss trades are read when somebody opens the company. An older copy could miss the newest ones.
const BOSSES_FRESH_MS = 14 * DAY;
const HEADLINES = 20;

export interface StoriesDeps extends CompanyDeps {
  stories: StoryStore;
  insiders: Pick<InsiderStore, "get">;
  insidersOn: () => boolean;
}

export interface StoryWork {
  ticker: string;
  name: string;
  fact: Omit<StoryFact, "bars" | "source"> | null;
  report: { url: string; form: string; title: string; date: string } | null;
  // Which of the two to try first: they take turns.
  first: "fact" | "report";
  told: string[];
}

export interface StoryWorkAnswer {
  week: string;
  companies: StoryWork[];
  // Ask again with ?after= this ticker. null: that was all.
  next: string | null;
}

async function factsOf(d: StoriesDeps, name: string, row: CompanySecRow): Promise<StoryFact[]> {
  const now = d.now();
  const held = d.insidersOn() ? await d.insiders.get(row.cik) : undefined;
  const fresh = held?.complete && !held.partial &&
    now.getTime() - Date.parse(held.checkedAt) < BOSSES_FRESH_MS;
  const bosses = fresh ? summarize(held.reports, yearBefore(now), now.toISOString().slice(0, 10)) : null;
  return storyFacts(name, row, bosses);
}

export async function storyWork(d: StoriesDeps, after: string): Promise<StoryWorkAnswer> {
  const week = weekOf(d.now());
  const found = await d.stories.waiting(week, after, COMPANIES_PER_CALL + 1);
  const tickers = found.slice(0, COMPANIES_PER_CALL);
  const companies: StoryWork[] = [];
  for (const ticker of tickers) {
    const company = await readCompany(d, ticker, REREAD_AFTER_MS, { withHistory: true });
    if (company.kind === "unknown" || !company.row) continue;
    const { row } = company;
    const name = plainName(ticker, row.companyName);
    const told = await d.stories.told(ticker);
    const fact = nextFact(ticker, await factsOf(d, name, row), told, week);
    const report = newestReport(row.filings);
    if (!fact && !report) continue;
    companies.push({
      ticker,
      name,
      fact: fact && {
        key: fact.key,
        topic: fact.topic,
        angle: fact.angle,
        facts: fact.facts,
        figure: fact.figure,
        way: fact.way,
      },
      report: report
        ? { url: report.url, form: report.form, title: report.title, date: report.accepted_at.slice(0, 10) }
        : null,
      first: told[0] && !told[0].key.startsWith("report:") ? "report" : "fact",
      told: told.slice(0, HEADLINES).map((t) => t.headline),
    });
  }
  return { week, companies, next: found.length > COMPANIES_PER_CALL ? tickers[tickers.length - 1] : null };
}

export interface NewStory {
  ticker: string;
  week: string;
  // One of the two: the fact it tells, or the report it was read from.
  fact_key: string | null;
  report_url: string | null;
  headline: string;
  text: string;
  // Only for a story from a report.
  figure: string | null;
  model: string;
  dry_run: boolean;
}

export type SaveResult =
  | { ok: true; stored: boolean; figure: string | null; source: StorySource }
  | { ok: false; problem: string };

export async function saveStory(d: StoriesDeps, story: NewStory): Promise<SaveResult> {
  const no = (problem: string): SaveResult => ({ ok: false, problem });
  if (story.week !== weekOf(d.now())) return no("This is not the current week.");
  const row = await d.store.get(story.ticker);
  if (!row) return no("Nothing is known about this company.");
  const name = plainName(story.ticker, row.companyName);

  let made: Pick<StoryRow, "factKey" | "figure" | "bars" | "source">;
  if (story.fact_key) {
    const fact = (await factsOf(d, name, row)).find((f) => f.key === story.fact_key);
    if (!fact) return no("This fact is not known any more.");
    const all = `${story.headline}\n${story.text}`;
    const strange = [...strangeNumbers(all, fact.facts), ...strangeSizes(all, fact.facts)];
    if (strange.length > 0) return no(`Not in the facts: ${strange.join(", ")}.`);
    if (wrongWay(story.headline, story.text, fact.way)) return no(`The change went ${fact.way}.`);
    made = { factKey: fact.key, figure: fact.figure, bars: fact.bars, source: fact.source };
  } else {
    const report = newestReport(row.filings);
    if (!report || report.url !== story.report_url) return no("This is not the company's newest report.");
    if (story.figure && strangeNumbers(story.figure, `${story.headline}\n${story.text}`).length > 0) {
      return no("The figure must stand in the story.");
    }
    made = {
      factKey: `report:${report.accession}`,
      figure: story.figure,
      bars: null,
      source: { title: report.title, url: report.url, date: report.accepted_at.slice(0, 10) },
    };
  }
  const problem = plainProblem({ headline: story.headline, text: story.text, figure: made.figure });
  if (problem) return no(problem);
  const { ticker, week, headline, text, model } = story;
  const stored = !story.dry_run &&
    await d.stories.add({ ticker, week, name, headline, text, model, ...made });
  return { ok: true, stored, figure: made.figure, source: made.source };
}

export interface StoryView {
  id: string;
  week: string;
  ticker: string;
  name: string;
  headline: string;
  text: string;
  figure: string | null;
  bars: StoryRow["bars"];
  source: StorySource;
}

export interface StoriesAnswer {
  next_on: string;
  // Companies the person has a Deep Dive for.
  companies: number;
  stories: StoryView[];
}

export async function storiesFor(
  d: Pick<StoriesDeps, "stories" | "now">,
  userId: string,
): Promise<StoriesAnswer> {
  const week = weekOf(d.now());
  const tickers = await d.stories.companiesOf(userId);
  const rows = await d.stories.since(tickers, weeksFrom(week, 1 - WEEKS_SHOWN));
  return {
    next_on: weeksFrom(week, 1),
    companies: tickers.length,
    stories: rows.map(({ ticker, week, name, headline, text, figure, bars, source }) => ({
      id: `${ticker}:${week}`,
      week,
      ticker,
      name,
      headline,
      text,
      figure,
      bars,
      source,
    })),
  };
}

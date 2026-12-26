// app.company_stories: one story per company and week, shared by everyone who has a Deep Dive for the company. Public
// facts in words, never user data.
import { db, iso } from "../store/common.ts";
import type { StoryBar, StorySource } from "./facts.ts";

export interface StoryRow {
  ticker: string;
  week: string;
  name: string;
  // The fact it told ("kept:2026-09-26"), or the report it was read from ("report:<accession>").
  factKey: string;
  headline: string;
  text: string;
  figure: string | null;
  bars: StoryBar[] | null;
  source: StorySource;
  model: string;
}

export interface StoryStore {
  // Companies that somebody has a Deep Dive for and that have no story for `week`, by ticker, after `after`.
  waiting(week: string, after: string, limit: number): Promise<string[]>;
  // Newest first.
  told(ticker: string): Promise<Array<{ week: string; key: string; headline: string }>>;
  // false: the week already has its story.
  add(row: StoryRow): Promise<boolean>;
  companiesOf(userId: string): Promise<string[]>;
  since(tickers: string[], week: string): Promise<StoryRow[]>;
}

const TOLD = 60;
const MAX_SHOWN = 400;

const dayOf = (value: unknown) => iso(value)?.slice(0, 10) ?? "";

export const pgStoryStore: StoryStore = {
  async waiting(week, after, limit) {
    const rows = await db()`
      select distinct r.ticker
        from reports r
        join jobs j on j.report_id = r.id
       where j.status = 'complete' and j.user_id is not null and r.type = 'deep_dive'
         and r.ticker > ${after}
         and not exists (select 1 from company_stories s where s.ticker = r.ticker and s.week = ${week}::date)
       order by r.ticker
       limit ${limit}`;
    return rows.map((row) => String(row.ticker));
  },

  async told(ticker) {
    const rows = await db()`
      select week::text as week, fact_key, headline from company_stories
       where ticker = ${ticker} order by week desc limit ${TOLD}`;
    return rows.map((row) => ({
      week: String(row.week),
      key: String(row.fact_key),
      headline: String(row.headline),
    }));
  },

  async add(row) {
    // JSON goes in as text cast to jsonb: a jsonb parameter would be encoded twice (_lib/sec/store.ts).
    const rows = await db()`
      insert into company_stories (ticker, week, company_name, fact_key, headline, text, figure, bars, source, model)
      values (${row.ticker}, ${row.week}::date, ${row.name}, ${row.factKey}, ${row.headline}, ${row.text},
              ${row.figure}, ${row.bars ? JSON.stringify(row.bars) : null}::text::jsonb,
              ${JSON.stringify(row.source)}::text::jsonb, ${row.model})
      on conflict (ticker, week) do nothing
      returning ticker`;
    return rows.length > 0;
  },

  async companiesOf(userId) {
    const rows = await db()`
      select distinct r.ticker
        from reports r
        join jobs j on j.report_id = r.id
       where j.user_id = ${userId} and j.status = 'complete' and r.type = 'deep_dive' and r.ticker is not null
       order by r.ticker`;
    return rows.map((row) => String(row.ticker));
  },

  async since(tickers, week) {
    if (tickers.length === 0) return [];
    const rows = await db()`
      select *, week::text as week_day from company_stories
       where ticker = any(${tickers}) and week >= ${week}::date
       order by week desc, company_name, ticker
       limit ${MAX_SHOWN}`;
    return rows.map((row) => ({
      ticker: String(row.ticker),
      week: dayOf(row.week_day),
      name: String(row.company_name),
      factKey: String(row.fact_key),
      headline: String(row.headline),
      text: String(row.text),
      figure: row.figure === null ? null : String(row.figure),
      bars: Array.isArray(row.bars) ? row.bars as StoryBar[] : null,
      source: row.source as StorySource,
      model: String(row.model),
    }));
  },
};

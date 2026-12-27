// app.company_purchase_days: the days a person bought a company's share, one row for each. Private to that person.
import { db, isUniqueViolation } from "../store/common.ts";
import type { Events } from "./events.ts";
import type { Snapshot } from "./snapshot.ts";
import type { Story } from "./story.ts";

export interface Purchase {
  bought_on: string;
  // Dollars for one share, as typed. null: the price of the SEC is used.
  paid: number | null;
  // Why, in the person's own words, and the day it was last changed here. Empty: nothing written.
  reason: string;
  reason_on: string | null;
  price_now: number | null;
  price_now_on: string | null;
}

// What was read from the SEC for this purchase. The keys say what it was made from; another key: it is read again.
export interface Work {
  snapshot_key: string;
  snapshot: Snapshot;
  events_key: string;
  events: Events;
}

// The AI's text. `key`: the facts it was made from. story null: it was tried and no text held.
export interface SavedStory {
  key: string;
  story: Story | null;
}

export interface PurchaseRow extends Purchase {
  work: Work | null;
  story: SavedStory | null;
}

// "taken": there is another purchase on that day. "full": no more fit.
export type Saved = "ok" | "taken" | "full";
export const MAX_DAYS = 20;

export interface PurchaseStore {
  // Oldest first.
  days(userId: string, ticker: string): Promise<string[]>;
  get(userId: string, ticker: string, boughtOn: string): Promise<PurchaseRow | undefined>;
  // `replaces`: the day of the purchase that is changed. Without it this is one more.
  save(userId: string, ticker: string, purchase: Purchase, replaces?: string): Promise<Saved>;
  remove(userId: string, ticker: string, boughtOn: string): Promise<void>;
  // Nothing happens when the person has changed the day in the meantime.
  saveWork(userId: string, ticker: string, boughtOn: string, work: Work): Promise<void>;
  saveStory(userId: string, ticker: string, boughtOn: string, story: SavedStory): Promise<void>;
}

const amount = (value: unknown) => value === null || value === undefined ? null : Number(value);

// The same save sent twice, because its answer was lost on the way, is no second purchase.
export const isSame = (a: Purchase, b: Purchase) =>
  a.bought_on === b.bought_on && a.paid === b.paid && a.reason === b.reason && a.price_now === b.price_now;

export const pgPurchaseStore: PurchaseStore = {
  async days(userId, ticker) {
    const rows = await db()`
      select bought_on::text as day from company_purchase_days
       where user_id = ${userId} and ticker = ${ticker} order by bought_on`;
    return rows.map((r) => String(r.day));
  },

  async get(userId, ticker, boughtOn) {
    const [row] = await db()`
      select bought_on::text as bought_on, paid, reason, reason_on::text as reason_on, price_now,
             price_now_on::text as price_now_on, work, story
        from company_purchase_days
       where user_id = ${userId} and ticker = ${ticker} and bought_on = ${boughtOn}::text::date`;
    if (!row) return undefined;
    return {
      bought_on: String(row.bought_on),
      paid: amount(row.paid),
      reason: String(row.reason),
      reason_on: row.reason_on ? String(row.reason_on) : null,
      price_now: amount(row.price_now),
      price_now_on: row.price_now_on ? String(row.price_now_on) : null,
      work: row.work as Work | null,
      story: row.story as SavedStory | null,
    };
  },

  async save(userId, ticker, p, replaces) {
    if (replaces) {
      try {
        const changed = await db()`
          update company_purchase_days set
            bought_on = ${p.bought_on}::text::date, paid = ${p.paid}::float8::numeric, reason = ${p.reason},
            reason_on = ${p.reason_on}::text::date, price_now = ${p.price_now}::float8::numeric,
            price_now_on = ${p.price_now_on}::text::date, updated_at = now()
           where user_id = ${userId} and ticker = ${ticker} and bought_on = ${replaces}::text::date
          returning 1`;
        if (changed.length > 0) return "ok";
      } catch (err) {
        if (isUniqueViolation(err)) return "taken";
        throw err;
      }
      // Deleted on another phone in the meantime: what was typed is still saved.
    }
    const made = await db()`
      insert into company_purchase_days (user_id, ticker, bought_on, paid, reason, reason_on, price_now, price_now_on)
      select ${userId}, ${ticker}, ${p.bought_on}::text::date, ${p.paid}::float8::numeric, ${p.reason},
             ${p.reason_on}::text::date, ${p.price_now}::float8::numeric, ${p.price_now_on}::text::date
       where (select count(*) from company_purchase_days where user_id = ${userId} and ticker = ${ticker}) < ${MAX_DAYS}
      on conflict (user_id, ticker, bought_on) do nothing
      returning 1`;
    if (made.length > 0) return "ok";
    const there = await pgPurchaseStore.get(userId, ticker, p.bought_on);
    return !there ? "full" : isSame(there, p) ? "ok" : "taken";
  },

  async remove(userId, ticker, boughtOn) {
    await db()`
      delete from company_purchase_days
       where user_id = ${userId} and ticker = ${ticker} and bought_on = ${boughtOn}::text::date`;
  },

  // JSON goes in as text cast to jsonb, as in sec/store.ts.
  async saveWork(userId, ticker, boughtOn, work) {
    await db()`
      update company_purchase_days set work = ${JSON.stringify(work)}::text::jsonb
       where user_id = ${userId} and ticker = ${ticker} and bought_on = ${boughtOn}::text::date`;
  },

  async saveStory(userId, ticker, boughtOn, story) {
    await db()`
      update company_purchase_days set story = ${JSON.stringify(story)}::text::jsonb
       where user_id = ${userId} and ticker = ${ticker} and bought_on = ${boughtOn}::text::date`;
  },
};

// app.company_purchases: when a person bought a company's share, one row per person and company. Private to that person.
import { db } from "../store/common.ts";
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

export interface PurchaseStore {
  get(userId: string, ticker: string): Promise<PurchaseRow | undefined>;
  save(userId: string, ticker: string, purchase: Purchase): Promise<void>;
  remove(userId: string, ticker: string): Promise<void>;
  // Only for the purchase it was made for: the person may have changed the day in the meantime.
  saveWork(userId: string, ticker: string, boughtOn: string, work: Work): Promise<void>;
  saveStory(userId: string, ticker: string, boughtOn: string, story: SavedStory): Promise<void>;
}

const amount = (value: unknown) => value === null || value === undefined ? null : Number(value);

export const pgPurchaseStore: PurchaseStore = {
  async get(userId, ticker) {
    const [row] = await db()`
      select bought_on::text as bought_on, paid, reason, reason_on::text as reason_on, price_now,
             price_now_on::text as price_now_on, work, story
        from company_purchases where user_id = ${userId} and ticker = ${ticker}`;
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

  async save(userId, ticker, p) {
    await db()`
      insert into company_purchases (user_id, ticker, bought_on, paid, reason, reason_on, price_now, price_now_on)
      values (${userId}, ${ticker}, ${p.bought_on}::text::date, ${p.paid}::float8::numeric, ${p.reason},
              ${p.reason_on}::text::date, ${p.price_now}::float8::numeric, ${p.price_now_on}::text::date)
      on conflict (user_id, ticker) do update set
        bought_on = excluded.bought_on, paid = excluded.paid, reason = excluded.reason,
        reason_on = excluded.reason_on, price_now = excluded.price_now, price_now_on = excluded.price_now_on,
        updated_at = now()`;
  },

  async remove(userId, ticker) {
    await db()`delete from company_purchases where user_id = ${userId} and ticker = ${ticker}`;
  },

  // JSON goes in as text cast to jsonb, as in sec/store.ts.
  async saveWork(userId, ticker, boughtOn, work) {
    await db()`
      update company_purchases set work = ${JSON.stringify(work)}::text::jsonb
       where user_id = ${userId} and ticker = ${ticker} and bought_on = ${boughtOn}::text::date`;
  },

  async saveStory(userId, ticker, boughtOn, story) {
    await db()`
      update company_purchases set story = ${JSON.stringify(story)}::text::jsonb
       where user_id = ${userId} and ticker = ${ticker} and bought_on = ${boughtOn}::text::date`;
  },
};

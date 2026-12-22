// Selling Deep Dives one by one (DECISIONS D9): the switch, which companies are free, and who paid for what.
// Off unless DEEP_DIVE_SALES=on. While it is off nothing here changes how a Deep Dive starts.
import type { Sql } from "../../_shared/db.ts";
import { env } from "../../_shared/env.ts";
import { type JobRecord } from "../jobs/types.ts";
import { isOpenJobClash, type JobsStore, mapJob, postgresJobsStore } from "../jobs/store.ts";

// The one product in Google Play. It can be bought again for another company.
export const DEEP_DIVE_PRODUCT_ID = "deep_dive";

export function salesOpen(): boolean {
  return env("DEEP_DIVE_SALES")?.trim().toLowerCase() === "on";
}

// Companies whose Deep Dive stays free, as an example of what people pay for.
export function freeTickers(raw = env("DEEP_DIVE_FREE_TICKERS")): readonly string[] {
  const list = (raw ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
  return list.length ? list : ["AAPL"];
}

export interface Purchase {
  id: string;
  userId: string;
  ticker: string;
  tokenHash: string;
  orderId?: string;
  isTest: boolean;
  purchasedAt: string;
}

type NewJob = Parameters<JobsStore["createJob"]>[0];

export interface PaidDeepDive {
  job: JobRecord;
  fingerprint?: string;
}

export interface PurchaseStore {
  // Stores a purchase once. "other_user" when the token already belongs to somebody else.
  save(purchase: Purchase): Promise<"saved" | "known" | "other_user">;
  // A payment for this company that has not given a Deep Dive yet.
  findUnused(userId: string, ticker: string): Promise<string | undefined>;
  // Creates the job and ties the payment to it, both or neither. Undefined when another request was first.
  createPaidJob(purchaseId: string, job: NewJob): Promise<JobRecord | undefined>;
  // The newest finished Deep Dive the user paid for, and the fingerprint (company, format, filing) of its report.
  findPaidJob(userId: string, ticker: string): Promise<PaidDeepDive | undefined>;
}

export function postgresPurchaseStore(sql: Sql): PurchaseStore {
  return {
    async save(p) {
      const added = await sql`
        insert into deep_dive_purchases (id, user_id, ticker, token_hash, order_id, is_test, purchased_at)
        values (${p.id}, ${p.userId}, ${p.ticker}, ${p.tokenHash}, ${p.orderId ?? null}, ${p.isTest},
                ${p.purchasedAt})
        on conflict (token_hash) do nothing returning id`;
      if (added.length) return "saved";
      const rows = await sql`select user_id from deep_dive_purchases where token_hash = ${p.tokenHash}`;
      return rows[0] && String(rows[0].user_id) === p.userId ? "known" : "other_user";
    },
    async findUnused(userId, ticker) {
      const rows = await sql`
        select p.id from deep_dive_purchases p left join jobs j on j.id = p.job_id
         where p.user_id = ${userId} and p.ticker = ${ticker} and p.state = 'paid'
           and (j.id is null or j.status = 'failed')
         order by p.purchased_at asc limit 1`;
      return rows[0] ? String(rows[0].id) : undefined;
    },
    async createPaidJob(purchaseId, job) {
      try {
        return await sql.begin(async (tx) => {
          // Lock first, look second: an overlapping request waits here and then sees that the payment is used.
          await tx`select 1 from deep_dive_purchases where id = ${purchaseId} for update`;
          const free = await tx`
            select 1 from deep_dive_purchases p left join jobs j on j.id = p.job_id
             where p.id = ${purchaseId} and p.state = 'paid' and (j.id is null or j.status = 'failed')`;
          if (!free.length) return undefined;
          const created = await postgresJobsStore(tx as unknown as Sql).createJob(job);
          if (created) {
            await tx`update deep_dive_purchases set job_id = ${created.id} where id = ${purchaseId}`;
          }
          return created;
        }) as JobRecord | undefined;
      } catch (err) {
        if (isOpenJobClash(err)) return undefined;
        throw err;
      }
    },
    async findPaidJob(userId, ticker) {
      const rows = await sql`
        select j.*, r.fingerprint as report_fingerprint from deep_dive_purchases p
          join jobs j on j.id = p.job_id and j.status = 'complete'
          join reports r on r.id = j.report_id
         where p.user_id = ${userId} and p.ticker = ${ticker} and p.state = 'paid'
         order by j.created_at desc limit 1`;
      if (!rows[0]) return undefined;
      const fingerprint = rows[0].report_fingerprint;
      return { job: mapJob(rows[0]), fingerprint: fingerprint ? String(fingerprint) : undefined };
    },
  };
}

// What POST /jobs asks before it starts or copies a Deep Dive.
export interface DeepDiveSales {
  priced(ticker: string): boolean;
  purchases: PurchaseStore;
}

export function deepDiveSales(sql: Sql): DeepDiveSales {
  return {
    priced: (ticker) => salesOpen() && !freeTickers().includes(ticker),
    purchases: postgresPurchaseStore(sql),
  };
}

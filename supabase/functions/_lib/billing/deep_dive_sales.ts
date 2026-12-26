// Selling Deep Dives one by one (DECISIONS D9): the switch, which companies are free, and who paid for what.
// Off unless DEEP_DIVE_SALES=on. While it is off nothing here changes how a Deep Dive starts.
import type { Sql } from "../../_shared/db.ts";
import { env } from "../../_shared/env.ts";
import { type JobRecord } from "../jobs/types.ts";
import { registrySymbol } from "../store/tickers.ts";
import { isOpenJobClash, type JobsStore, mapJob, postgresJobsStore } from "../jobs/store.ts";

// The one product in Google Play. It can be bought again for another company.
export const DEEP_DIVE_PRODUCT_ID = "deep_dive";

export function salesOpen(): boolean {
  return env("DEEP_DIVE_SALES")?.trim().toLowerCase() === "on";
}

// Companies whose Deep Dive stays free, as an example of what people pay for.
export function freeTickers(raw = env("DEEP_DIVE_FREE_TICKERS")): readonly string[] {
  const list = (raw ?? "").split(",").map(registrySymbol).filter(Boolean);
  return list.length ? list : ["AAPL"];
}

export interface Purchase {
  id: string;
  userId: string;
  ticker: string;
  // "2025-FY" or "2026-Q2" (DECISIONS D19). Undefined: bought as the newest one.
  period?: string;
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

// "mine": it already belongs to this ID. "not_found" never says why. "busy": this ID has its own Deep Dive on the company
// that is still being made, and the payment's one is too.
export type RestoreResult = "moved" | "mine" | "not_found" | "too_often" | "busy";
export const MOVES_PER_YEAR = 3;

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface PurchaseStore {
  // Stores a purchase once. "other_user" when the token already belongs to somebody else.
  save(purchase: Purchase): Promise<"saved" | "known" | "other_user">;
  // A payment for this company and period that has not given a Deep Dive yet. One without a period also fits a request
  // for the newest period.
  findUnused(
    userId: string,
    ticker: string,
    period?: string,
    periodIsNewest?: boolean,
  ): Promise<string | undefined>;
  // Creates the job and ties the payment to it, both or neither. Undefined when another request was first.
  createPaidJob(purchaseId: string, job: NewJob): Promise<JobRecord | undefined>;
  // The newest finished Deep Dive the user paid for, and the fingerprint (company, format, filing) of its report.
  // With a period: paid for by that period, or paid without one while that period was the newest. Without a period: paid
  // without one.
  findPaidJob(userId: string, ticker: string, period?: string): Promise<PaidDeepDive | undefined>;
  // Moves a payment, with the Deep Dive it gave, to the ID that knows Google's order number.
  restore(orderId: string, ticker: string, userId: string): Promise<RestoreResult>;
  // What this order of this ID paid for: the period, and the finished Deep Dive when there is one.
  paidBy(orderId: string, ticker: string, userId: string): Promise<{ period?: string; reportId?: string }>;
}

async function moveOnce(sql: Sql, orderId: string, ticker: string, userId: string): Promise<RestoreResult> {
  return await sql.begin(async (tx) => {
    // The lock makes two IDs that ask at once, or a Deep Dive that is just being started, wait for each other.
    // A test purchase, or one that Google gave no order number, cannot be found this way: the number of a test
    // purchase is no proof of a payment, and without a number there is nothing to show.
    const rows = await tx`
      select id, user_id, job_id,
             (select count(*) from unnest(moved_at) m where m > now() - interval '12 months')::int as moves
        from deep_dive_purchases
       where order_id = ${orderId} and ticker = ${ticker} and state = 'paid' and not is_test
       order by purchased_at limit 1 for update`;
    const row = rows[0];
    if (!row) return "not_found";
    if (String(row.user_id) === userId) return "mine";
    if (Number(row.moves) >= MOVES_PER_YEAR) return "too_often";
    // Reports are opened through the owner of the job, so a finished or running Deep Dive moves along. One ID can have
    // one open Deep Dive per company and period, so a running one waits until the new ID's own one is ready. Without that it would
    // stay behind and give the old ID a report that nobody paid for.
    const job = row.job_id ? String(row.job_id) : null;
    const clash = job
      ? await tx`
        select 1 from jobs mine join jobs own on own.user_id = ${userId} and own.ticker = ${ticker}
            and own.period is not distinct from mine.period and own.type = 'deep_dive' and own.status in ('queued', 'running')
         where mine.id = ${job} and mine.status in ('queued', 'running')`
      : [];
    if (clash.length) return "busy";
    const moved = job
      ? await tx`
        update jobs set user_id = ${userId}
         where id = ${job} and status in ('queued', 'running', 'complete')
        returning id, report_id`
      : [];
    // The warning lines that Thesis watches for this report go along too.
    if (moved[0]?.report_id) {
      await tx`
        update kill_switch_rules set user_id = ${userId}, updated_at = now()
         where user_id = ${String(row.user_id)} and report_id = ${String(moved[0].report_id)}`;
      // Only those of the newest Deep Dive are watched, as after a new one.
      await tx`
        update kill_switch_rules set state = 'inactive', deactivated_at = now(), updated_at = now()
         where user_id = ${userId} and ticker = ${ticker} and state = 'active' and report_id is distinct from (
           select report_id from kill_switch_rules
            where user_id = ${userId} and ticker = ${ticker} and state = 'active'
            order by created_at desc limit 1)`;
    }
    await tx`
      update deep_dive_purchases
         set user_id = ${userId}, job_id = ${moved.length ? job : null},
             moved_at = array(select m from unnest(moved_at) m where m > now() - interval '12 months') || now()
       where id = ${String(row.id)}`;
    return "moved";
  }) as RestoreResult;
}

export function postgresPurchaseStore(sql: Sql): PurchaseStore {
  return {
    async save(p) {
      const added = await sql`
        insert into deep_dive_purchases (id, user_id, ticker, period, token_hash, order_id, is_test, purchased_at)
        values (${p.id}, ${p.userId}, ${p.ticker}, ${p.period ?? null}, ${p.tokenHash}, ${p.orderId ?? null},
                ${p.isTest}, ${p.purchasedAt})
        on conflict (token_hash) do nothing returning id`;
      if (added.length) return "saved";
      const rows = await sql`select user_id from deep_dive_purchases where token_hash = ${p.tokenHash}`;
      return rows[0] && String(rows[0].user_id) === p.userId ? "known" : "other_user";
    },
    async findUnused(userId, ticker, period, periodIsNewest = false) {
      const rows = await sql`
        select p.id from deep_dive_purchases p left join jobs j on j.id = p.job_id
         where p.user_id = ${userId} and p.ticker = ${ticker} and p.state = 'paid'
           and (j.id is null or j.status = 'failed')
           and (p.period is not distinct from ${period ?? null} or (p.period is null and ${periodIsNewest}))
         order by p.period nulls last, p.purchased_at asc limit 1`;
      return rows[0] ? String(rows[0].id) : undefined;
    },
    async createPaidJob(purchaseId, job) {
      try {
        return await sql.begin(async (tx) => {
          // Lock first, look second: an overlapping request waits here and then sees that the payment is used, or that
          // it moved to another ID (restore).
          await tx`select 1 from deep_dive_purchases where id = ${purchaseId} for update`;
          const free = await tx`
            select 1 from deep_dive_purchases p left join jobs j on j.id = p.job_id
             where p.id = ${purchaseId} and p.user_id = ${job.userId ?? null} and p.state = 'paid'
               and (j.id is null or j.status = 'failed')
               and (p.period is null or p.period = ${job.period ?? null})`;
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
    async findPaidJob(userId, ticker, period) {
      const rows = await sql`
        select j.*, r.fingerprint as report_fingerprint from deep_dive_purchases p
          join jobs j on j.id = p.job_id and j.status = 'complete'
          join reports r on r.id = j.report_id
         where p.user_id = ${userId} and p.ticker = ${ticker} and p.state = 'paid'
           and (p.period is not distinct from ${period ?? null}
                or (p.period is null and split_part(r.fingerprint, '|', 3) = ${period ?? null}))
         order by j.created_at desc limit 1`;
      if (!rows[0]) return undefined;
      const fingerprint = rows[0].report_fingerprint;
      return { job: mapJob(rows[0]), fingerprint: fingerprint ? String(fingerprint) : undefined };
    },
    async restore(orderId, ticker, userId) {
      try {
        return await moveOnce(sql, orderId, ticker, userId);
      } catch (err) {
        // The new ID started a Deep Dive for this company in the same moment. The second look sees it.
        if (!isOpenJobClash(err)) throw err;
        return await moveOnce(sql, orderId, ticker, userId);
      }
    },
    async paidBy(orderId, ticker, userId) {
      const rows = await sql`
        select p.period, j.report_id from deep_dive_purchases p
          left join jobs j on j.id = p.job_id and j.status = 'complete'
         where p.order_id = ${orderId} and p.ticker = ${ticker} and p.user_id = ${userId} and p.state = 'paid'
           and not p.is_test
         order by j.report_id is null, p.purchased_at limit 1`;
      return {
        period: rows[0]?.period ? String(rows[0].period) : undefined,
        reportId: rows[0]?.report_id ? String(rows[0].report_id) : undefined,
      };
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

import { db, iso } from "../store/common.ts";
import type { FollowStore } from "./sweep.ts";

export const pgFollowStore: FollowStore = {
  async dueTickers(before, limit) {
    // Only companies the registry knows with an SEC number: others would be "due" for ever.
    const rows = await db()`
      select w.ticker
        from (select upper(ticker) as ticker from watchlists
              union select ticker from company_checks) w
        join ticker_registry r
          on r.symbol = w.ticker and r.is_supported = true and r.listing_status = 'active'
         and r.raw_payload->>'cik' is not null
        left join company_sec c on c.ticker = w.ticker
       where c.alerts_checked_at is null or c.alerts_checked_at < ${before}
       order by c.alerts_checked_at asc nulls first, w.ticker asc
       limit ${limit}`;
    return rows.map((row) => String(row.ticker));
  },
  async markChecked(ticker, at) {
    await db()`update company_sec set alerts_checked_at = ${at} where ticker = ${ticker}`;
  },
  async checkedCompanies(after, limit) {
    const rows = await db()`
      select distinct w.ticker
        from company_checks w
        join ticker_registry r
          on r.symbol = w.ticker and r.is_supported = true and r.listing_status = 'active'
         and r.raw_payload->>'cik' is not null
       where w.ticker > ${after}
       order by w.ticker asc
       limit ${limit}`;
    return rows.map((row) => String(row.ticker));
  },
  async followers(ticker) {
    const rows =
      await db()`select user_id, added_at from watchlists where ticker = ${ticker} order by user_id`;
    return rows.map((row) => ({ userId: String(row.user_id), since: iso(row.added_at)! }));
  },
};

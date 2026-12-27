// Refunds made in Google Play (DECISIONS D9). Once a day the timer asks Google which payments were given back in the
// last 30 days, and marks them here. The whole 30 days are read each time: marking twice changes nothing, and a day on
// which Google could not be asked is made up for by the next one.
import { db, type Sql } from "../../_shared/db.ts";
import { logError, logInfo } from "../../_shared/log.ts";
import { alarmUrl, postAlarm, type Problem } from "../ops/alarm.ts";
import { pgCounter } from "../store/rate_limit.ts";
import { deepDivesOf, sha256 } from "./deep_dive_sales.ts";
import { type PlayRefunds, playStoreFromEnv, type VoidedPurchase } from "./play.ts";

export interface RefundDeps {
  play(): PlayRefunds | undefined;
  // True for the first caller of this UTC day only.
  claimDay(now: Date): Promise<boolean>;
  // Marks the payments as refunded and answers how many were still open.
  mark(voided: VoidedPurchase[]): Promise<number>;
  // Tells the owner (D16). Google lists refunds for 30 days only, so a check that keeps failing must not go unseen.
  alarm(problem: Problem): Promise<unknown>;
  now(): Date;
}

export async function markRefunded(sql: Sql, voided: VoidedPurchase[]): Promise<number> {
  const hashes = await Promise.all(voided.flatMap((v) => v.token ? [sha256(v.token)] : []));
  const orders = voided.flatMap((v) => v.orderId ? [v.orderId] : []);
  if (!hashes.length && !orders.length) return 0;
  return await sql.begin(async (tx) => {
    const rows = await tx`
      update deep_dive_purchases set state = 'refunded'
       where state = 'paid' and (token_hash = any(${hashes}) or order_id = any(${orders}))
      returning job_id`;
    const all = [];
    for (const row of rows) {
      if (row.job_id) all.push(...await deepDivesOf(tx as unknown as Sql, String(row.job_id)));
    }
    const jobs = all.map((one) => one.id);
    // The Deep Dive leaves the person's list, because reports are opened through the job's owner. The report itself
    // stays for others who pay for the same company. Links the person shared stop working too, as the terms say.
    if (jobs.length) {
      await tx`
        delete from report_shares s using jobs j
         where j.id = any(${jobs}) and s.report_id = j.report_id and s.created_by = j.user_id`;
      await tx`
        update kill_switch_rules k set state = 'inactive', deactivated_at = now(), updated_at = now()
          from jobs j where j.id = any(${jobs}) and k.report_id = j.report_id and k.user_id = j.user_id
           and k.state = 'active'`;
      await tx`update jobs set user_id = null where id = any(${jobs})`;
    }
    return rows.length;
  }) as number;
}

export const pgRefundDeps: RefundDeps = {
  play: playStoreFromEnv,
  // The counter table of the rate limits: one step in the database, so two timer calls cannot both be first.
  claimDay: async (now) =>
    await pgCounter("play_refunds", `${now.toISOString().slice(0, 10)}T00:00:00.000Z`) === 1,
  mark: (voided) => markRefunded(db(), voided),
  alarm: (problem) => {
    const url = alarmUrl();
    return url ? postAlarm(url, problem) : Promise.resolve();
  },
  now: () => new Date(),
};

// Never throws: a problem at Google must not stop the timer that calls it.
export async function checkRefundsQuietly(deps: RefundDeps = pgRefundDeps): Promise<void> {
  let asked = false;
  try {
    // Also while sales are switched off: Google lists a refund for 30 days only.
    const play = deps.play();
    if (!play || !(await deps.claimDay(deps.now()))) return;
    asked = true;
    const refunded = await deps.mark(await play.voided());
    logInfo("Refunds checked", { refunded });
  } catch (err) {
    logError("Refunds could not be checked", { error: err instanceof Error ? err.name : "unknown" });
    // Once a day at most, because the day is claimed by then.
    if (!asked) return;
    await deps.alarm({
      key: `refunds:${deps.now().toISOString().slice(0, 10)}`,
      title: "Thesis: refunds could not be checked",
      body:
        "Thesis could not find out which Deep Dives were paid back. It tries again tomorrow. If this comes again, " +
        "check that the service account may see financial data in the Play Console.",
    }).catch(() => undefined);
  }
}

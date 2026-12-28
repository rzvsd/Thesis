// The Deep Dives a person has, and which two reports of a company "What changed?" holds against each other (DECISIONS D34).
import { db, iso } from "../store/common.ts";
import { comparePeriods, periodOfFingerprint } from "../reports/period.ts";
import { type PeriodList, periodsFrom } from "../sec/periods.ts";
import type { CompanyHistory, QuarterHistory } from "../sec/history.ts";
import { type Change, changesBetween } from "./changes.ts";

export interface HeldDive {
  ticker: string;
  period: string;
  report_id: string;
  // The day it was paid, or made when nothing was paid.
  got_at: string;
  paid: boolean;
}

export interface Pair {
  before: HeldDive;
  after: { period: string; filed: string | null; report_id: string | null };
}

// Every finished Deep Dive of this person on a known period, of one company or of all. Not the ones on another company that
// had the symbol before. The newest one of each period.
export async function pgHeldDives(userId: string, ticker?: string): Promise<HeldDive[]> {
  const rows = await db()`
    select distinct on (j.ticker, split_part(r.fingerprint, '|', 3))
           j.ticker, r.fingerprint, r.id as report_id, p.purchased_at, coalesce(p.purchased_at, j.created_at) as got_at
      from jobs j
      join reports r on r.id = j.report_id
      left join ticker_registry t on t.symbol = j.ticker
      left join deep_dive_purchases p on p.job_id = j.id and p.state = 'paid'
     where j.user_id = ${userId} and j.type = 'deep_dive' and j.status = 'complete'
       and (${ticker ?? null}::text is null or j.ticker = ${ticker ?? null})
       and not coalesce(t.raw_payload->>'cik' is distinct from t.raw_payload->>'cik_before'
                        and j.created_at < (t.raw_payload->>'cik_changed_at')::timestamptz, false)
     order by j.ticker, split_part(r.fingerprint, '|', 3), j.created_at desc`;
  return rows.flatMap((row) => {
    const period = periodOfFingerprint(row.fingerprint ? String(row.fingerprint) : undefined);
    return period
      ? [{
        ticker: String(row.ticker),
        period,
        report_id: String(row.report_id),
        got_at: iso(row.got_at)!,
        paid: row.purchased_at !== null,
      }]
      : [];
  });
}

const isAfter = (a: string, b: string) => (comparePeriods(a, b) ?? 0) > 0;
const newestFirst = (a: HeldDive, b: HeldDive) => comparePeriods(b.period, a.period) ?? 0;

// Their newest Deep Dive against a newer report; when there is none, their last two against each other. `dives`: of one company.
export function pairOf(dives: HeldDive[], list: PeriodList): Pair | null {
  const [last, ...older] = [...dives].sort(newestFirst);
  if (!last) return null;
  const filedOf = (period: string) =>
    [...list.years, ...list.quarters].find((p) => p.period === period)?.filed ?? null;
  if (list.newest && isAfter(list.newest, last.period)) {
    return { before: last, after: { period: list.newest, filed: filedOf(list.newest), report_id: null } };
  }
  const before = older.find((one) => isAfter(last.period, one.period));
  return before
    ? { before, after: { period: last.period, filed: filedOf(last.period), report_id: last.report_id } }
    : null;
}

export interface Update extends Pair {
  // null: the figures of one of the two are not there.
  changes: Change[] | null;
}

export function updateOf(
  dives: HeldDive[],
  company: { history?: CompanyHistory | null; quarterHistory?: QuarterHistory | null },
): Update | null {
  const pair = pairOf(dives, periodsFrom(company.history, company.quarterHistory));
  return pair && { ...pair, changes: changesBetween(company, pair.before.period, pair.after.period) };
}

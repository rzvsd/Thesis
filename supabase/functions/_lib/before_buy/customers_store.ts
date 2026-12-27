// The share of the largest customer as the Deep Dive runner sent it with the year's numbers (_lib/evaluators/financials.ts).
import type { PackCustomers } from "../reports/deep_dive_v2/fact_pack.ts";
import { symbolMovedAt } from "../sec/store.ts";
import { db, iso } from "../store/common.ts";

export async function pgCustomersOf(
  ticker: string,
  fiscalYear: number,
  periodEnd: string,
): Promise<PackCustomers | null> {
  const [row] = await db()`
    select data->>'largest_customer_percent' as percent, data->>'largest_customer_percent_before' as before,
           retrieved_at
      from financial_snapshots
     where ticker = ${ticker} and period = ${`${fiscalYear}-FY`} and period_type = 'annual'`;
  const percent = Number(row?.percent ?? 0);
  if (!(percent > 0)) return null;
  // The symbol may have belonged to another company then.
  const moved = await symbolMovedAt(ticker);
  if (moved && (iso(row.retrieved_at) ?? "") < moved) return null;
  const before = Number(row.before ?? 0);
  return { status: "found", period_end: periodEnd, shares: [percent], ...(before > 0 ? { before } : {}) };
}

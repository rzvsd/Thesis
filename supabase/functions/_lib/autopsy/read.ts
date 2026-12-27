// One person's Autopsy of one company: takes what is stored, reads from the SEC only what is missing or out of date, and
// puts the page together. The large numbers file is read once for a purchase; the list of news after each new filing.
import { type CompanyResult, FIGURES_FIXED_AT } from "../sec/company.ts";
import { type SecClient, SecError } from "../sec/client.ts";
import type { MonthPrices } from "../sec/month_prices.ts";
import { type Autopsy, autopsyOf } from "./autopsy.ts";
import { type Events, eventsSince } from "./events.ts";
import { snapshotOn } from "./snapshot.ts";
import type { PurchaseRow, PurchaseStore, Work } from "./store.ts";

export interface ReadDeps {
  purchases: PurchaseStore;
  sec: SecClient;
  prices(ticker: string): Promise<MonthPrices | undefined>;
}

// Goes up when snapshot.ts, states.ts or events.ts read something in another way.
const RULES = 1;

type Found = Extract<CompanyResult, { kind: "found" }>;

// undefined: the SEC cannot be read just now and nothing is kept from before.
export async function readAutopsy(
  d: ReadDeps,
  userId: string,
  ticker: string,
  { name, row }: Found,
  purchase: PurchaseRow,
): Promise<{ autopsy: Autopsy; stale: boolean } | undefined> {
  if (!row) return undefined;
  const day = purchase.bought_on;
  const keys = {
    snapshot_key: [day, row.cik, FIGURES_FIXED_AT, RULES].join("|"),
    events_key: [day, row.cik, row.filings[0]?.accession ?? "", RULES].join("|"),
  };
  const kept = purchase.work;
  let snapshot = kept?.snapshot_key === keys.snapshot_key ? kept.snapshot : undefined;
  let events: Events | undefined = kept?.events_key === keys.events_key ? kept.events : undefined;
  let stale = false;
  const orStale = (err: unknown) => {
    if (!(err instanceof SecError)) throw err;
    stale = true;
  };
  if (!snapshot || !events) {
    await Promise.all([
      snapshot ??
        d.sec.companyFacts(row.cik).then((facts) => {
          snapshot = facts ? snapshotOn(facts, day) : { state: null, year: null, currency: null };
        }).catch(orStale),
      events ??
        d.sec.submissions(row.cik).then((list) => {
          events = eventsSince(list, row.cik, day);
        }).catch(orStale),
    ]);
  }
  const isKept = kept?.snapshot_key === keys.snapshot_key && kept.events_key === keys.events_key;
  if (snapshot && events && !isKept) {
    const work: Work = { ...keys, snapshot, events };
    await d.purchases.saveWork(userId, ticker, day, work);
  }
  // Without the numbers of that day there is nothing to compare with. News from before the newest filing will do.
  if (!snapshot) return undefined;
  const older = kept?.events_key.startsWith(`${day}|`) ? kept.events : undefined;
  const autopsy = autopsyOf(
    name,
    row,
    await d.prices(ticker),
    purchase,
    snapshot,
    events ?? older ?? { list: [], since: null },
  );
  return { autopsy, stale };
}

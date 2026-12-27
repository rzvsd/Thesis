// "The day you bought": a company as its reports showed it then. The SEC says for every number when it was filed, so the
// numbers file is cut off the evening before the purchase and read with the same rules as today's. Nothing that was
// corrected or published later can get in.
import { historyFrom, quarterHistoryFrom } from "../sec/history.ts";
import { type State, statesOf } from "./states.ts";

export interface Snapshot {
  // The newest report by then. null: the company had not filed one yet.
  state: State | null;
  // That report's last full year, to see later if it was counted anew or the share was split.
  year: { fiscal_year: number; sales: number | null; shares: number | null } | null;
  // Yearly reports of the SEC's kind for US companies. Others can have several shares in one US share.
  currency: string | null;
}

interface FactsFile {
  facts?: Record<string, Record<string, { units?: Record<string, Array<{ filed?: string }>> }>>;
}

// A copy of the lists only: the file is large, and its numbers are not changed.
export function filedBefore(companyFacts: unknown, day: string): unknown {
  const file = companyFacts as FactsFile;
  const each = <A, B>(record: Record<string, A> | undefined, make: (value: A) => B): Record<string, B> =>
    Object.fromEntries(Object.entries(record ?? {}).map(([key, value]) => [key, make(value)]));
  return {
    ...file,
    facts: each(file?.facts, (names) =>
      each(names, (name) => ({
        ...name,
        units: each(name.units, (list) => list.filter((fact) => (fact.filed ?? "") < day)),
      }))),
  };
}

export function snapshotOn(companyFacts: unknown, day: string): Snapshot {
  const facts = filedBefore(companyFacts, day);
  const history = historyFrom(facts);
  const state = statesOf(history, quarterHistoryFrom(facts)).at(-1) ?? null;
  const year = history?.years.at(-1);
  return {
    state,
    year: year ? { fiscal_year: year.fiscal_year, sales: year.revenue, shares: year.shares } : null,
    currency: history?.currency ?? null,
  };
}

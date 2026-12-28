// What the research and alerts handlers need. Tests pass a MemoryResearchStore; the api function uses
// the Postgres store, which opens its connection on the first query, never at import time.
import { db } from "../../_shared/db.ts";
import { secClient } from "../sec/client.ts";
import { pgCompanySecStore } from "../sec/store.ts";
import { PRESSURE_HISTORY, type PressureDay } from "./pressure.ts";
import { type ReportBodyReader, storageReportBodyReader } from "./ports.ts";
import { PostgresResearchStore, type ResearchStore } from "./store.ts";
import { secStressReader, type StressReader } from "./stress_companies.ts";

export interface ResearchDeps {
  store: ResearchStore;
  readReportBody: ReportBodyReader;
  readStressCompanies: StressReader;
  /** The built-in past of Market pressure, oldest first; it stands before the stored days. */
  pressurePast: PressureDay[];
}

export function defaultResearchDeps(): ResearchDeps {
  return {
    store: new PostgresResearchStore(db),
    readReportBody: storageReportBodyReader,
    readStressCompanies: secStressReader({
      store: pgCompanySecStore,
      sec: secClient(),
      now: () => new Date(),
    }),
    pressurePast: PRESSURE_HISTORY,
  };
}

// Old readJsonBody: an empty body is {}, invalid JSON throws (the old server answered 500).
export async function readJsonBody<T>(req: Request): Promise<T> {
  const text = await req.text();
  if (!text.trim()) return {} as T;
  return JSON.parse(text) as T;
}

export function requireUserId(userId: string | null): string {
  if (!userId) throw new Error("User route reached without a user id");
  return userId;
}

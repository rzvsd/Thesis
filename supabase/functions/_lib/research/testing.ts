// Test helpers for the research and alerts handlers. Not used at runtime.
import type { RouteContext } from "../../api/router.ts";
import { MemoryResearchStore } from "./memory_store.ts";
import type { ReportBodyReader } from "./ports.ts";
import type { ResearchDeps } from "./deps.ts";
import type { StressFacts } from "../sec/stress_facts.ts";
import type { StressLookup, StressReader } from "./stress_companies.ts";

export const USER = "user-1";
export const OTHER_USER = "user-2";

// NVIDIA's year to January 2026, as its yearly report gives it.
export const NVIDIA: StressFacts = {
  sic: 3674,
  year_end: "2026-01-25",
  accession: "0001045810-26-000021",
  sales: 215.94e9,
  sales_before: 26.97e9,
  equipment: 6.04e9,
  equipment_before: 1.83e9,
  operating_income: 130.39e9,
  pretax_income: 141.45e9,
  interest: 0.26e9,
  profit_abroad: 18.27e9,
  profit_at_home: 123.18e9,
  fuel: null,
  worst_fall: { year_end: "2020-01-26", change: -0.068 },
  years_compared: 16,
};

// NVDA has figures, FUND has none, everything else could not be read.
export const testStressReader: StressReader = (tickers) =>
  Promise.resolve(
    new Map(tickers.map((t): [string, StressLookup] => [
      t,
      t === "NVDA"
        ? { facts: NVIDIA, reportUrl: "https://www.sec.gov/nvda.htm" }
        : t === "FUND"
        ? "none"
        : "waiting",
    ])),
  );

export function memoryDeps(readReportBody?: ReportBodyReader): ResearchDeps & { store: MemoryResearchStore } {
  return {
    store: new MemoryResearchStore(),
    readReportBody: readReportBody ?? (() => Promise.resolve(undefined)),
    readStressCompanies: testStressReader,
    pressurePast: [],
  };
}

export interface CallOptions {
  method?: string;
  path: string;
  params?: Record<string, string>;
  body?: unknown;
  userId?: string;
}

type Handler = (ctx: RouteContext) => Promise<Response> | Response;

export async function call(
  handler: Handler,
  opts: CallOptions,
): Promise<{ status: number; body: Json }> {
  const url = new URL(`http://x${opts.path}`);
  const init: RequestInit = { method: opts.method ?? "GET" };
  if (opts.body !== undefined) {
    init.body = typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body);
    init.headers = { "content-type": "application/json" };
  }
  const res = await handler({
    req: new Request(url, init),
    url,
    path: url.pathname,
    params: opts.params ?? {},
    auth: { mode: "user", userId: opts.userId ?? USER, accessToken: "t" },
  });
  return { status: res.status, body: await res.json() };
}

// deno-lint-ignore no-explicit-any
export type Json = any;

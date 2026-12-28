// Feature "companies": what the free app shows for any US company without a Deep Dive (DECISIONS D8).
// Key numbers and filings come straight from the SEC (_lib/sec), the note and the checks (checks.ts) are the user's own.
import { freeTickers, salesOpen } from "../../../_lib/billing/deep_dive_sales.ts";
import { pgCustomersOf } from "../../../_lib/before_buy/customers_store.ts";
import { pgBudget } from "../../../_lib/autopsy/ai.ts";
import { pgPurchaseStore } from "../../../_lib/autopsy/store.ts";
import { eightChecksFrom } from "../../../_lib/checks/eight.ts";
import { financialKind } from "../../../_lib/sec/financial.ts";
import { pgCheckStore } from "../../../_lib/checks/store_pg.ts";
import { env } from "../../../_shared/env.ts";
import { soldAs } from "../../../_lib/jobs/number_check.ts";
import { jobsDeps } from "../../../_lib/jobs/wiring.ts";
import { pgHeldDives } from "../../../_lib/what_changed/dives.ts";
import { apiError, json } from "../../../_shared/http.ts";
import { PostgresEvaluatorStore } from "../../../_lib/evaluators/store_pg.ts";
import { makeDeps } from "../../../_lib/evaluators/deps.ts";
import { secClient } from "../../../_lib/sec/client.ts";
import { pgInsiderStore } from "../../../_lib/sec/insider_store.ts";
import { fetchReport, insiderTradesOn, readInsiders } from "../../../_lib/sec/insider_trades.ts";
import { monthPricesOn } from "../../../_lib/sec/month_prices.ts";
import { pgMonthPriceStore } from "../../../_lib/sec/month_prices_pg.ts";
import {
  type CompanyDeps,
  type CompanyResult,
  readCompany,
  readUnlisted,
} from "../../../_lib/sec/company.ts";
import { pgFollowStore } from "../../../_lib/sec/follows_pg.ts";
import { isBehind, periodsFrom } from "../../../_lib/sec/periods.ts";
import { pgCompanySecStore } from "../../../_lib/sec/store.ts";
import { type SweepDeps, sweepFilings } from "../../../_lib/sec/sweep.ts";
import { db } from "../../../_shared/db.ts";
import {
  type CompanyNote,
  deleteCompanyNote,
  getCompanyNote,
  listCompanyNotes,
  saveCompanyNote,
} from "../../../_lib/store/company_notes.ts";
import {
  badNoteBase,
  type NoteBase,
  noteChanged,
  type NoteSaved,
  readNoteBase,
} from "../../../_lib/store/note_base.ts";
import { getNotificationPreferences } from "../../../_lib/store/profile.ts";
import { isSupportedTicker, normalizeTicker } from "../../../_lib/store/tickers.ts";
import type { FeatureModule, Route, RouteContext } from "../../router.ts";
import { generalLimit, readJsonBody, validationFailed } from "../user/http.ts";
import { type BeforeBuyDeps, beforeBuyRoutes } from "./before_buy.ts";
import { autopsyAi, type AutopsyDeps, autopsyRoutes } from "./autopsy.ts";
import { type ChecksDeps, checksRoutes } from "./checks.ts";
import { type InsidersDeps, insidersRoutes } from "./insiders.ts";
import { type PricesDeps, pricesRoutes } from "./prices.ts";
import { type WhatChangedDeps, whatChangedRoutes } from "./what_changed.ts";

export interface CompaniesDeps extends BeforeBuyDeps, ChecksDeps, InsidersDeps, PricesDeps, WhatChangedDeps {
  company: (ticker: string) => Promise<CompanyResult>;
  // A company that has left the list, from the kept copy.
  unlisted?: (ticker: string) => ReturnType<typeof readUnlisted>;
  isSupported(ticker: string): Promise<boolean>;
  notes: {
    list(userId: string): Promise<CompanyNote[]>;
    get(userId: string, ticker: string): Promise<CompanyNote | undefined>;
    save(
      userId: string,
      ticker: string,
      content: string,
      base?: NoteBase,
    ): Promise<NoteSaved<CompanyNote>>;
    remove(userId: string, ticker: string, base?: NoteBase): Promise<CompanyNote | undefined>;
  };
  sweep: (checksAfter?: string) => ReturnType<typeof sweepFilings>;
  autopsy: Omit<AutopsyDeps, "limit" | "company" | "unlisted" | "now">;
}

export const MAX_NOTE_LENGTH = 10_000;
const DEFAULT_REFRESH_HOURS = 6;

function refreshMs(): number {
  const hours = Number(env("COMPANY_REFRESH_HOURS"));
  return (Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_REFRESH_HOURS) * 3600_000;
}

function pgDeps(): CompaniesDeps {
  const sec: CompanyDeps = { store: pgCompanySecStore, sec: secClient(), now: () => new Date() };
  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const sweepDeps = (): SweepDeps => ({
    ...sec,
    follows: pgFollowStore,
    checks: pgCheckStore,
    alerts: makeDeps(new PostgresEvaluatorStore(db)),
    pause,
  });
  return {
    limit: generalLimit,
    company: (ticker) => readCompany(sec, ticker, refreshMs(), { withHistory: true }),
    unlisted: (ticker) => readUnlisted(sec, ticker),
    companyForChecks: async (ticker) => {
      const found = await readCompany(sec, ticker, refreshMs(), { withChecks: true });
      return found.kind === "found" ? found : await readUnlisted(sec, ticker) ?? found;
    },
    companyBeforeBuy: (ticker) => readCompany(sec, ticker, refreshMs(), { withBeforeBuy: true }),
    customersOf: pgCustomersOf,
    isPriced: (ticker) => salesOpen() && !freeTickers().includes(ticker),
    checks: pgCheckStore,
    alertsOn: async (userId) => {
      const saved = await getNotificationPreferences(userId);
      return saved.find((p) => p.type === "filing_change")?.enabled ?? true;
    },
    insidersOn: insiderTradesOn,
    insiders: (ticker) =>
      readInsiders(
        {
          store: pgInsiderStore,
          company: pgCompanySecStore.company,
          submissions: sec.sec.submissions,
          report: fetchReport,
          now: sec.now,
          pause,
        },
        ticker,
      ),
    pricesOn: monthPricesOn,
    heldDives: pgHeldDives,
    soldAs: (ticker, period, held) => soldAs(jobsDeps(), ticker, period, held.map((dive) => dive.period)),
    prices: pgMonthPriceStore,
    now: sec.now,
    isSupported: isSupportedTicker,
    notes: {
      list: listCompanyNotes,
      get: getCompanyNote,
      save: saveCompanyNote,
      remove: deleteCompanyNote,
    },
    sweep: (checksAfter) => sweepFilings(sweepDeps(), checksAfter),
    autopsy: {
      purchases: pgPurchaseStore,
      sec: sec.sec,
      prices: (ticker) => monthPricesOn() ? pgMonthPriceStore.get(ticker) : Promise.resolve(undefined),
      ai: autopsyAi(pgBudget),
    },
  };
}

const notFound = () => apiError(404, "ticker_not_found", "Thesis does not know this company.");
const badTicker = () => validationFailed("ticker must be a valid US symbol.");

export function companiesRoutes(given?: CompaniesDeps): Route[] {
  let built: CompaniesDeps | undefined = given;
  const deps = () => built ??= pgDeps();

  const company = async ({ req, params }: RouteContext) => {
    const limited = await deps().limit(req, "/v1/companies/:ticker");
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return badTicker();
    const listed = await deps().company(ticker);
    const result = listed.kind === "found" ? listed : await deps().unlisted?.(ticker);
    if (!result) return notFound();
    const { row } = result;
    return json({
      data: {
        ticker,
        company_name: result.name,
        exchange: result.exchange,
        key_numbers: row?.keyNumbers ?? null,
        // Up to eleven years, as a Deep Dive counts them: for Compare and the DCF tool.
        history: row?.history ?? null,
        // Up to twelve quarters. null: the company gives none.
        quarter_history: row?.quarterHistory ?? null,
        // The eight yes/no questions (D31). null: too few yearly figures.
        eight_checks: eightChecksFrom(row?.keyNumbers, row?.history, financialKind(row?.stress?.sic)),
        filings: row?.filings ?? [],
        // The SEC could not be read just now: what is shown is older, or nothing yet.
        sec_unavailable: result.stale,
        updated_at: row?.filingsFetchedAt ?? null,
        // false: it was bought or has a new symbol. What is shown is the last copy, and nothing new comes.
        listed: listed.kind === "found",
        // The day that was noticed.
        unlisted_since: result.unlistedSince ?? null,
        source: "SEC EDGAR",
      },
    });
  };

  // What a person can pick a Deep Dive on.
  const periods = async ({ req, params }: RouteContext) => {
    const limited = await deps().limit(req, "/v1/companies/:ticker/periods");
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return badTicker();
    const result = await deps().company(ticker);
    if (result.kind === "unknown") return notFound();
    const list = periodsFrom(result.row?.history, result.row?.quarterHistory);
    const { newest, years, quarters } = list;
    return json({
      data: {
        ticker,
        company: result.name,
        newest,
        years,
        quarters,
        sec_unavailable: result.stale,
        // A newer report is out, but the SEC does not have its numbers yet, so it is not in the lists.
        behind: isBehind(list, result.row?.filings ?? []),
      },
    });
  };

  const listNotes = async ({ req, auth }: RouteContext) => {
    const limited = await deps().limit(req, "/v1/notes");
    if (limited) return limited;
    return json({ data: await deps().notes.list(auth.userId!) });
  };

  const getNote = async ({ req, auth, params }: RouteContext) => {
    const limited = await deps().limit(req, "/v1/companies/:ticker/note");
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return badTicker();
    const note = await deps().notes.get(auth.userId!, ticker);
    // No note yet is an empty note, not an error.
    return json({ data: note ?? { ticker, content: "", updated_at: null } });
  };

  const putNote = async ({ req, auth, params }: RouteContext) => {
    const limited = await deps().limit(req, "/v1/companies/:ticker/note");
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return badTicker();
    const read = await readJsonBody(req);
    if (!read.ok) return read.response;
    const raw = read.body.content;
    if (typeof raw !== "string") return validationFailed("content must be a string.");
    const content = raw.trim();
    if (content.length > MAX_NOTE_LENGTH) {
      return validationFailed(`content must be at most ${MAX_NOTE_LENGTH} characters.`);
    }
    const seen = readNoteBase(read.body);
    if (!seen.ok) return badNoteBase();
    // Clearing a note removes it, also for a company that has since left the list.
    if (!content) {
      const kept = await deps().notes.remove(auth.userId!, ticker, seen.base);
      if (kept) return noteChanged(kept);
      return json({ data: { ticker, content: "", updated_at: null } });
    }
    // A person's own note stays open when the company has left the list.
    if (!(await deps().isSupported(ticker)) && !(await deps().unlisted?.(ticker))) return notFound();
    const { saved, note } = await deps().notes.save(auth.userId!, ticker, content, seen.base);
    return saved ? json({ data: note }) : noteChanged(note);
  };

  return [
    { method: "GET", path: "/v1/companies/:ticker", auth: "user", handler: company },
    { method: "GET", path: "/v1/companies/:ticker/periods", auth: "user", handler: periods },
    { method: "GET", path: "/v1/companies/:ticker/note", auth: "user", handler: getNote },
    { method: "PUT", path: "/v1/companies/:ticker/note", auth: "user", handler: putNote },
    ...beforeBuyRoutes(deps),
    ...checksRoutes(deps),
    ...insidersRoutes(deps),
    ...pricesRoutes(deps),
    ...whatChangedRoutes(deps),
    ...autopsyRoutes(() => {
      const { limit, company, unlisted, now, autopsy } = deps();
      return { limit, company, unlisted, now, ...autopsy };
    }),
    { method: "GET", path: "/v1/notes", auth: "user", handler: listNotes },
    {
      method: "POST",
      path: "/internal/filings/sweep",
      auth: "internal",
      handler: async ({ req }) => {
        const read = await readJsonBody(req);
        const after = read.ok ? read.body.checks_after : undefined;
        return json({ status: "ok", ...(await deps().sweep(typeof after === "string" ? after : undefined)) });
      },
    },
  ];
}

export const feature: FeatureModule = { name: "companies", owner: "M1", routes: companiesRoutes() };

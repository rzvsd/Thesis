// GET /v1/companies/:ticker/what-changed: the company at the person's last Deep Dive against its newest report
// (_lib/what_changed, DECISIONS D35). Which warning sign is new, and the numbers, come with the Deep Dive on that report.
import { type HeldDive, updateOf } from "../../../_lib/what_changed/dives.ts";
import type { CompanyResult, readUnlisted } from "../../../_lib/sec/company.ts";
import { normalizeTicker } from "../../../_lib/store/tickers.ts";
import { plainName } from "../../../_lib/today/company_words.ts";
import { apiError, json } from "../../../_shared/http.ts";
import type { ProductId } from "../../../_lib/billing/products.ts";
import type { Route, RouteContext } from "../../router.ts";
import { type Limiter, validationFailed } from "../user/http.ts";

export interface WhatChangedDeps {
  limit: Limiter;
  company: (ticker: string) => Promise<CompanyResult>;
  unlisted?: (ticker: string) => ReturnType<typeof readUnlisted>;
  heldDives: (userId: string, ticker: string) => Promise<HeldDive[]>;
  // What the Deep Dive on that period is sold as; null: it costs nothing. "refused": it is on sale, but not this one now.
  soldAs: (ticker: string, period: string, held: HeldDive[]) => Promise<ProductId | null | "refused">;
}

const PATH = "/v1/companies/:ticker/what-changed";

export function whatChangedRoutes(deps: () => WhatChangedDeps): Route[] {
  const get = async ({ req, params, auth }: RouteContext) => {
    const limited = await deps().limit(req, PATH);
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return validationFailed("ticker must be a valid US symbol.");
    const dives = await deps().heldDives(auth.userId!, ticker);
    const nothing = () => json({ data: { ticker, update: null } });
    if (!dives.length) return nothing();
    const listed = await deps().company(ticker);
    const result = listed.kind === "found" ? listed : await deps().unlisted?.(ticker);
    if (!result) return apiError(404, "ticker_not_found", "Thesis does not know this company.");
    const update = updateOf(dives, {
      history: result.row?.history,
      quarterHistory: result.row?.quarterHistory,
      stress: result.row?.stress,
    });
    if (!update) return nothing();
    const { before, after, changes } = update;
    const isTheirs = after.report_id !== null;
    // A company that has left the list starts nothing new.
    if (!isTheirs && listed.kind !== "found") return nothing();
    const product = isTheirs ? null : await deps().soldAs(ticker, after.period, dives);
    return json({
      data: {
        ticker,
        company: plainName(ticker, result.name),
        update: {
          before: {
            period: before.period,
            report_id: before.report_id,
            got_at: before.got_at,
            paid: before.paid,
          },
          after,
          changes: changes?.map(({ detail, ...change }) => isTheirs ? { ...change, detail } : change) ?? null,
          // What to buy it as in Google Play. null: free, or theirs already.
          product: product === "refused" ? null : product,
          // false: there is no Deep Dive on it to have now.
          available: product !== "refused",
        },
        sec_unavailable: result.stale,
      },
    });
  };
  return [{ method: "GET", path: PATH, auth: "user", handler: get }];
}

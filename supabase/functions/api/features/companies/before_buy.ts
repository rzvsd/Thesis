// GET /v1/companies/:ticker/before-you-buy: the free part of the sceptic before you buy (_lib/before_buy, DECISIONS D24).
import { withCustomer } from "../../../_lib/before_buy/free.ts";
import type { PackCustomers } from "../../../_lib/reports/deep_dive_v2/fact_pack.ts";
import type { CompanyResult, readUnlisted } from "../../../_lib/sec/company.ts";
import { normalizeTicker } from "../../../_lib/store/tickers.ts";
import { plainName } from "../../../_lib/today/company_words.ts";
import { apiError, json } from "../../../_shared/http.ts";
import type { Route, RouteContext } from "../../router.ts";
import { type Limiter, validationFailed } from "../user/http.ts";

export interface BeforeBuyDeps {
  limit: Limiter;
  companyBeforeBuy: (ticker: string) => Promise<CompanyResult>;
  unlisted?: (ticker: string) => ReturnType<typeof readUnlisted>;
  // Whether its Deep Dive costs money now. That of a bank is not sold then (D34), so the page promises no answers.
  isPriced?: (ticker: string) => boolean;
  // The share of the largest customer in that fiscal year, from a Deep Dive that was made. null: not known.
  customersOf: (ticker: string, fiscalYear: number, periodEnd: string) => Promise<PackCustomers | null>;
}

const PATH = "/v1/companies/:ticker/before-you-buy";

export function beforeBuyRoutes(deps: () => BeforeBuyDeps): Route[] {
  const get = async ({ req, params }: RouteContext) => {
    const limited = await deps().limit(req, PATH);
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return validationFailed("ticker must be a valid US symbol.");
    const listed = await deps().companyBeforeBuy(ticker);
    const result = listed.kind === "found" ? listed : await deps().unlisted?.(ticker);
    if (!result) return apiError(404, "ticker_not_found", "Thesis does not know this company.");
    const free = result.row?.beforeBuy;
    if (!free) {
      // Read, and there are none (a fund; the copy keeps nothing for it but when it was read). A company that left the
      // list, or that the SEC has no file for, is not read again. All others: the numbers could not be read now.
      const { row, stale } = result;
      const isEmpty = !stale && (!row || (!row.keyNumbers && !!row.numbersFetchedAt));
      const isRead = free === null || isEmpty || result.unlistedSince !== undefined || result.noFile;
      return isRead
        ? apiError(404, "no_numbers", "Thesis has no yearly numbers for this company.")
        : apiError(503, "sec_unavailable", "The SEC can't be reached right now. Try again in a minute.");
    }
    const { fact, questions } = withCustomer(
      free,
      await deps().customersOf(ticker, free.fiscal_year, free.period_end),
    );
    return json({
      data: {
        ticker,
        company: plainName(ticker, result.name),
        ...free,
        kind: free.kind ?? null,
        fact,
        questions: free.kind && deps().isPriced?.(ticker) ? [] : questions,
        sec_unavailable: result.stale,
      },
    });
  };
  return [{ method: "GET", path: PATH, auth: "user", handler: get }];
}

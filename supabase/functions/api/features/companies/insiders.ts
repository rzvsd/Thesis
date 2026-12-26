// GET /v1/companies/:ticker/insiders: "Boss trades", what a company's bosses and board members bought and sold of its
// shares in the last twelve months, by job (_lib/sec/insider_trades.ts).
import type { InsiderAnswer } from "../../../_lib/sec/insider_trades.ts";
import { normalizeTicker } from "../../../_lib/store/tickers.ts";
import { apiError, json } from "../../../_shared/http.ts";
import type { Route, RouteContext } from "../../router.ts";
import { type Limiter, validationFailed } from "../user/http.ts";

export interface InsidersDeps {
  limit: Limiter;
  insidersOn: () => boolean;
  // undefined: not a company Thesis knows.
  insiders: (ticker: string) => Promise<InsiderAnswer | undefined>;
}

const PATH = "/v1/companies/:ticker/insiders";

export function insidersRoutes(deps: () => InsidersDeps): Route[] {
  const get = async ({ req, params }: RouteContext) => {
    const limited = await deps().limit(req, PATH);
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return validationFailed("ticker must be a valid US symbol.");
    // Switched off is an answer, so the app hides the section and shows no error.
    if (!deps().insidersOn()) return json({ data: { ticker, enabled: false } });
    const answer = await deps().insiders(ticker);
    if (!answer) return apiError(404, "ticker_not_found", "Thesis does not know this company.");
    return json({ data: { ticker, enabled: true, ...answer, source: "SEC EDGAR" } });
  };
  return [{ method: "GET", path: PATH, auth: "user", handler: get }];
}

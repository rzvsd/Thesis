// GET /v1/companies/:ticker/prices: one share price a month, with the price against the yearly profit.
// GET /internal/data/month-prices and POST .../ingest: the job that brings the prices (jobs/data/run_sec_prices.py).
import type { CompanyResult } from "../../../_lib/sec/company.ts";
import {
  type MonthPriceStore,
  monthPriceView,
  parseMonthPrices,
  SEC_PRICES_URL,
} from "../../../_lib/sec/month_prices.ts";
import { normalizeTicker } from "../../../_lib/store/tickers.ts";
import { json } from "../../../_shared/http.ts";
import { logInfo } from "../../../_shared/log.ts";
import type { Route, RouteContext } from "../../router.ts";
import { type Limiter, readJsonBody, validationFailed } from "../user/http.ts";

export interface PricesDeps {
  limit: Limiter;
  pricesOn: () => boolean;
  prices: MonthPriceStore;
  company: (ticker: string) => Promise<CompanyResult>;
  now: () => Date;
}

const PATH = "/v1/companies/:ticker/prices";
const JOB_PATH = "/internal/data/month-prices";

export function pricesRoutes(deps: () => PricesDeps): Route[] {
  const get = async ({ req, params }: RouteContext) => {
    const limited = await deps().limit(req, PATH);
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return validationFailed("ticker must be a valid US symbol.");
    // No chart is an answer, not an error: the app leaves the section out.
    const stored = deps().pricesOn() ? await deps().prices.get(ticker) : undefined;
    if (!stored) return json({ data: { ticker, prices: null } });
    const company = await deps().company(ticker);
    const row = company.kind === "found" ? company.row : undefined;
    const prices = monthPriceView(stored, row, deps().now()) ?? null;
    return json({ data: { ticker, prices, source: "SEC", source_url: SEC_PRICES_URL } });
  };

  const jobRead = async () =>
    json(
      deps().pricesOn()
        ? { enabled: true, file: await deps().prices.file(), companies: await deps().prices.companies() }
        : { enabled: false },
    );

  const jobSend = async ({ req }: RouteContext) => {
    const read = await readJsonBody(req);
    if (!read.ok) return read.response;
    const parsed = parseMonthPrices(read.body);
    if (typeof parsed === "string") return validationFailed(parsed);
    if (!deps().pricesOn()) return json({ status: "off", stored: 0 });
    const stored = await deps().prices.save(parsed.file, parsed.rows);
    if (parsed.last) await deps().prices.finish(parsed.file);
    logInfo("Month prices stored", { file: parsed.file, stored, last: parsed.last });
    return json({ status: "ok", stored });
  };

  return [
    { method: "GET", path: PATH, auth: "user", handler: get },
    { method: "GET", path: JOB_PATH, auth: "internal", handler: jobRead },
    { method: "POST", path: `${JOB_PATH}/ingest`, auth: "internal", handler: jobSend },
  ];
}

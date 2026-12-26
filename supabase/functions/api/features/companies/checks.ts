// GET and PUT /v1/companies/:ticker/checks: the lines a person sets for a company, and how they stand on its newest
// official numbers. A person does not have to follow the company.
import { seenPeriod } from "../../../_lib/checks/alerts.ts";
import { type Metric, METRICS, notReported, unitOf } from "../../../_lib/checks/metrics.ts";
import { type Check, evaluate, MAX_CHECKS, parseChecks } from "../../../_lib/checks/rules.ts";
import type { CheckStore } from "../../../_lib/checks/store_pg.ts";
import { type CompanyResult, numbersBehind } from "../../../_lib/sec/company.ts";
import { normalizeTicker } from "../../../_lib/store/tickers.ts";
import { apiError, json } from "../../../_shared/http.ts";
import type { Route, RouteContext } from "../../router.ts";
import { type Limiter, readJsonBody, validationFailed } from "../user/http.ts";

export interface ChecksDeps {
  limit: Limiter;
  checks: Pick<CheckStore, "get" | "save">;
  // The company with its check figures, also when the copy kept here is from before they were.
  companyForChecks: (ticker: string) => Promise<CompanyResult>;
  // Whether the person gets the alerts about new results.
  alertsOn: (userId: string) => Promise<boolean>;
}

const PATH = "/v1/companies/:ticker/checks";
const notFound = () => apiError(404, "ticker_not_found", "Thesis does not know this company.");
const badTicker = () => validationFailed("ticker must be a valid US symbol.");

export function checksRoutes(deps: () => ChecksDeps): Route[] {
  type Found = Extract<CompanyResult, { kind: "found" }>;
  const answer = async (userId: string, ticker: string, checks: Check[], { row }: Found) => {
    const figures = row?.checks;
    const figure = (metric: Metric) =>
      figures?.metrics.find((m) => m.metric === metric) ?? notReported(metric);
    return json({
      data: {
        ticker,
        checks: evaluate(checks, figures),
        metrics: METRICS.map((metric) => {
          const { metric: name, ...now } = figure(metric);
          return { metric: name, unit: unitOf(metric), ...now };
        }),
        currency: figures?.currency ?? row?.keyNumbers?.currency ?? "USD",
        max_checks: MAX_CHECKS,
        alerts: await deps().alertsOn(userId),
        behind: !!row && numbersBehind(row),
      },
    });
  };

  const get = async ({ req, auth, params }: RouteContext) => {
    const limited = await deps().limit(req, PATH);
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return badTicker();
    const company = await deps().companyForChecks(ticker);
    if (company.kind === "unknown") return notFound();
    return answer(auth.userId!, ticker, await deps().checks.get(auth.userId!, ticker), company);
  };

  const put = async ({ req, auth, params }: RouteContext) => {
    const limited = await deps().limit(req, PATH);
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return badTicker();
    const read = await readJsonBody(req);
    if (!read.ok) return read.response;
    const checks = parseChecks(read.body.checks, await deps().checks.get(auth.userId!, ticker));
    if (typeof checks === "string") return validationFailed(checks);
    // Removing works also for a company that has since left the list.
    if (checks.length === 0) await deps().checks.save(auth.userId!, ticker, [], null);
    const company = await deps().companyForChecks(ticker);
    if (company.kind === "unknown") return notFound();
    // The results of today are seen now: only later ones bring an alert.
    if (checks.length > 0) await deps().checks.save(auth.userId!, ticker, checks, seenPeriod(company));
    return answer(auth.userId!, ticker, checks, company);
  };

  return [
    { method: "GET", path: PATH, auth: "user", handler: get },
    { method: "PUT", path: PATH, auth: "user", handler: put },
  ];
}

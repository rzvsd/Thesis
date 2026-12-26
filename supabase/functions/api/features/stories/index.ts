// Feature "stories": one short story a week about each company a person has a Deep Dive for (DECISIONS D19).
// GET /v1/stories is for the app; the two internal routes are for the Sunday job (jobs/stories).
import { apiError, json } from "../../../_shared/http.ts";
import { secClient } from "../../../_lib/sec/client.ts";
import { pgInsiderStore } from "../../../_lib/sec/insider_store.ts";
import { insiderTradesOn } from "../../../_lib/sec/insider_trades.ts";
import { pgCompanySecStore } from "../../../_lib/sec/store.ts";
import { normalizeTicker } from "../../../_lib/store/tickers.ts";
import { pgStoryStore } from "../../../_lib/stories/store.ts";
import { saveStory, type StoriesDeps, storiesFor, storyWork } from "../../../_lib/stories/stories.ts";
import type { FeatureModule, Route, RouteContext } from "../../router.ts";
import { generalLimit, type Limiter, readJsonBody, validationFailed } from "../user/http.ts";

const pgDeps = (): StoriesDeps => ({
  store: pgCompanySecStore,
  sec: secClient(),
  now: () => new Date(),
  stories: pgStoryStore,
  insiders: pgInsiderStore,
  insidersOn: insiderTradesOn,
});

const words = (value: unknown) => typeof value === "string" ? value.trim() : "";

export function storiesRoutes(given?: StoriesDeps, limit: Limiter = generalLimit): Route[] {
  const deps = () => given ?? pgDeps();

  const mine = async ({ req, auth }: RouteContext) => {
    const limited = await limit(req, "/v1/stories");
    if (limited) return limited;
    return json({ data: await storiesFor(deps(), auth.userId!) });
  };

  const work = async ({ url }: RouteContext) => {
    const after = words(url.searchParams.get("after"));
    if (after && !normalizeTicker(after)) return validationFailed("after must be a ticker.");
    return json({ data: await storyWork(deps(), after) });
  };

  const save = async ({ req }: RouteContext) => {
    const read = await readJsonBody(req);
    if (!read.ok) return read.response;
    const { body } = read;
    const ticker = normalizeTicker(words(body.ticker));
    const factKey = words(body.fact_key) || null;
    const reportUrl = words(body.report_url) || null;
    if (
      !ticker || !/^\d{4}-\d{2}-\d{2}$/.test(words(body.week)) || (factKey === null) === (reportUrl === null)
    ) {
      return validationFailed("ticker, week and either fact_key or report_url are needed.");
    }
    const saved = await saveStory(deps(), {
      ticker,
      week: words(body.week),
      fact_key: factKey,
      report_url: reportUrl,
      headline: words(body.headline),
      text: words(body.text),
      figure: words(body.figure) || null,
      model: words(body.model).slice(0, 120),
      dry_run: body.dry_run === true,
    });
    // The job shows the problem to the AI and asks once more.
    if (!saved.ok) return apiError(422, "story_refused", saved.problem);
    return json({ data: { stored: saved.stored, figure: saved.figure, source: saved.source } });
  };

  return [
    { method: "GET", path: "/v1/stories", auth: "user", handler: mine },
    { method: "GET", path: "/internal/stories/work", auth: "internal", handler: work },
    { method: "POST", path: "/internal/stories", auth: "internal", handler: save },
  ];
}

export const feature: FeatureModule = { name: "stories", owner: "M1", routes: storiesRoutes() };

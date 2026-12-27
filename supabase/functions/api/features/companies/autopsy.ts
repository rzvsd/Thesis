// GET, PUT and DELETE /v1/companies/:ticker/autopsy: "What happened since I bought?" (DECISIONS D25). A person says when
// they bought a share; the page compares the company as its reports showed it then with today. Somebody who bought more
// than once has one page for each day (`?day=`).
// POST .../autopsy/story: the same told in a few sentences by an AI. Asked for apart, so the page never waits for it.
import { aiOn, askWithin, type Budget } from "../../../_lib/autopsy/ai.ts";
import type { Autopsy } from "../../../_lib/autopsy/autopsy.ts";
import { readAutopsy, type ReadDeps } from "../../../_lib/autopsy/read.ts";
import { MAX_DAYS, type Purchase, type PurchaseRow } from "../../../_lib/autopsy/store.ts";
import { type Ask, factsOf, NoAnswer, writeStory } from "../../../_lib/autopsy/story.ts";
import { background } from "../../../_lib/jobs/wiring.ts";
import type { CompanyResult } from "../../../_lib/sec/company.ts";
import { type LimitRule, underKeyedLimit } from "../../../_lib/store/rate_limit.ts";
import { normalizeTicker } from "../../../_lib/store/tickers.ts";
import { plainName } from "../../../_lib/today/company_words.ts";
import { apiError, json } from "../../../_shared/http.ts";
import { logError, logInfo } from "../../../_shared/log.ts";
import type { Route, RouteContext } from "../../router.ts";
import { type Limiter, readJsonBody, validationFailed } from "../user/http.ts";

export interface AutopsyDeps extends ReadDeps {
  limit: Limiter;
  company: (ticker: string) => Promise<CompanyResult>;
  unlisted?: (ticker: string) => Promise<Extract<CompanyResult, { kind: "found" }> | undefined>;
  now: () => Date;
  ai: {
    on(): boolean;
    ask: Ask;
    // Whether this person may have one more text today.
    mayAsk(userId: string): Promise<boolean>;
    // How long an answer waits for the text. The app gives up after 10 seconds, and the way there and back takes 2 or 3.
    waitMs: number;
  };
}

const PATH = "/v1/companies/:ticker/autopsy";
export const MAX_REASON = 1000;
const FIRST_DAY = "2010-01-01";
const DAY_MS = 86_400_000;
const STORIES_A_DAY: LimitRule = { bucket: "autopsy_story", max: 10, windowSeconds: 86_400 };

export const autopsyAi = (budget: Budget): AutopsyDeps["ai"] => ({
  on: aiOn,
  ask: askWithin(budget),
  mayAsk: (userId) => underKeyedLimit(STORIES_A_DAY, userId),
  waitMs: 5_000,
});

const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
const isPrice = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0.0001 && value <= 10_000_000;

// What a person typed. A string says what is wrong.
export function parsePurchase(
  body: Record<string, unknown>,
  before: PurchaseRow | undefined,
  now: Date,
): Purchase | string {
  const { bought_on, paid = null, reason = "", price_now = null } = body;
  if (!isDay(bought_on)) return "bought_on must be a day like 2025-01-31.";
  // Somewhere on earth it is already tomorrow.
  if (bought_on > new Date(now.getTime() + DAY_MS).toISOString().slice(0, 10)) {
    return "The day you bought cannot be in the future.";
  }
  if (bought_on < FIRST_DAY) return "Thesis can look back to 2010 at most.";
  if (paid !== null && !isPrice(paid)) return "paid must be a price above zero, or null.";
  if (price_now !== null && !isPrice(price_now)) return "price_now must be a price above zero, or null.";
  if (typeof reason !== "string" || reason.trim().length > MAX_REASON) {
    return `reason must be a text of at most ${MAX_REASON} characters.`;
  }
  const today = now.toISOString().slice(0, 10);
  const words = reason.trim();
  return {
    bought_on,
    paid,
    reason: words,
    reason_on: !words ? null : words === before?.reason ? before.reason_on : today,
    price_now,
    price_now_on: price_now === null ? null : price_now === before?.price_now ? before.price_now_on : today,
  };
}

async function keyOf(facts: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(facts));
  return [...new Uint8Array(hash)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Before the first new report there is nothing to tell.
const isTellable = (a: Autopsy) => !!a.price && a.numbers.length > 0;

export function autopsyRoutes(deps: () => AutopsyDeps): Route[] {
  type Found = Extract<CompanyResult, { kind: "found" }>;
  const find = async (
    { req, params }: RouteContext,
  ): Promise<{ ticker: string; found: Found } | Response> => {
    const limited = await deps().limit(req, PATH);
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return validationFailed("ticker must be a valid US symbol.");
    const listed = await deps().company(ticker);
    const found = listed.kind === "found" ? listed : await deps().unlisted?.(ticker);
    if (!found) return apiError(404, "ticker_not_found", "Thesis does not know this company.");
    return { ticker, found: { ...found, name: plainName(ticker, found.name) } };
  };

  // The purchase of that day, else the newest one.
  const rowOf = async (userId: string, ticker: string, day: string | null, days: string[]) => {
    const at = day && days.includes(day) ? day : days.at(-1);
    return at ? await deps().purchases.get(userId, ticker, at) : undefined;
  };

  const answer = async (userId: string, ticker: string, found: Found, day: string | null) => {
    const days = await deps().purchases.days(userId, ticker);
    const row = await rowOf(userId, ticker, day, days);
    const read = row && await readAutopsy(deps(), userId, ticker, found, row);
    const autopsy = read?.autopsy ?? null;
    const isNew = !!autopsy && isTellable(autopsy) &&
      row!.story?.key !== await keyOf(factsOf(found.name, autopsy));
    const prices = await deps().prices(ticker);
    return json({
      data: {
        ticker,
        company: found.name,
        // Every day the person bought it, oldest first.
        days,
        purchase: row
          ? {
            bought_on: row.bought_on,
            paid: row.paid,
            reason: row.reason,
            reason_on: row.reason_on,
            price_now: row.price_now,
            price_now_on: row.price_now_on,
          }
          : null,
        autopsy,
        story: isNew ? null : row?.story?.story ?? null,
        // The app then asks for the text.
        story_waiting: isNew && deps().ai.on(),
        // The days there are prices for without typing one.
        prices: prices?.points.length ? { from: prices.points[0][0], to: prices.points.at(-1)![0] } : null,
        sec_unavailable: !!row && (!read || read.stale),
      },
    });
  };

  const get = async (c: RouteContext) => {
    const at = await find(c);
    return at instanceof Response
      ? at
      : answer(c.auth.userId!, at.ticker, at.found, c.url.searchParams.get("day"));
  };

  const put = async (c: RouteContext) => {
    const at = await find(c);
    if (at instanceof Response) return at;
    const read = await readJsonBody(c.req);
    if (!read.ok) return read.response;
    const { replaces = null } = read.body;
    if (replaces !== null && !isDay(replaces)) {
      return validationFailed("replaces must be a day like 2025-01-31, or null.");
    }
    const { purchases, now } = deps();
    const userId = c.auth.userId!;
    const before = replaces ? await purchases.get(userId, at.ticker, replaces) : undefined;
    const purchase = parsePurchase(read.body, before, now());
    if (typeof purchase === "string") return validationFailed(purchase);
    const saved = await purchases.save(userId, at.ticker, purchase, replaces ?? undefined);
    if (saved === "taken") {
      return apiError(
        409,
        "purchase_day_taken",
        "You already saved a purchase on this day. Open that one to change it.",
      );
    }
    if (saved === "full") {
      return apiError(409, "too_many_purchases", `Thesis keeps ${MAX_DAYS} days for one company at most.`);
    }
    return answer(userId, at.ticker, at.found, purchase.bought_on);
  };

  // Works also for a company that has left every list.
  const remove = async ({ req, params, auth, url }: RouteContext) => {
    const limited = await deps().limit(req, PATH);
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return validationFailed("ticker must be a valid US symbol.");
    const day = url.searchParams.get("day");
    if (!isDay(day)) return validationFailed("day must be the day of the purchase, like 2025-01-31.");
    await deps().purchases.remove(auth.userId!, ticker, day);
    return json({ data: { ticker, deleted: true } });
  };

  const story = async (c: RouteContext) => {
    const at = await find(c);
    if (at instanceof Response) return at;
    const userId = c.auth.userId!;
    const { ticker, found } = at;
    const reply = (told: unknown, writing = false) => json({ data: { ticker, story: told, writing } });
    const days = await deps().purchases.days(userId, ticker);
    const row = await rowOf(userId, ticker, c.url.searchParams.get("day"), days);
    const read = row && await readAutopsy(deps(), userId, ticker, found, row);
    if (!read || !isTellable(read.autopsy)) return reply(null);
    const facts = factsOf(found.name, read.autopsy);
    const key = await keyOf(facts);
    if (row.story?.key === key) return reply(row.story.story);
    if (!deps().ai.on() || !await deps().ai.mayAsk(userId)) return reply(null);
    const work = writeStory(deps().ai.ask, facts).then(async ({ story: told, reasons }) => {
      await deps().purchases.saveStory(userId, ticker, row.bought_on, { key, story: told });
      logInfo("Autopsy text", { ticker, told: !!told, refused: reasons.length });
      return { story: told, writing: false };
    }).catch((err) => {
      // Nothing is stored, so the next visit asks again.
      if (!(err instanceof NoAnswer)) logError("Autopsy text failed", { ticker, error: String(err) });
      return { story: null, writing: false };
    });
    background(work);
    let timer: number | undefined;
    const late = new Promise<{ story: null; writing: boolean }>((resolve) => {
      timer = setTimeout(() => resolve({ story: null, writing: true }), deps().ai.waitMs);
    });
    const { story: told, writing } = await Promise.race([work, late]);
    clearTimeout(timer);
    return reply(told, writing);
  };

  return [
    { method: "GET", path: PATH, auth: "user", handler: get },
    { method: "PUT", path: PATH, auth: "user", handler: put },
    { method: "DELETE", path: PATH, auth: "user", handler: remove },
    { method: "POST", path: `${PATH}/story`, auth: "user", handler: story },
  ];
}

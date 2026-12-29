// POST /v1/purchases/deep-dive: the app hands over a Google Play purchase; from then on the server knows it is paid.
// Safe to repeat: the app sends every purchase Google still lists until it gets a 200.
// POST /v1/purchases/deep-dive/restore: moves a payment to this ID, for a person who shows Google's order number.
// GET /v1/purchases/deep-dive/:ticker?period=: what the buying screen says about the company (_lib/billing/offer_preview.ts).
import type { Route, RouteContext } from "../../router.ts";
import { apiError, json } from "../../../_shared/http.ts";
import { db } from "../../../_shared/db.ts";
import { logError, logInfo } from "../../../_shared/log.ts";
import {
  postgresPurchaseStore,
  type PurchaseStore,
  salesOpen,
  type SameDeepDive,
  sha256,
} from "../../../_lib/billing/deep_dive_sales.ts";
import { type ProductId, productOf } from "../../../_lib/billing/products.ts";
import { type OfferPreview, offerPreview } from "../../../_lib/billing/offer_preview.ts";
import { alreadyPaid, judgePayment, notOffered } from "../../../_lib/jobs/number_check.ts";
import { jobsDeps, storedBuilder, storedKind } from "../../../_lib/jobs/wiring.ts";
import { type PlayStore, playStoreFromEnv } from "../../../_lib/billing/play.ts";
import { clientIp, limitAddress, type LimitRule, underKeyedLimit } from "../../../_lib/store/rate_limit.ts";
import { parsePeriod } from "../../../_lib/reports/period.ts";
import { normalizeTicker, registrySymbol } from "../../../_lib/store/tickers.ts";
import { secClient, SecError } from "../../../_lib/sec/client.ts";
import { pgCompanySecStore } from "../../../_lib/sec/store.ts";
import { bucketOf, generalLimit, type Limiter, readJsonBody, validationFailed } from "../user/http.ts";

export interface DeepDivePurchaseDeps {
  limit: Limiter;
  // False after too many order numbers from this ID or this IP address.
  mayTryOrder(req: Request, userId: string): Promise<boolean>;
  open(): boolean;
  play(): PlayStore | undefined;
  purchases(): PurchaseStore;
  preview(ticker: string, period?: string): Promise<OfferPreview | undefined>;
  // Whether a payment that nobody holds yet may be kept for this ID, or the answer that sends it back to Google.
  judge(
    userId: string,
    ticker: string,
    period: string | undefined,
    product: ProductId,
  ): Promise<{ refused: Response } | { same: SameDeepDive }>;
  // The answer to give instead when this Deep Dive must not be offered.
  notOffered(ticker: string, period?: string): Promise<Response | undefined>;
}

// An order number opens a payment, so it is guarded like a password: a person needs one or two tries. Phones on one
// mobile network share an IP address, so that limit is a little roomier. New IDs are free to make, so the ID alone
// would not hold anybody back.
const ORDER_TRIES_PER_ID: LimitRule = { bucket: "restore_id", max: 5, windowSeconds: 3600 };
const ORDER_TRIES_PER_IP: LimitRule = { bucket: "restore_ip", max: 15, windowSeconds: 3600 };
const ORDER_NUMBER_RE = /^GPA\.\d{4}-\d{4}-\d{4}-\d{5}$/;

export const pgDeepDivePurchaseDeps: DeepDivePurchaseDeps = {
  limit: generalLimit,
  mayTryOrder: async (req, userId) =>
    await underKeyedLimit(ORDER_TRIES_PER_ID, userId) &&
    await underKeyedLimit(ORDER_TRIES_PER_IP, limitAddress(clientIp(req))),
  open: salesOpen,
  play: playStoreFromEnv,
  purchases: () => postgresPurchaseStore(db()),
  preview: (ticker, period) =>
    offerPreview(
      {
        company: pgCompanySecStore.company,
        sec: secClient(),
        kind: async (one) => {
          const kind = await storedKind(pgCompanySecStore.get, one);
          return kind === "unknown" ? null : kind;
        },
        builder: (one) => storedBuilder(pgCompanySecStore.get, one),
      },
      ticker,
      period,
    ),
  judge: (userId, ticker, period, product) => judgePayment(jobsDeps(), userId, ticker, period, product),
  notOffered: (ticker, period) => notOffered(jobsDeps(), ticker, period),
};

const PERIOD_INVALID = "period must look like 2025-FY or 2026-Q2.";
// null: something was sent that is no period. Undefined: none was sent, which means the newest one.
function periodOf(value: unknown): string | undefined | null {
  return value === undefined || value === null ? undefined : parsePeriod(value) ?? null;
}

// What the app told Google the payment is for: "AAPL|2025-FY", or "AAPL" from an app without periods.
function boughtFor(profileId: string | undefined): { ticker: string; period?: string | null } {
  const [ticker, period] = (profileId ?? "").split("|");
  return { ticker: registrySymbol(ticker), period: periodOf(period) };
}

export function deepDivePurchaseRoutes(deps: DeepDivePurchaseDeps = pgDeepDivePurchaseDeps): Route[] {
  const record = async ({ req, path, auth }: RouteContext): Promise<Response> => {
    const limited = await deps.limit(req, bucketOf(path));
    if (limited) return limited;
    const userId = auth.userId!;
    const read = await readJsonBody(req);
    if (!read.ok) return read.response;
    const ticker = normalizeTicker(read.body.ticker);
    const token = typeof read.body.purchase_token === "string" ? read.body.purchase_token.trim() : "";
    if (!ticker) return validationFailed("ticker must be a valid US symbol.");
    const period = periodOf(read.body.period);
    if (period === null) return validationFailed(PERIOD_INVALID);
    if (!token || token.length > 2000) return validationFailed("purchase_token is required.");

    const product = productOf(read.body.product);
    if (!product) return validationFailed("product must be one that Thesis sells.");

    const play = deps.play();
    const tokenHash = await sha256(token);
    const holder = await deps.purchases().holder(tokenHash);
    // A payment that was kept before sales were switched off can still be confirmed at Google.
    if ((!deps.open() && !holder) || !play) {
      return apiError(503, "sales_closed", "Deep Dives are not on sale yet.");
    }
    const unavailable = () =>
      apiError(
        503,
        "purchase_check_unavailable",
        "Google Play can't be reached. Your payment is safe; try again.",
      );
    let purchase;
    try {
      purchase = await play.find(product, token);
    } catch (err) {
      logError("Purchase check failed", {
        user_id: userId,
        error: err instanceof Error ? err.name : "unknown",
      });
      return unavailable();
    }
    if (!purchase || purchase.state === "canceled") {
      return apiError(402, "purchase_not_valid", "Google Play has no payment for this Deep Dive.");
    }
    // Bought for another company or period than the request says. The app may have sent BRK-B for BRK.B.
    const bought = boughtFor(purchase.profileId);
    const mismatch = () => apiError(409, "purchase_mismatch", "This payment belongs to another Deep Dive.");
    if (!purchase.accountId || bought.ticker !== ticker || bought.period !== period) return mismatch();
    // Who may send it: the ID that holds it now, whoever paid; the ID that paid; and, for a payment that never reached us,
    // any ID that has the token. Only the Google account that paid can read the token, so the person lost the old ID
    // (reinstalled without the code). One that Google has as used did reach us: its ID deleted its data since.
    if (purchase.accountId !== userId && holder !== userId && (holder || purchase.consumed)) {
      return mismatch();
    }
    if (purchase.state === "pending") {
      return json({ data: { ticker, period: period ?? null, status: "pending" } }, 202);
    }

    let saved: Awaited<ReturnType<PurchaseStore["save"]>> = holder === userId ? "known" : "other_user";
    if (!holder) {
      const judged = await deps.judge(userId, ticker, period, product);
      if ("refused" in judged) return judged.refused;
      saved = await deps.purchases().save({
        id: crypto.randomUUID(),
        userId,
        ticker,
        period,
        tokenHash,
        orderId: purchase.orderId,
        isTest: purchase.isTest,
        purchasedAt: purchase.purchasedAt,
      }, judged.same);
      if (saved === "already_paid") return alreadyPaid();
    }
    // Also for a payment that was moved to another ID before Google knew it was used: Google gives one that nobody
    // confirms back after three days.
    if (!purchase.consumed) {
      try {
        // Only after the payment is stored: a purchase Google has let go of cannot be found on the phone again.
        await play.consume(product, token);
      } catch {
        logError("Purchase could not be confirmed", { user_id: userId, ticker });
        return unavailable();
      }
    }
    if (saved === "other_user") return mismatch();
    if (saved === "saved") logInfo("Deep Dive paid", { user_id: userId, ticker, test: purchase.isTest });
    return json({ data: { ticker, period: period ?? null, status: "paid" } });
  };

  // Never logs the order number, and says the same whatever the reason is that no payment was found.
  const restore = async ({ req, path, auth }: RouteContext): Promise<Response> => {
    const limited = await deps.limit(req, bucketOf(path));
    if (limited) return limited;
    const userId = auth.userId!;
    const read = await readJsonBody(req);
    if (!read.ok) return read.response;
    const ticker = normalizeTicker(read.body.ticker);
    const given = read.body.order_number;
    const order = typeof given === "string" ? given.trim().toUpperCase() : "";
    if (!ticker) return validationFailed("ticker must be a valid US symbol.");
    if (!ORDER_NUMBER_RE.test(order)) {
      return validationFailed(
        "The order number looks like GPA.1234-5678-9012-34567. It is on Google's receipt.",
      );
    }
    // Also while sales are switched off again: the Play key is only there once something could be bought.
    if (!deps.open() && !deps.play()) {
      return apiError(503, "sales_closed", "Deep Dives are not on sale yet.");
    }
    if (!(await deps.mayTryOrder(req, userId))) {
      return apiError(429, "rate_limited", "Too many tries. Try again in an hour.", {
        retry_after_seconds: 3600,
      });
    }
    const result = await deps.purchases().restore(order, ticker, userId);
    if (result === "not_found") {
      return apiError(404, "purchase_not_found", "No payment was found for this order number and company.");
    }
    if (result === "too_often") {
      return apiError(409, "purchase_moved_too_often", "This payment was moved too often. Try again later.");
    }
    if (result === "busy") {
      return apiError(
        409,
        "deep_dive_running",
        "Your own Deep Dive on this company is still being made. Try again when it is ready.",
      );
    }
    if (result === "moved") logInfo("Deep Dive payment moved", { user_id: userId, ticker });
    // A finished one is opened as it is. Asking POST /jobs for it would ask for money when newer results are out.
    const { period, reportId } = await deps.purchases().paidBy(order, ticker, userId);
    return json({
      data: {
        ticker,
        period: period ?? null,
        status: "paid",
        ...(reportId ? { report_id: reportId } : {}),
      },
    });
  };

  const preview = async ({ req, url, params }: RouteContext): Promise<Response> => {
    const limited = await deps.limit(req, "/v1/purchases/deep-dive/:ticker");
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return validationFailed("ticker must be a valid US symbol.");
    const period = periodOf(url.searchParams.get("period"));
    if (period === null) return validationFailed(PERIOD_INVALID);
    if (!deps.open()) return apiError(503, "sales_closed", "Deep Dives are not on sale yet.");
    const refused = await deps.notOffered(ticker, period);
    if (refused) return refused;
    try {
      const data = await deps.preview(ticker, period);
      return data
        ? json({ data })
        : apiError(404, "no_numbers", "There are no yearly numbers for this company.");
    } catch (err) {
      if (!(err instanceof SecError)) throw err;
      logInfo("SEC company facts unavailable", { ticker, status: err.status });
      return apiError(503, "sec_unavailable", "The SEC can't be reached. Try again.");
    }
  };
  return [
    { method: "POST", path: "/v1/purchases/deep-dive", auth: "user", handler: record },
    { method: "GET", path: "/v1/purchases/deep-dive/:ticker", auth: "user", handler: preview },
    { method: "POST", path: "/v1/purchases/deep-dive/restore", auth: "user", handler: restore },
  ];
}

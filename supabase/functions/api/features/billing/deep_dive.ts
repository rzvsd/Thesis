// POST /v1/purchases/deep-dive: the app hands over a Google Play purchase; from then on the server knows it is paid.
// Safe to repeat: the app sends every purchase Google still lists until it gets a 200.
// POST /v1/purchases/deep-dive/restore: moves a payment to this ID, for a person who shows Google's order number.
// GET /v1/purchases/deep-dive/:ticker: what the buying screen says about the company (_lib/billing/offer_preview.ts).
import type { Route, RouteContext } from "../../router.ts";
import { apiError, json } from "../../../_shared/http.ts";
import { db } from "../../../_shared/db.ts";
import { logError, logInfo } from "../../../_shared/log.ts";
import {
  DEEP_DIVE_PRODUCT_ID,
  postgresPurchaseStore,
  type PurchaseStore,
  salesOpen,
  sha256,
} from "../../../_lib/billing/deep_dive_sales.ts";
import { type OfferPreview, offerPreview } from "../../../_lib/billing/offer_preview.ts";
import { type PlayStore, playStoreFromEnv } from "../../../_lib/billing/play.ts";
import { clientIp, type LimitRule, underKeyedLimit } from "../../../_lib/store/rate_limit.ts";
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
  preview(ticker: string): Promise<OfferPreview | undefined>;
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
    await underKeyedLimit(ORDER_TRIES_PER_IP, clientIp(req)),
  open: salesOpen,
  play: playStoreFromEnv,
  purchases: () => postgresPurchaseStore(db()),
  preview: (ticker) => offerPreview({ company: pgCompanySecStore.company, sec: secClient() }, ticker),
};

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
    if (!token || token.length > 2000) return validationFailed("purchase_token is required.");

    const play = deps.play();
    if (!deps.open() || !play) return apiError(503, "sales_closed", "Deep Dives are not on sale yet.");
    const unavailable = () =>
      apiError(
        503,
        "purchase_check_unavailable",
        "Google Play can't be reached. Your payment is safe; try again.",
      );
    let purchase;
    try {
      purchase = await play.find(DEEP_DIVE_PRODUCT_ID, token);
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
    // Bought by another ID, or for another company, than the request says. The app may have sent BRK-B for BRK.B.
    if (purchase.accountId !== userId || registrySymbol(purchase.profileId ?? "") !== ticker) {
      return apiError(409, "purchase_mismatch", "This payment belongs to another Deep Dive.");
    }
    if (purchase.state === "pending") return json({ data: { ticker, status: "pending" } }, 202);

    const saved = await deps.purchases().save({
      id: crypto.randomUUID(),
      userId,
      ticker,
      tokenHash: await sha256(token),
      orderId: purchase.orderId,
      isTest: purchase.isTest,
      purchasedAt: purchase.purchasedAt,
    });
    // Also for a payment that was moved to another ID before Google knew it was used: Google gives one that nobody
    // confirms back after three days.
    if (!purchase.consumed) {
      try {
        // Only after the payment is stored: a purchase Google has let go of cannot be found on the phone again.
        await play.consume(DEEP_DIVE_PRODUCT_ID, token);
      } catch {
        logError("Purchase could not be confirmed", { user_id: userId, ticker });
        return unavailable();
      }
    }
    if (saved === "other_user") {
      return apiError(409, "purchase_mismatch", "This payment belongs to another Deep Dive.");
    }
    if (saved === "saved") logInfo("Deep Dive paid", { user_id: userId, ticker, test: purchase.isTest });
    return json({ data: { ticker, status: "paid" } });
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
    if (!deps.open()) return apiError(503, "sales_closed", "Deep Dives are not on sale yet.");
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
    const reportId = await deps.purchases().reportOf(order, ticker, userId);
    return json({ data: { ticker, status: "paid", ...(reportId ? { report_id: reportId } : {}) } });
  };

  const preview = async ({ req, params }: RouteContext): Promise<Response> => {
    const limited = await deps.limit(req, "/v1/purchases/deep-dive/:ticker");
    if (limited) return limited;
    const ticker = normalizeTicker(params.ticker);
    if (!ticker) return validationFailed("ticker must be a valid US symbol.");
    if (!deps.open()) return apiError(503, "sales_closed", "Deep Dives are not on sale yet.");
    try {
      const data = await deps.preview(ticker);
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

// POST /v1/purchases/deep-dive: the app hands over a Google Play purchase; from then on the server knows it is paid.
// Safe to repeat: the app sends every purchase Google still lists until it gets a 200.
import type { Route, RouteContext } from "../../router.ts";
import { apiError, json } from "../../../_shared/http.ts";
import { db } from "../../../_shared/db.ts";
import { logError, logInfo } from "../../../_shared/log.ts";
import {
  DEEP_DIVE_PRODUCT_ID,
  postgresPurchaseStore,
  type PurchaseStore,
  salesOpen,
} from "../../../_lib/billing/deep_dive_sales.ts";
import { type PlayStore, playStoreFromEnv } from "../../../_lib/billing/play.ts";
import { TICKER_RE } from "../../../_lib/jobs/service.ts";
import { bucketOf, generalLimit, type Limiter, readJsonBody, validationFailed } from "../user/http.ts";

export interface DeepDivePurchaseDeps {
  limit: Limiter;
  open(): boolean;
  play(): PlayStore | undefined;
  purchases(): PurchaseStore;
}

export const pgDeepDivePurchaseDeps: DeepDivePurchaseDeps = {
  limit: generalLimit,
  open: salesOpen,
  play: playStoreFromEnv,
  purchases: () => postgresPurchaseStore(db()),
};

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function deepDivePurchaseRoutes(deps: DeepDivePurchaseDeps = pgDeepDivePurchaseDeps): Route[] {
  const record = async ({ req, path, auth }: RouteContext): Promise<Response> => {
    const limited = await deps.limit(req, bucketOf(path));
    if (limited) return limited;
    const userId = auth.userId!;
    const read = await readJsonBody(req);
    if (!read.ok) return read.response;
    const ticker = typeof read.body.ticker === "string" ? read.body.ticker.trim().toUpperCase() : "";
    const token = typeof read.body.purchase_token === "string" ? read.body.purchase_token.trim() : "";
    if (!TICKER_RE.test(ticker)) return validationFailed("ticker must be a valid US symbol.");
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
    // Bought by another ID, or for another company, than the request says.
    if (purchase.accountId !== userId || purchase.profileId !== ticker) {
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
    if (saved === "other_user") {
      return apiError(409, "purchase_mismatch", "This payment belongs to another Deep Dive.");
    }
    if (!purchase.consumed) {
      try {
        // Only after the payment is stored: a purchase Google has let go of cannot be found on the phone again.
        await play.consume(DEEP_DIVE_PRODUCT_ID, token);
      } catch {
        logError("Purchase could not be confirmed", { user_id: userId, ticker });
        return unavailable();
      }
    }
    if (saved === "saved") logInfo("Deep Dive paid", { user_id: userId, ticker, test: purchase.isTest });
    return json({ data: { ticker, status: "paid" } });
  };
  return [{ method: "POST", path: "/v1/purchases/deep-dive", auth: "user", handler: record }];
}

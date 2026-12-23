// Google Play purchases of one-time products (Android Publisher API v3, purchases.products). The phone is never
// believed: every purchase token is looked up at Google. No token or order id is logged.
import { env } from "../../_shared/env.ts";
import { type AccessTokenSource, parseServiceAccount, serviceAccountTokenSource } from "../push/fcm_auth.ts";

const SCOPE = "https://www.googleapis.com/auth/androidpublisher";
const BASE = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";
const TIMEOUT_MS = 10_000;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface PlayPurchase {
  state: "purchased" | "canceled" | "pending";
  consumed: boolean;
  // Set by the app at purchase time: our user id and the company.
  accountId?: string;
  profileId?: string;
  orderId?: string;
  isTest: boolean;
  purchasedAt: string;
}

export interface PlayStore {
  // undefined: Google does not know the token. Throws when Google cannot be asked.
  find(productId: string, token: string): Promise<PlayPurchase | undefined>;
  // Confirms delivery (Google refunds an unconfirmed purchase after three days) and lets the product be bought again.
  consume(productId: string, token: string): Promise<void>;
}

const text = (value: unknown) => typeof value === "string" && value ? value : undefined;

export function playStore(
  packageName: string,
  tokens: AccessTokenSource,
  fetchFn: FetchLike = fetch,
): PlayStore {
  const call = async (method: string, productId: string, token: string, action = "") => {
    const url =
      `${BASE}/${encodeURIComponent(packageName)}/purchases/products/${encodeURIComponent(productId)}` +
      `/tokens/${encodeURIComponent(token)}${action}`;
    return await fetchFn(url, {
      method,
      headers: { authorization: `Bearer ${await tokens.get()}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  };
  return {
    async find(productId, token) {
      const res = await call("GET", productId, token);
      if ([400, 404, 410].includes(res.status)) {
        await res.body?.cancel();
        return undefined;
      }
      if (!res.ok) {
        await res.body?.cancel();
        throw new Error(`Google Play answered HTTP ${res.status}`);
      }
      const body = await res.json() as Record<string, unknown>;
      const millis = Number(body.purchaseTimeMillis);
      return {
        // Only an exact 0 is a paid purchase. Anything unexpected counts as not paid.
        state: body.purchaseState === 0 ? "purchased" : body.purchaseState === 2 ? "pending" : "canceled",
        consumed: body.consumptionState === 1,
        accountId: text(body.obfuscatedExternalAccountId),
        profileId: text(body.obfuscatedExternalProfileId),
        orderId: text(body.orderId),
        isTest: body.purchaseType === 0,
        purchasedAt: new Date(Number.isFinite(millis) && millis > 0 ? millis : Date.now()).toISOString(),
      };
    },
    async consume(productId, token) {
      const res = await call("POST", productId, token, ":consume");
      await res.body?.cancel();
      if (!res.ok) throw new Error(`Google Play answered HTTP ${res.status}`);
    },
  };
}

let cached: { raw: string; store: PlayStore } | undefined;

// undefined until the owner has set PLAY_SERVICE_ACCOUNT_JSON.
export function playStoreFromEnv(): PlayStore | undefined {
  const raw = env("PLAY_SERVICE_ACCOUNT_JSON");
  const account = parseServiceAccount(raw);
  if (!raw || !account) return undefined;
  if (cached?.raw !== raw) {
    const tokens = serviceAccountTokenSource(account, fetch, Date.now, SCOPE);
    cached = { raw, store: playStore(env("PLAY_PACKAGE_NAME") ?? "com.thesis.mobile", tokens) };
  }
  return cached.store;
}

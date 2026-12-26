// GET and POST /owner (DECISIONS D16): a private page with the owner's numbers. The key is the api secret
// OWNER_PAGE_KEY. Without it there is no page: both routes answer like an unknown address.
// The key travels in the body of a POST, never in the address, so it does not end up in logs or in the browser's
// history. Wrong keys are limited like logins. The page is never cached.
import { timingSafeEqual } from "../../../_shared/auth.ts";
import { json } from "../../../_shared/http.ts";
import { logInfo } from "../../../_shared/log.ts";
import type { Numbers } from "../../../_lib/ops/numbers.ts";
import { findProblems } from "../../../_lib/ops/watch.ts";
import { alarmsOn, ownerKey, ownerNumbers } from "../../../_lib/ops/wiring.ts";
import { checkRateLimit, rules } from "../../../_lib/store/rate_limit.ts";
import type { RouteContext } from "../../router.ts";
import { html } from "./html.ts";
import { keyForm, numbersPage } from "./owner_page.ts";

export const OWNER_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

const HEADERS = { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex" };
const MAX_FORM_BYTES = 2048;

export interface OwnerDeps {
  key: () => string | undefined;
  rateLimit: (req: Request) => Promise<Response | null>;
  numbers: (now: Date) => Promise<Numbers>;
  now: () => Date;
  alarmsOn: () => boolean;
}

export const pgOwnerDeps: OwnerDeps = {
  key: ownerKey,
  rateLimit: (req) => checkRateLimit(req, rules().login, "/owner"),
  numbers: ownerNumbers,
  now: () => new Date(),
  alarmsOn,
};

const notFound = (): Response => json({ status: "not_found" }, 404);
const page = (body: string, status: number): Response => html(body, status, HEADERS, OWNER_CSP);

async function keyFrom(req: Request): Promise<string> {
  try {
    const text = await req.text();
    return text.length > MAX_FORM_BYTES ? "" : new URLSearchParams(text).get("key") ?? "";
  } catch {
    return "";
  }
}

export function ownerForm(deps: OwnerDeps) {
  return async ({ req }: RouteContext): Promise<Response> => {
    if (!deps.key()) return notFound();
    const limited = await deps.rateLimit(req);
    if (limited) return limited;
    return page(keyForm(), 200);
  };
}

export function ownerNumbersPage(deps: OwnerDeps) {
  return async ({ req }: RouteContext): Promise<Response> => {
    const key = deps.key();
    if (!key) {
      await req.body?.cancel();
      return notFound();
    }
    const limited = await deps.rateLimit(req);
    if (limited) {
      await req.body?.cancel();
      return limited;
    }
    const given = await keyFrom(req);
    if (!given || !timingSafeEqual(given, key)) {
      logInfo("Owner page refused a key");
      return page(keyForm(true), 403);
    }
    const now = deps.now();
    const numbers = await deps.numbers(now);
    return page(numbersPage(numbers, findProblems(numbers, now), deps.alarmsOn()), 200);
  };
}

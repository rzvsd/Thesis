// POST /auth/device and /auth/device/link: use Thesis without an account (DECISIONS D8).
// The app sends the recovery code it made on first open and gets the same tokens as /auth/login. Every other route
// keeps working by user id, so nothing else knows whether a user is a phone or an old email account.
import { apiError, json } from "../../../_shared/http.ts";
import { deviceCredentials, normalizeRecoveryCode } from "../../../_lib/auth/device.ts";
import { type GoTrueSession, isEmailExists } from "../../../_lib/auth/gotrue.ts";
import { mapSession } from "../../../_lib/auth/tokens.ts";
import { rules } from "../../../_lib/store/rate_limit.ts";
import type { RouteContext } from "../../router.ts";
import { audit, type AuthDeps, readBody } from "./deps.ts";

type Handler = (ctx: RouteContext) => Promise<Response>;

const unavailable = () =>
  apiError(503, "service_unavailable", "Thesis can't be reached right now. Try again.");
const badCode = () =>
  apiError(422, "validation_failed", "That recovery code is not complete. Check it again.");

// body: { code, create? }. create false is "restore": an unknown code answers 404 instead of making a new ID.
// Safe to repeat: the same code always gives the same ID, also after a call that broke off half way.
export function device(get: () => AuthDeps): Handler {
  return async ({ req, path }) => {
    const d = get();
    const limited = await d.rateLimit(req, rules().device, "/auth/device");
    if (limited) return limited;
    const body = await readBody(req);
    const code = normalizeRecoveryCode(body.code);
    if (!code) return badCode();
    const { email, password } = await deviceCredentials(code);

    let grant = await d.gotrue.passwordGrant(email, password);
    let created = false;
    if (!grant.ok) {
      // GoTrue answers 400 for an unknown address. Anything else is an outage or its own rate limit.
      if (grant.status !== 400) return unavailable();
      if (body.create === false) {
        return apiError(404, "recovery_code_unknown", "No Thesis data was found for that recovery code.");
      }
      if (!(await d.newDeviceAllowed(req))) {
        return apiError(429, "rate_limited", "Too many new phones right now. Try again in an hour.", {
          retry_after_seconds: 3600,
        });
      }
      const made = await d.gotrue.adminCreateUser({
        email,
        password,
        email_confirm: true,
        app_metadata: { thesis_device: true },
      });
      // Already there: the same phone asked twice at once.
      if (!made.ok && !isEmailExists(made)) return unavailable();
      created = made.ok;
      grant = await d.gotrue.passwordGrant(email, password);
      if (!grant.ok) return unavailable();
    }
    if (!(await ensureUserRow(d, grant.data, email))) return unavailable();
    if (created) await audit(d, "auth.device_created", { route: path }, grant.data.user?.id);
    return json(mapSession(grant.data, d.config().refreshTokenTtlSeconds, d.now()), created ? 201 : 200);
  };
}

async function ensureUserRow(d: AuthDeps, session: GoTrueSession, email: string): Promise<boolean> {
  const id = session.user?.id;
  if (!id) return false;
  const known = await d.store.findUserById(id);
  if (known) {
    // A link that broke off half way: the login is already the phone's, our own row still has the old address.
    if (known.email !== email) await forgetEmail(d, id, email);
    return true;
  }
  const row = await d.store.insertUser({ id, email, authUserId: id, verifiedAt: d.now().toISOString() });
  return !!row || !!(await d.store.findUserById(id));
}

async function forgetEmail(d: AuthDeps, userId: string, deviceEmail: string): Promise<void> {
  await d.store.stripAuditEmails(userId);
  await d.store.setUserEmail(userId, deviceEmail);
}

// body: { code }. For a phone still signed in with an old email account: the account becomes this phone's ID, keeps
// all its data, and Thesis forgets the email address and password. Answers new tokens.
export function linkDevice(get: () => AuthDeps): Handler {
  return async ({ req, path, auth }) => {
    const d = get();
    const limited = await d.rateLimit(req, rules().device, "/auth/device/link");
    if (limited) return limited;
    if (!auth.userId) return apiError(401, "unauthorized", "Authentication required.");
    const code = normalizeRecoveryCode((await readBody(req)).code);
    if (!code) return badCode();
    const user = await d.store.findUserById(auth.userId);
    if (!user) return apiError(404, "user_not_found", "User not found.");
    const { email, password } = await deviceCredentials(code);

    const updated = await d.gotrue.adminUpdateUser(user.authUserId ?? user.id, {
      email,
      password,
      email_confirm: true,
      app_metadata: { thesis_device: true },
    });
    if (!updated.ok) {
      if (isEmailExists(updated)) {
        return apiError(
          409,
          "recovery_code_in_use",
          "That recovery code already belongs to other Thesis data.",
        );
      }
      return unavailable();
    }
    await forgetEmail(d, user.id, email);
    await audit(d, "auth.device_linked", { route: path }, user.id);
    const grant = await d.gotrue.passwordGrant(email, password);
    if (!grant.ok) return unavailable();
    return json(mapSession(grant.data, d.config().refreshTokenTtlSeconds, d.now()));
  };
}

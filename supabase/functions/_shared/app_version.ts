// Telling an old app to update (DECISIONS D15). The Android app sends its version number (versionCode) in
// x-app-version with every call. Once the api secret MIN_APP_VERSION is set, an app with a lower number gets 426
// and shows its "update" page. A call without the header passes: browsers, the jobs and the test builds from
// before this rule do not send it.
import { env } from "./env.ts";
import { apiError } from "./http.ts";

export const APP_VERSION_HEADER = "x-app-version";

export const UPDATE_REQUIRED_MESSAGE = "This version of Thesis is too old. Update it in Google Play.";

function wholeNumber(value: string | undefined | null): number | null {
  const text = value?.trim() ?? "";
  if (!/^\d{1,9}$/.test(text)) return null;
  return Number(text);
}

// The 426 answer for an app that is too old, or null when the call may go on.
export function updateRequired(req: Request): Response | null {
  const min = wholeNumber(env("MIN_APP_VERSION"));
  if (min === null || min <= 0) return null;
  const version = wholeNumber(req.headers.get(APP_VERSION_HEADER));
  if (version === null || version >= min) return null;
  return apiError(426, "update_required", UPDATE_REQUIRED_MESSAGE, { min_version: min });
}

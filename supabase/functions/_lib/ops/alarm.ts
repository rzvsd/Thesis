// Where an alarm goes (DECISIONS D16): one POST of plain text to the address in the secret ALARM_URL. It is made for
// a free ntfy topic (https://ntfy.sh/<a long random name>), which shows the text as a notification on the owner's
// phone. The Title header is ntfy's; another receiver may ignore it. Not set means no alarm is sent.
// An alarm never carries anything a person wrote or an ID.
import { env } from "../../_shared/env.ts";

export interface Problem {
  // One alarm is sent for one key. The key holds the day where a problem may come back on another day.
  key: string;
  title: string;
  body: string;
}

const TIMEOUT_MS = 8_000;

export function alarmUrl(): string | undefined {
  const value = env("ALARM_URL")?.trim() ?? "";
  if (value.length > 300) return undefined;
  try {
    return new URL(value).protocol === "https:" ? value : undefined;
  } catch {
    return undefined;
  }
}

// True when the receiver took it.
export async function postAlarm(
  url: string,
  problem: Pick<Problem, "title" | "body">,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await fetchFn(url, {
      method: "POST",
      headers: { "content-type": "text/plain; charset=utf-8", title: problem.title, tags: "warning" },
      body: problem.body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await res.body?.cancel();
    return res.ok;
  } catch {
    return false;
  }
}

// How much money the AI account still has, asked before a paid run: a run that stops halfway is paid for nothing.
// Asking costs nothing. Never prints or returns the key.
const SERVICE = "https://openrouter.ai/api/v1";

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** Dollars left: the lower of what the account holds and what this key may still spend. Null when neither can be seen. */
export async function moneyLeft(
  key: string,
  request: typeof fetch = fetch,
): Promise<number | null> {
  const data = async (
    path: string,
  ): Promise<Record<string, unknown> | null> => {
    try {
      const res = await request(`${SERVICE}/${path}`, {
        headers: { authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) {
        await res.body?.cancel();
        return null;
      }
      const body = await res.json().catch(() => null);
      return body?.data && typeof body.data === "object" ? body.data : null;
    } catch {
      return null;
    }
  };
  const [account, own] = await Promise.all([data("credits"), data("key")]);
  const bought = num(account?.total_credits), used = num(account?.total_usage);
  const seen = [
    bought !== null && used !== null ? bought - used : null,
    num(own?.limit_remaining),
  ].filter((one): one is number => one !== null);
  return seen.length > 0 ? Math.min(...seen) : null;
}

/** What the log says, and whether the run may start. Unseen is no reason to stop: the run still ends at its own limit. */
export function mayStart(
  left: number | null,
  maxUsd: number,
): { start: boolean; words: string } {
  if (left === null) {
    return {
      start: true,
      words: "The money left on the AI account could not be seen.",
    };
  }
  const most = maxUsd.toFixed(2);
  return left >= maxUsd
    ? {
      start: true,
      words: `The AI account has enough for this run (at most $${most}).`,
    }
    : {
      start: false,
      words: `Not started: the AI account has $${
        Math.max(left, 0).toFixed(2)
      } left, and this run may cost $${most}.`,
    };
}

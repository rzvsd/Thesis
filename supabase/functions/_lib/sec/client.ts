// The two SEC files Thesis reads for any US company (free, official, no key):
//   https://data.sec.gov/submissions/CIK##########.json          name and recent filings
//   https://data.sec.gov/api/xbrl/companyfacts/CIK##########.json every number tagged in its reports
// The SEC asks callers to say who they are (secret SEC_USER_AGENT) and to stay under 10 requests a second.
import { env } from "../../_shared/env.ts";

export interface SecClient {
  submissions(cik10: string): Promise<unknown>;
  // null: the company has no tagged numbers (404), which is an answer, not a failure.
  companyFacts(cik10: string): Promise<unknown | null>;
}

export class SecError extends Error {
  constructor(readonly status: number) {
    super(`SEC answered ${status || "nothing"}`);
    this.name = "SecError";
  }
}

const TIMEOUT_MS = 12_000;

export function secUserAgent(): string {
  return env("SEC_USER_AGENT")?.trim() || "Thesis Android app (company filings reader)";
}

export function secClient(
  fetchFn: (url: string, init: RequestInit) => Promise<Response> = (url, init) => fetch(url, init),
): SecClient {
  async function get(url: string): Promise<unknown | null> {
    let res: Response;
    try {
      res = await fetchFn(url, {
        headers: { "user-agent": secUserAgent(), accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new SecError(0);
    }
    if (res.ok) {
      // A cut-off or non-JSON answer counts as "could not be read", like a timeout.
      try {
        return await res.json();
      } catch {
        throw new SecError(0);
      }
    }
    await res.body?.cancel();
    if (res.status === 404) return null;
    throw new SecError(res.status);
  }
  return {
    async submissions(cik10) {
      const body = await get(`https://data.sec.gov/submissions/CIK${cik10}.json`);
      if (body === null) throw new SecError(404);
      return body;
    },
    companyFacts: (cik10) => get(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik10}.json`),
  };
}

export function cik10(cik: unknown): string | undefined {
  const digits = String(cik ?? "").replace(/^0+/, "");
  return /^\d{1,10}$/.test(digits) ? digits.padStart(10, "0") : undefined;
}

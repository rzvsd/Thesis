// The AI behind the Autopsy's text: OpenRouter, the model of the weekly stories. The owner allows at most $5 a month
// (DECISIONS D25). Money is taken from the month's budget before a question is asked and settled after it, so many people
// at once cannot go over it. Off without the secret OPENROUTER_API_KEY, and with AUTOPSY_AI=off.
import { env } from "../../_shared/env.ts";
import { logInfo } from "../../_shared/log.ts";
import { db } from "../store/common.ts";
import type { Answer, Ask } from "./story.ts";

const DEFAULT_MODEL = "meta/muse-ember-1.1";
const DEFAULT_MONTH_USD = 5;
// What a question is counted at until its price is known: well above the usual 0.1 US cents.
export const RESERVED_USD = 0.005;
const TIMEOUT_MS = 30_000;
const MAX_TOKENS = 4000;

export interface Budget {
  // false: this month's money is spent.
  take(usd: number): Promise<boolean>;
  settle(usd: number): Promise<void>;
}

export function aiOn(): boolean {
  return !!env("OPENROUTER_API_KEY") && env("AUTOPSY_AI")?.trim().toLowerCase() !== "off" && monthUsd() > 0;
}

function monthUsd(): number {
  const set = env("AUTOPSY_AI_MONTH_USD");
  const usd = Number(set);
  // A typing mistake must not open the purse.
  return set === undefined ? DEFAULT_MONTH_USD : Number.isFinite(usd) && usd >= 0 && usd <= 50 ? usd : 0;
}

export const pgBudget: Budget = {
  async take(usd) {
    const rows = await db()`
      insert into ai_spend as s (month, purpose, usd, questions)
      select to_char(now() at time zone 'utc', 'YYYY-MM'), 'autopsy', ${usd}::float8::numeric, 1
       where ${usd}::float8 <= ${monthUsd()}::float8
      on conflict (month, purpose) do update
        set usd = s.usd + excluded.usd, questions = s.questions + 1, updated_at = now()
        where s.usd + excluded.usd <= ${monthUsd()}::float8::numeric
      returning month`;
    return rows.length > 0;
  },
  async settle(usd) {
    await db()`
      update ai_spend set usd = greatest(0, usd + ${usd}::float8::numeric), updated_at = now()
       where month = to_char(now() at time zone 'utc', 'YYYY-MM') and purpose = 'autopsy'`;
  },
};

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export function askWithin(budget: Budget, fetchFn: Fetch = (url, init) => fetch(url, init)): Ask {
  return async (prompt) => {
    if (!await budget.take(RESERVED_USD)) {
      logInfo("Autopsy text: the AI money of this month is spent");
      return { text: null, cost: 0 };
    }
    const answer = await askModel(prompt, fetchFn);
    await budget.settle(answer.cost - RESERVED_USD);
    return answer;
  };
}

async function askModel(prompt: string, fetchFn: Fetch): Promise<Answer> {
  try {
    const res = await fetchFn("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env("OPENROUTER_API_KEY")}`,
        "content-type": "application/json",
        "x-title": "Thesis",
      },
      body: JSON.stringify({
        model: env("AUTOPSY_MODEL") ?? DEFAULT_MODEL,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.5,
        max_tokens: MAX_TOKENS,
        reasoning: { effort: "low" },
        usage: { include: true },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.body?.cancel();
      logInfo("Autopsy text: the AI service refused", { status: res.status });
      // Refused questions are not charged.
      return { text: null, cost: 0 };
    }
    const body = await res.json() as {
      choices?: Array<{ message?: { content?: unknown } }>;
      usage?: { cost?: unknown };
    };
    const text = body.choices?.[0]?.message?.content;
    const cost = body.usage?.cost;
    return {
      text: typeof text === "string" && text.trim() ? text : null,
      cost: typeof cost === "number" && Number.isFinite(cost) && cost >= 0 ? cost : RESERVED_USD,
    };
  } catch {
    return { text: null, cost: RESERVED_USD };
  }
}

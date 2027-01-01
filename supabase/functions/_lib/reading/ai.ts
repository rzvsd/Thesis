// Asks the paid model, and never spends more than this run may.
export interface Meter {
  spent: number;
  calls: number;
  tokens: { read: number; written: number };
  /** Questions not asked because the money of the run was used up. */
  refused: number;
}

export interface AiOptions {
  key: string;
  model: string;
  maxUsd: number;
  request?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
}

const MAX_TOKENS = 16_000;
const TIMEOUT_MS = 150_000;
/** The model's price for a token, in dollars, and a third more: a question is counted at its most before it is asked. */
const READ_USD = 0.07e-6 * 1.33;
const WRITTEN_USD = 0.35e-6 * 1.33;
const CHARS_PER_TOKEN = 3;
/** Questions open at the service at once. It sets aside the most each could cost, out of a part of the money on the
 *  account: forty at once were refused with 402 while the account still had money (AXIS, CNO, TAL, 2027). */
const AT_ONCE = 12;
/** A refusal for lack of money set aside is asked again this often, apart from the three tries for other faults. With
 *  $0.45 on the account three tries were not enough: three of ten companies stayed unread (Tyler, Coeur, Mohawk). */
const MONEY_TRIES = 8;

/** Why the service refused, in its own words. Never the request, which holds the key. */
async function refusalOf(res: Response): Promise<string> {
  const body = await res.json().catch(() => null) as { error?: { message?: unknown } } | null;
  const said = body?.error?.message;
  return typeof said === "string" ? `: ${said.replace(/\s+/g, " ").slice(0, 200)}` : "";
}

export function newAi({ key, model, maxUsd, request = fetch, wait }: AiOptions) {
  const meter: Meter = { spent: 0, calls: 0, tokens: { read: 0, written: 0 }, refused: 0 };
  const pause = wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  let held = 0;
  let open = 0;
  // After a 402 half as many are open at once: each open question has its most set aside at the service.
  let room = AT_ONCE;
  const queue: Array<() => void> = [];
  const enter = async () => {
    if (open >= room) await new Promise<void>((go) => queue.push(go));
    else open++;
  };
  // The place is handed on as it is, so a question that comes in between cannot take it.
  const leave = () => {
    const next = open > room ? undefined : queue.shift();
    if (next) next();
    else open--;
  };
  // Questions that wait until others know what they really cost, which is far less than the most they could.
  let waiting: Array<() => void> = [];
  const release = (most: number) => {
    held -= most;
    const all = waiting;
    waiting = [];
    for (const go of all) go();
  };
  const once = async (prompt: string, most: number): Promise<string | null | "again" | "no money"> => {
    let res: Response;
    try {
      res = await request("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "x-title": "Thesis" },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0,
          max_tokens: MAX_TOKENS,
          reasoning: { effort: "low" },
          usage: { include: true },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      // It may have been answered and charged.
      meter.spent += most;
      return "again";
    }
    if (!res.ok) {
      console.log(`The AI service answered ${res.status}${await refusalOf(res)}`);
      // 402: the money set aside for the open questions is used up for a moment. Nothing was charged.
      if (res.status === 402) {
        room = Math.max(1, Math.floor(room / 2));
        return "no money";
      }
      return res.status === 429 || res.status >= 500 ? "again" : null;
    }
    // deno-lint-ignore no-explicit-any
    const body = await res.json().catch(() => null) as any;
    const cost = body?.usage?.cost;
    meter.calls++;
    meter.spent += typeof cost === "number" && cost >= 0 ? cost : most;
    meter.tokens.read += Number(body?.usage?.prompt_tokens ?? 0);
    meter.tokens.written += Number(body?.usage?.completion_tokens ?? 0);
    const choice = body?.choices?.[0];
    if (choice?.finish_reason && choice.finish_reason !== "stop") {
      console.log(
        `The answer ended early: ${choice.finish_reason}, ${body?.usage?.completion_tokens} tokens`,
      );
    }
    const text = choice?.message?.content;
    return typeof text === "string" && text.trim() ? text : "again";
  };
  const ask = async (prompt: string): Promise<string | null> => {
    const most = prompt.length / CHARS_PER_TOKEN * READ_USD + MAX_TOKENS * WRITTEN_USD;
    for (let i = 1, short = 0; i <= 3; i++) {
      while (held > 0 && meter.spent + most <= maxUsd && meter.spent + held + most > maxUsd) {
        await new Promise<void>((go) => waiting.push(go));
      }
      if (meter.spent + held + most > maxUsd) {
        meter.refused++;
        return null;
      }
      held += most;
      await enter();
      const answer = await once(prompt, most).finally(() => {
        leave();
        release(most);
      });
      if (answer === "no money") {
        if (++short > MONEY_TRIES) return null;
        await pause(5_000 * Math.min(short, 4));
        i--;
        continue;
      }
      if (answer !== "again") return answer;
      if (i < 3) await pause(5_000 * i);
    }
    return null;
  };
  return { ask, meter };
}

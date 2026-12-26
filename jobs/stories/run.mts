// The Sunday job: node jobs/stories/run.mts. Settings come from the workflow (rebuild-stories.yml).
import { appendFileSync } from "node:fs";
import process from "node:process";
import { type Answer, summary, writeStories } from "./writer.mts";

const env = (name: string) => process.env[name]?.trim() ?? "";
const need = (name: string) => {
  const value = env(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const AI_TIMEOUT_MS = 90_000;
const API_TIMEOUT_MS = 60_000;
const SEC_TIMEOUT_MS = 20_000;
const MAX_TOKENS = 4000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const base = need("THESIS_API_URL").replace(/\/+$/, "");
const token = need("THESIS_INTERNAL_TOKEN");
const key = need("OPENROUTER_API_KEY");
const model = env("STORIES_MODEL") || need("DEXTER_OPENROUTER_MODEL");
if (!model.endsWith(":free") && env("DEXTER_ALLOW_PAID_MODELS") !== "true") {
  throw new Error("This AI model costs money and DEXTER_ALLOW_PAID_MODELS is not true");
}
const secName = env("SEC_USER_AGENT");
const dryRun = env("STORIES_DRY_RUN") === "true";
const maxCost = Number(env("STORIES_MAX_USD") || "0.25");
if (!(maxCost > 0 && maxCost <= 5)) throw new Error("STORIES_MAX_USD must be above 0 and at most 5");
const only = env("STORIES_TICKERS").split(",").map((t) => t.trim().toUpperCase()).filter(Boolean);

// Network errors and 5xx are tried three times. Storing a story twice changes nothing: a week has one per company.
async function call(path: string, init: RequestInit = {}): Promise<Response> {
  for (let i = 1;; i++) {
    try {
      const res = await fetch(`${base}${path}`, {
        ...init,
        headers: { "content-type": "application/json", "x-internal-token": token },
        signal: AbortSignal.timeout(API_TIMEOUT_MS),
      });
      if (res.status < 500 || i === 3) return res;
      await res.body?.cancel();
    } catch (error) {
      if (i === 3) throw error;
    }
    await wait(2000 * i);
  }
}

// What a question is counted at when the service does not say what it cost, or did not answer in time: well above the
// usual price, so the limit of a run is reached too early and never too late.
const UNKNOWN_COST = model.endsWith(":free") ? 0 : 0.005;

async function ask(prompt: string): Promise<Answer> {
  for (let i = 1;; i++) {
    let res: Response;
    try {
      res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "x-title": "Thesis" },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.8,
          max_tokens: MAX_TOKENS,
          reasoning: { effort: "low" },
          usage: { include: true },
        }),
        signal: AbortSignal.timeout(AI_TIMEOUT_MS),
      });
      if (res.status === 429 && i < 3) {
        await res.body?.cancel();
        await wait(10_000 * i);
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel();
        console.log(JSON.stringify({ level: "error", message: "The AI service refused", http_status: res.status }));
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
        text: typeof text === "string" ? text : "",
        cost: typeof cost === "number" && Number.isFinite(cost) && cost >= 0 ? cost : UNKNOWN_COST,
      };
    } catch {
      return { text: null, cost: UNKNOWN_COST };
    }
  }
}

// sec.gov refuses callers without a contact address. Then the stories are made from the numbers only.
async function page(url: string): Promise<string | null> {
  if (!/\S+@\S+\.\S+/.test(secName) || !url.startsWith("https://www.sec.gov/")) return null;
  try {
    await wait(300);
    const res = await fetch(url, { headers: { "user-agent": secName }, signal: AbortSignal.timeout(SEC_TIMEOUT_MS) });
    if (res.ok) return await res.text();
    await res.body?.cancel();
    return null;
  } catch {
    return null;
  }
}

const result = await writeStories({
  api: {
    async get(path) {
      const res = await call(path);
      if (!res.ok) throw new Error(`The api answered ${res.status} to ${path.split("?")[0]}`);
      return await res.json();
    },
    async post(path, body) {
      const res = await call(path, { method: "POST", body: JSON.stringify(body) });
      return { status: res.status, body: await res.json().catch(() => null) };
    },
  },
  ask,
  page,
  log: (message, fields = {}) => console.log(JSON.stringify({ level: "info", message, ...fields })),
}, { model, dryRun, maxCost, only });

console.log(JSON.stringify({ level: "info", message: "Stories done", week: result.week, written: result.stories.length, failed: result.failed.length, cost: result.cost }));
// The stories are public facts about companies. In the log too, because the summary page cannot be read through GitHub's API.
const told = summary(result, dryRun);
console.log(told);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, told);
// GitHub then marks the run red and tells the owner.
if (result.stopped || (result.failed.length > 0 && result.stories.length === 0)) process.exit(1);

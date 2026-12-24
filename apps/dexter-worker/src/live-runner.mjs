function readStdin() {
  return new Promise((resolve, reject) => {
    let buffer = "";

    process.stdin.setEncoding("utf-8");
    process.stdin.on("data", (chunk) => {
      buffer += chunk;
    });
    process.stdin.on("end", () => {
      resolve(buffer);
    });
    process.stdin.on("error", reject);
  });
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(`${name} is required for live Dexter provider calls`);
  }
  return value;
}

function normalizeOpenRouterModel(model) {
  return model.replace(/^openrouter:/, "");
}

// Reasoning models spend part of max_tokens on hidden thinking before they write; 1200 left free models
// with nothing (owner's first live run, 2026-12-09), and with a longer source one answer took 3528 of 4000
// (2026-12-24). DEXTER_LLM_MAX_TOKENS overrides.
function maxTokens() {
  const parsed = Number.parseInt(process.env.DEXTER_LLM_MAX_TOKENS ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 8000;
}

// OpenRouter only: ask reasoning models to think briefly (ignored by models without reasoning).
// DEXTER_LLM_REASONING_EFFORT = low (default) | medium | high | none (sends nothing).
function openRouterReasoning() {
  const effort = (process.env.DEXTER_LLM_REASONING_EFFORT ?? "low").trim().toLowerCase();
  return ["low", "medium", "high"].includes(effort) ? { reasoning: { effort } } : {};
}

let failedUsage;

// An empty answer is a failed call, and so is one that hit the length limit: it stops in the middle of a sentence.
// The reason goes to the run log. The tokens still count (usage and budget), so they go out with the error.
function assertAnswer(answer, payload, provider) {
  const choice = payload?.choices?.[0];
  const finish = choice?.finish_reason ?? payload?.stop_reason ?? "unknown";
  const empty = answer.trim().length === 0;
  if (!empty && finish !== "length" && finish !== "max_tokens") {
    return answer;
  }
  failedUsage = usageFromPayload(provider, payload);
  const thought = typeof choice?.message?.reasoning === "string" && choice.message.reasoning.length > 0;
  throw new Error(
    empty
      ? `Empty answer from the model (finish_reason ${finish}${thought ? ", tokens spent on reasoning" : ""})`
      : `Answer cut off at the length limit (finish_reason ${finish})`
  );
}

function extractOpenAiText(payload) {
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => part?.text ?? "")
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

function extractAnthropicText(payload) {
  const content = payload?.content;
  if (!Array.isArray(content)) {
    return "";
  }
  return content
    .map((part) => part?.text ?? "")
    .filter(Boolean)
    .join("\n");
}

function tokenCountFromPayload(provider, payload) {
  if (provider === "anthropic") {
    return Number(payload?.usage?.input_tokens ?? 0) + Number(payload?.usage?.output_tokens ?? 0);
  }

  return Number(payload?.usage?.total_tokens ?? 0);
}

// Normalized usage: input_tokens excludes cached reads, so each bucket is priced once.
function usageFromPayload(provider, payload) {
  const usage = payload?.usage ?? {};
  if (provider === "anthropic") {
    return {
      input_tokens:
        Number(usage.input_tokens ?? 0) + Number(usage.cache_creation_input_tokens ?? 0),
      cached_input_tokens: Number(usage.cache_read_input_tokens ?? 0),
      output_tokens: Number(usage.output_tokens ?? 0)
    };
  }

  const cached = Number(usage.prompt_tokens_details?.cached_tokens ?? 0);
  return {
    input_tokens: Math.max(0, Number(usage.prompt_tokens ?? 0) - cached),
    cached_input_tokens: cached,
    output_tokens: Number(usage.completion_tokens ?? 0)
  };
}

// Free tiers answer 429 when a per-minute limit is hit. Wait (Retry-After, capped) and try again a few times;
// the section timeout in live-dexter.ts still bounds the whole call.
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const MAX_RETRIES = Number.parseInt(process.env.DEXTER_LLM_MAX_RETRIES ?? "2", 10);
const MAX_RETRY_WAIT_MS = 20_000;

function retryWaitMs(response, attempt) {
  const header = Number.parseFloat(response.headers.get("retry-after") ?? "");
  const fromHeader = Number.isFinite(header) && header >= 0 ? header * 1000 : 2000 * 2 ** attempt;
  return Math.min(MAX_RETRY_WAIT_MS, fromHeader);
}

let retryCount = 0;

async function postJson(url, headers, body) {
  let response;
  for (let attempt = 0; ; attempt += 1) {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...headers
      },
      body: JSON.stringify(body)
    });
    if (!RETRYABLE_STATUS.has(response.status) || attempt >= Math.max(0, MAX_RETRIES)) {
      break;
    }
    retryCount += 1;
    await response.body?.cancel();
    await new Promise((resolveWait) => setTimeout(resolveWait, retryWaitMs(response, attempt)));
  }

  const text = await response.text();
  let payload;
  try {
    payload = text.length > 0 ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }

  if (!response.ok) {
    const message =
      payload?.error?.message ??
      payload?.message ??
      text.slice(0, 500) ??
      `provider request failed with status ${response.status}`;
    // The status leads the message so the run log can tell a rate limit (429) from a bad key (401).
    throw new Error(`HTTP ${response.status}: ${String(message).slice(0, 400)}`);
  }

  return payload;
}

function compatibleEndpoint() {
  const base = requiredEnv("DEXTER_LLM_BASE_URL").trim().replace(/\/+$/, "");
  return `${base}/chat/completions`;
}

async function callOpenAiCompatibleProvider(input, provider) {
  const isOpenRouter = provider === "openrouter";
  const isCompatible = provider === "compatible";
  const apiKey = requiredEnv(
    isOpenRouter ? "OPENROUTER_API_KEY" : isCompatible ? "DEXTER_LLM_API_KEY" : "OPENAI_API_KEY"
  );
  const payload = await postJson(
    isOpenRouter
      ? "https://openrouter.ai/api/v1/chat/completions"
      : isCompatible
        ? compatibleEndpoint()
        : "https://api.openai.com/v1/chat/completions",
    {
      authorization: `Bearer ${apiKey}`,
      ...(isOpenRouter
        ? {
            "http-referer": process.env.OPENROUTER_HTTP_REFERER ?? "https://thesis.local",
            "x-title": process.env.OPENROUTER_APP_TITLE ?? "Thesis Dexter Worker"
          }
        : {})
    },
    {
      model: isOpenRouter ? normalizeOpenRouterModel(input.model) : input.model,
      messages: [
        {
          role: "system",
          content:
            "You are Dexter inside Thesis. Produce concise, evidence-aware financial research copy. Do not give trading instructions, price targets, or buy/sell/hold recommendations."
        },
        {
          role: "user",
          content: input.query
        }
      ],
      temperature: 0.2,
      max_tokens: maxTokens(),
      ...(isOpenRouter ? openRouterReasoning() : {})
    }
  );

  return {
    answer: assertAnswer(extractOpenAiText(payload), payload, provider),
    token_count: tokenCountFromPayload(provider, payload),
    usage: usageFromPayload(provider, payload)
  };
}

async function callAnthropicProvider(input) {
  const payload = await postJson(
    "https://api.anthropic.com/v1/messages",
    {
      "x-api-key": requiredEnv("ANTHROPIC_API_KEY"),
      "anthropic-version": "2023-06-01"
    },
    {
      model: input.model,
      max_tokens: maxTokens(),
      temperature: 0.2,
      system:
        "You are Dexter inside Thesis. Produce concise, evidence-aware financial research copy. Do not give trading instructions, price targets, or buy/sell/hold recommendations.",
      messages: [
        {
          role: "user",
          content: input.query
        }
      ]
    }
  );

  return {
    answer: assertAnswer(extractAnthropicText(payload), payload, "anthropic"),
    token_count: tokenCountFromPayload("anthropic", payload),
    usage: usageFromPayload("anthropic", payload)
  };
}

async function runDirectProvider(input) {
  if (input.modelProvider === "openrouter") {
    return callOpenAiCompatibleProvider(input, "openrouter");
  }
  if (input.modelProvider === "openai") {
    return callOpenAiCompatibleProvider(input, "openai");
  }
  if (input.modelProvider === "compatible") {
    return callOpenAiCompatibleProvider(input, "compatible");
  }
  if (input.modelProvider === "anthropic") {
    return callAnthropicProvider(input);
  }

  throw new Error(`Unsupported live Dexter provider: ${input.modelProvider}`);
}

async function main() {
  const raw = await readStdin();
  const input = JSON.parse(raw);
  const result = await runDirectProvider(input);

  process.stdout.write(
    JSON.stringify({
      answer: result.answer,
      iterations: 1,
      token_count: result.token_count,
      usage: result.usage,
      retries: retryCount,
      tool_calls: []
    })
  );
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(message);
  // The parent reads this to log how many times a failed call was retried (run log).
  process.stdout.write(
    JSON.stringify({ error: message.slice(0, 500), retries: retryCount, usage: failedUsage })
  );
  process.exitCode = 1;
});

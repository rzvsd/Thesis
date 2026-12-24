import { spawn } from "node:child_process";
import { resolve } from "node:path";

import { resolveLiveProviderAttempts, type DexterConfig } from "./config";
import { ModelsToSkip, withFreeBackups } from "./free-models";
import { appRoot } from "./fs-roots";
import {
  assertLlmBudgetAvailable,
  recordLlmCall,
  recordLlmCallFailure,
  type LlmTokenUsage
} from "./llm-usage";

export interface LiveDexterResult {
  answer: string;
  iterations: number;
  tokenCount: number;
  usage?: LlmTokenUsage;
  provider?: string;
  model?: string;
  retries?: number;
  toolCalls: Array<{
    tool: string;
    args: Record<string, unknown>;
    result: string;
    duration?: number;
  }>;
}

// A failed live-runner call prints {"error", "retries", "usage"?} on stdout; anything else counts as no retries.
export function retriesFromFailedRun(stdout: string): number {
  try {
    const retries = Number((JSON.parse(stdout) as { retries?: unknown }).retries);
    return Number.isFinite(retries) && retries > 0 ? retries : 0;
  } catch {
    return 0;
  }
}

// Tokens a failed call still used (an empty answer after reasoning), else undefined.
export function usageFromFailedRun(stdout: string): LlmTokenUsage | undefined {
  try {
    const usage = (JSON.parse(stdout) as { usage?: Partial<LlmTokenUsage> }).usage;
    if (!usage || typeof usage !== "object") return undefined;
    const n = (value: unknown) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0);
    return {
      input_tokens: n(usage.input_tokens),
      cached_input_tokens: n(usage.cached_input_tokens),
      output_tokens: n(usage.output_tokens)
    };
  } catch {
    return undefined;
  }
}

function runLiveDexterAttempt(
  query: string,
  config: DexterConfig,
  model: string,
  modelProvider: string,
  timeoutMs: number,
  maxIterations: number
): Promise<LiveDexterResult> {
  const runnerPath = resolve(appRoot, "src", "live-runner.mjs");

  return new Promise((resolvePromise, reject) => {
    const child = spawn(config.bunBin, [runnerPath], {
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    child.on("exit", (code) => {
      clearTimeout(timeout);

      if (timedOut) {
        reject(new Error(`Dexter live runner timed out for provider ${modelProvider}`));
        return;
      }

      if (code !== 0) {
        const error = new Error(
          stderr || `Dexter live runner exited with code ${code} for provider ${modelProvider}`
        ) as Error & { retries?: number; usage?: LlmTokenUsage };
        error.retries = retriesFromFailedRun(stdout);
        error.usage = usageFromFailedRun(stdout);
        reject(error);
        return;
      }

      try {
        const parsed = JSON.parse(stdout) as {
          answer: string;
          iterations: number;
          token_count: number;
          usage?: LlmTokenUsage;
          retries?: number;
          tool_calls?: Array<{
            tool: string;
            args: Record<string, unknown>;
            result: string;
            duration?: number;
          }>;
        };

        resolvePromise({
          answer: parsed.answer,
          iterations: parsed.iterations,
          tokenCount: parsed.token_count,
          usage: parsed.usage,
          provider: modelProvider,
          model,
          retries: parsed.retries ?? 0,
          toolCalls: parsed.tool_calls ?? []
        });
      } catch (error) {
        reject(error);
      }
    });

    child.stdin.write(
      JSON.stringify({
        query,
        model,
        modelProvider,
        maxIterations
      })
    );
    child.stdin.end();
  });
}

// One process runs one Deep Dive, so what is learned about a model holds for the rest of it.
const modelsToSkip = new ModelsToSkip();

export function runLiveDexterQuery(
  query: string,
  config: DexterConfig,
  timeoutMs: number = config.sectionTimeoutMs,
  maxIterations: number = config.maxAgentIterations,
  // What the call is for (section id, "kill_switch", ...). Shown in the run log only.
  label?: string
): Promise<LiveDexterResult> {
  const attempts = modelsToSkip.filter(withFreeBackups(resolveLiveProviderAttempts(config)));
  if (attempts.length === 0) {
    return Promise.reject(
      new Error("Dexter live runner has no configured providers available for this environment")
    );
  }

  return (async () => {
    assertLlmBudgetAvailable();
    const attemptedProviders: string[] = [];
    let lastError: unknown;

    for (const attempt of attempts) {
      attemptedProviders.push(`${attempt.provider}:${attempt.model}`);
      const startedAt = new Date();
      try {
        const result = await runLiveDexterAttempt(
          query,
          config,
          attempt.model,
          attempt.provider,
          timeoutMs,
          maxIterations
        );
        recordLlmCall(attempt.provider, attempt.model, result.usage, {
          label,
          startedAt: startedAt.toISOString(),
          latencyMs: Date.now() - startedAt.getTime(),
          retries: result.retries
        });
        return result;
      } catch (error) {
        recordLlmCallFailure(
          attempt.provider,
          attempt.model,
          {
            label,
            startedAt: startedAt.toISOString(),
            latencyMs: Date.now() - startedAt.getTime(),
            retries: (error as { retries?: number } | undefined)?.retries
          },
          error,
          (error as { usage?: LlmTokenUsage } | undefined)?.usage
        );
        modelsToSkip.noteFailure(attempt, error instanceof Error ? error.message : String(error));
        lastError = error;
      }
    }

    const lastMessage = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(
      `Dexter live runner failed for all providers (${attemptedProviders.join(", ")}): ${lastMessage}`
    );
  })();
}

import { isFreeOpenRouterModel, type LiveProviderAttempt } from "./config";

// Free models on OpenRouter come and go without notice: on 2026-12-24 one stopped being free and the next one
// answered 404 to every call. When the owner's model is a free one, these are tried after it, in this order.
// Each has another host, was listed as free on that day and served over 95% of its calls. All end in ":free", so
// nothing here can cost money.
export const FREE_BACKUP_MODELS: readonly string[] = [
  "z-ai/glm-5.3:free",
  "recursive/flint-v1.1:free",
  "prime-intellect/intellect-4:free"
];

const key = (attempt: LiveProviderAttempt) => `${attempt.provider}:${attempt.model.replace(/^openrouter:/, "")}`;

// Adds the free backups after a free OpenRouter model. Any other choice stays as the owner set it.
export function withFreeBackups(attempts: readonly LiveProviderAttempt[]): LiveProviderAttempt[] {
  const known = new Set(attempts.map(key));
  return attempts.flatMap((attempt) =>
    attempt.provider === "openrouter" && isFreeOpenRouterModel(attempt.model)
      ? [
          attempt,
          ...FREE_BACKUP_MODELS.map((model): LiveProviderAttempt => ({ provider: "openrouter", model })).filter(
            (backup) => !known.has(key(backup))
          )
        ]
      : [attempt]
  );
}

// Drops the models that turned out to be gone (404), not free any more (402) or too slow earlier in the same run.
// Asking them again for every section would use up the free calls of the day and the runner's ten minutes.
// With every model dropped, only the first one (the owner's choice) gets another chance.
export function withoutFailedModels(
  attempts: readonly LiveProviderAttempt[],
  callsOfThisRun: ReadonlyArray<{ provider: string; model: string; error?: string }>
): LiveProviderAttempt[] {
  const failed = new Set(
    callsOfThisRun
      .filter((call) => /^HTTP 40[24]\b|timed out/.test(call.error ?? ""))
      .map((call) => `${call.provider}:${call.model.replace(/^openrouter:/, "")}`)
  );
  const left = attempts.filter((attempt) => !failed.has(key(attempt)));
  return left.length > 0 ? left : attempts.slice(0, 1);
}

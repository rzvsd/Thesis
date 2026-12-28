// Macro Stress logic, copied from apps/product-api/src/macro-stress.ts (AGENTS rule 3) plus the types from
// packages/contracts. Owner: M3. toAppMacroStress() adds the fields the Android app parses (see M3 report).
import { createHash } from "node:crypto";
import { PRESSURE_NUMBERS, type PressureDay, pressureNumber, pressurePoints } from "./pressure.ts";

export type FearGreedLabel =
  | "extreme_fear"
  | "fear"
  | "neutral"
  | "greed"
  | "extreme_greed";

export interface FearGreedSubScore {
  input_name: string;
  provider: string;
  available: boolean;
  weight: number;
  normalized_score?: number;
  raw_value?: number;
  retrieved_at?: string;
  notes?: string;
}

export interface FearGreedSnapshot {
  id: string;
  market_date: string;
  score: number;
  label: FearGreedLabel;
  sub_scores: FearGreedSubScore[];
  missing_inputs: string[];
  calculated_at: string;
}

export const macroStressStates = [
  "stable",
  "mixed",
  "elevated",
  "insufficient_data",
] as const;

export type MacroStressState = (typeof macroStressStates)[number];

export const macroStressPressureLevels = [
  "low",
  "medium",
  "high",
  "unknown",
] as const;

export type MacroStressPressureLevel = (typeof macroStressPressureLevels)[number];

export const macroStressCategories = [
  "rates",
  "inflation",
  "labor",
  "stress",
  "dollar",
  "growth",
  "energy",
] as const;

export type MacroStressCategory = (typeof macroStressCategories)[number];

export const macroStressSourceStates = [
  "official",
  "partial",
  "missing",
] as const;

export type MacroStressSourceState = (typeof macroStressSourceStates)[number];

export interface MacroStressInput {
  registry_id: string;
  label: string;
  category: MacroStressCategory;
  pressure: MacroStressPressureLevel;
  /** 0 to 100, see pressurePoints; missing on a number that could not be read. */
  points?: number;
  source_state: MacroStressSourceState;
  value?: number;
  unit?: string;
  period?: string;
  reason: string;
  source_name?: string;
  retrieved_at?: string;
}

export interface MacroStressOmission {
  registry_id: string;
  reason_code: string;
  reason_text: string;
}

export interface MacroStressSnapshot {
  snapshot_id: string;
  as_of: string;
  generated_at: string;
  state: MacroStressState;
  summary: string;
  no_material_change: boolean;
  inputs: MacroStressInput[];
  omissions: MacroStressOmission[];
}

/** The numbers of the first engine that have no part in the score any more; old rows still name them. */
const macroRegistryLabels: Record<string, string> = {
  BEA_REAL_GDP: "Real GDP",
  EIA_WTI_SPOT: "WTI Spot",
};

const categoryOrder: MacroStressCategory[] = [
  "rates",
  "inflation",
  "labor",
  "stress",
  "dollar",
  "growth",
  "energy",
];

interface OfficialMacroSource {
  source_name?: string;
}

interface OfficialMacroRetrieval {
  source?: OfficialMacroSource;
  retrieved_at?: string;
}

interface OfficialMacroObservation {
  registry_id?: string;
  value?: number;
  unit?: string;
  period?: string;
  category?: string;
  retrieval?: OfficialMacroRetrieval;
  missing_fields?: unknown[];
}

interface BuildMacroStressSnapshotInput {
  asOf: string;
  generatedAt: string;
  observations: OfficialMacroObservation[];
  omissions?: MacroStressOmission[];
  noMaterialChangeHint?: boolean;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizeCategory(rawCategory: string | undefined, registryId: string): MacroStressCategory {
  const known = categoryOrder.find((category) => category === rawCategory?.trim().toLowerCase());
  return known ?? pressureNumber(registryId)?.part ?? (registryId.startsWith("BEA_") ? "growth" : "energy");
}

function sourceStateFromObservation(observation: OfficialMacroObservation): MacroStressInput["source_state"] {
  const valuePresent = isFiniteNumber(observation.value);
  const missingFieldsCount = Array.isArray(observation.missing_fields)
    ? observation.missing_fields.length
    : 0;

  if (!valuePresent) {
    return "missing";
  }
  if (missingFieldsCount > 0) {
    return "partial";
  }
  return "official";
}

/** From these scores on, the pressure is high, or normal; the app's bands are the same (ui/theme/Semantic.kt). */
const HIGH_FROM = 70;
const NORMAL_FROM = 36;

function pressureFromPoints(points: number | undefined): MacroStressPressureLevel {
  if (!isFiniteNumber(points)) return "unknown";
  const shown = Math.round(points);
  return shown >= HIGH_FROM ? "high" : shown >= NORMAL_FROM ? "medium" : "low";
}

/**
 * The state is the band of the average pressure of the known inputs, the same 0-35 / 36-69 / 70-100 bands the app
 * shows the score in (ui/theme/Semantic.kt). One number drives the score, its word on the card and the Pulse
 * sentence, so they cannot disagree (phone test T-07: one input at high pressure made the Pulse say "elevated"
 * while the card read "Balanced").
 */
function stateFromInputs(inputs: MacroStressInput[]): MacroStressState {
  const average = averagePressure(inputs);
  if (average === null) {
    return "insufficient_data";
  }
  const score = Math.round(average);
  if (score >= HIGH_FROM) {
    return "elevated";
  }
  if (score >= NORMAL_FROM) {
    return "mixed";
  }
  return "stable";
}

type Scored = MacroStressInput & { points: number };

const scoredInputs = (inputs: MacroStressInput[]): Scored[] =>
  inputs.filter((i): i is Scored => i.source_state !== "missing" && isFiniteNumber(i.points));

/**
 * The share of each number in the score, by registry id: every part counts the same, and so do the numbers inside a
 * part. A part with two numbers therefore does not count twice.
 */
function sharesOf(inputs: MacroStressInput[]): Map<string, number> {
  const scored = scoredInputs(inputs);
  const inPart = new Map<MacroStressCategory, number>();
  for (const i of scored) inPart.set(i.category, (inPart.get(i.category) ?? 0) + 1);
  return new Map(scored.map((i) => [i.registry_id, 1 / inPart.size / inPart.get(i.category)!]));
}

/** The average of the parts (0-100), or null with fewer than three of them. */
function averagePressure(inputs: MacroStressInput[]): number | null {
  const scored = scoredInputs(inputs);
  if (new Set(scored.map((i) => i.category)).size < 3) {
    return null;
  }
  const shares = sharesOf(inputs);
  return scored.reduce((sum, i) => sum + i.points * shares.get(i.registry_id)!, 0);
}

function summaryFromSnapshot(
  state: MacroStressState,
  inputs: MacroStressInput[],
  omissions: MacroStressOmission[],
): string {
  const topPressure = scoredInputs(inputs)
    .sort((left, right) => right.points - left.points)
    .slice(0, 2)
    .map((input) => `${input.label} (${input.pressure})`);

  if (state === "insufficient_data") {
    return omissions.length > 0
      ? "Macro Stress is partial because key official inputs are missing."
      : "Macro Stress has insufficient official coverage for a full read.";
  }
  if (state === "elevated") {
    return topPressure.length > 0
      ? `Macro pressure is elevated: ${topPressure.join(", ")}.`
      : "Macro pressure is elevated across official inputs.";
  }
  if (state === "mixed") {
    return topPressure.length > 0
      ? `Macro pressure is mixed with cross-currents in ${topPressure.join(", ")}.`
      : "Macro pressure is mixed across official inputs.";
  }
  return "Macro pressure remains stable across the official daily basket.";
}

function macroLabelFromScore(score: number): FearGreedLabel {
  if (score < 20) {
    return "extreme_fear";
  }
  if (score < 45) {
    return "fear";
  }
  if (score < 60) {
    return "neutral";
  }
  if (score < 80) {
    return "greed";
  }
  return "extreme_greed";
}

function labelFromRegistry(registryId: string): string {
  return pressureNumber(registryId)?.label ?? macroRegistryLabels[registryId] ?? registryId;
}

function normalizeLegacyOmissions(
  missingInputs: string[],
): MacroStressOmission[] {
  return missingInputs
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map((entry) => {
      const [registryId, reasonCode] = entry.split(":");
      const normalizedRegistry = registryId?.trim().toUpperCase();
      const normalizedReason = reasonCode?.trim().toLowerCase();
      if (!normalizedRegistry || !normalizedReason) {
        return {
          registry_id: entry.toUpperCase(),
          reason_code: "missing_input",
          reason_text: "Input was missing in compatibility snapshot.",
        };
      }
      return {
        registry_id: normalizedRegistry,
        reason_code: normalizedReason,
        reason_text: `Missing input: ${normalizedRegistry} (${normalizedReason}).`,
      };
    });
}

export function buildMacroStressSnapshot(
  input: BuildMacroStressSnapshotInput,
): MacroStressSnapshot {
  const normalizedInputs: MacroStressInput[] = [];
  for (const observation of input.observations) {
    const registryId = observation.registry_id?.trim().toUpperCase();
    if (!registryId) {
      continue;
    }
    const category = normalizeCategory(observation.category, registryId);
    const sourceState = sourceStateFromObservation(observation);
    const points = pressurePoints(registryId, observation.value, observation.unit?.trim()) ?? undefined;
    const sourceName = observation.retrieval?.source?.source_name;
    const reason = isFiniteNumber(observation.value)
      ? `${labelFromRegistry(registryId)} is ${observation.value} ${observation.unit ?? "value"} (${
        observation.period ?? "latest"
      }).`
      : `${labelFromRegistry(registryId)} is unavailable in the latest official pull.`;
    const normalized: MacroStressInput = {
      registry_id: registryId,
      label: labelFromRegistry(registryId),
      category,
      pressure: pressureFromPoints(points),
      ...(points !== undefined ? { points } : {}),
      source_state: sourceState,
      ...(isFiniteNumber(observation.value) ? { value: observation.value } : {}),
      ...(observation.unit?.trim() ? { unit: observation.unit.trim() } : {}),
      ...(observation.period?.trim() ? { period: observation.period.trim() } : {}),
      reason,
      ...(sourceName?.trim() ? { source_name: sourceName.trim() } : {}),
      ...(observation.retrieval?.retrieved_at ? { retrieved_at: observation.retrieval.retrieved_at } : {}),
    };
    normalizedInputs.push(normalized);
  }

  normalizedInputs.sort((left, right) => {
    const byCategory = categoryOrder.indexOf(left.category) - categoryOrder.indexOf(right.category);
    if (byCategory !== 0) {
      return byCategory;
    }
    return left.registry_id.localeCompare(right.registry_id);
  });

  const omissions = input.omissions ?? [];
  const state = stateFromInputs(normalizedInputs);
  const noMaterialChange = input.noMaterialChangeHint ??
    (normalizedInputs.every((entry) => entry.pressure === "low" || entry.pressure === "unknown") &&
      omissions.length === 0);
  const summary = summaryFromSnapshot(state, normalizedInputs, omissions);

  const snapshotId = createHash("sha256")
    .update(`macro_stress:${input.asOf}`)
    .digest("hex");

  return {
    snapshot_id: snapshotId,
    as_of: input.asOf,
    generated_at: input.generatedAt,
    state,
    summary,
    no_material_change: noMaterialChange,
    inputs: normalizedInputs,
    omissions,
  };
}

export function macroStressToLegacySnapshot(snapshot: MacroStressSnapshot): FearGreedSnapshot {
  const average = averagePressure(snapshot.inputs);
  const shares = sharesOf(snapshot.inputs);
  const score = average === null ? 35 : Number((100 - average).toFixed(2));
  const label = macroLabelFromScore(score);

  const subScores = snapshot.inputs.map((entry) => ({
    input_name: entry.registry_id,
    provider: entry.source_name ?? "official_macro",
    available: entry.source_state !== "missing",
    weight: Number((shares.get(entry.registry_id) ?? 0).toFixed(8)),
    ...(entry.points !== undefined ? { normalized_score: entry.points } : {}),
    raw_value: entry.value,
    retrieved_at: entry.retrieved_at,
    notes: `${entry.category}|${entry.source_state}|${entry.reason}`,
  }));

  return {
    id: snapshot.snapshot_id,
    market_date: snapshot.as_of,
    score,
    label,
    sub_scores: subScores,
    missing_inputs: snapshot.omissions.map(
      (omission) => `${omission.registry_id}:${omission.reason_code}`,
    ),
    calculated_at: snapshot.generated_at,
  };
}

export function legacySnapshotToMacroStress(
  snapshot: FearGreedSnapshot,
): MacroStressSnapshot {
  const inputs: MacroStressInput[] = [];
  for (const subScore of snapshot.sub_scores) {
    const registryId = subScore.input_name?.trim().toUpperCase();
    if (!registryId || registryId.startsWith("__")) {
      continue;
    }
    const noteParts = subScore.notes?.split("|") ?? [];
    const category = noteParts[0] as MacroStressCategory | undefined;
    const sourceState = noteParts[1] as MacroStressInput["source_state"] | undefined;
    const reason = noteParts.slice(2).join("|").trim();
    // The stored row keeps the period only in its sentence: "Treasury 10Y is 4.18 percent (2026-12-24)."
    const period = /\((\d{4}-[\d-]+)\)\.$/.exec(reason)?.[1];
    const input: MacroStressInput = {
      registry_id: registryId,
      label: labelFromRegistry(registryId),
      category: categoryOrder.includes(category as MacroStressCategory)
        ? (category as MacroStressCategory)
        : normalizeCategory(undefined, registryId),
      pressure: pressureFromPoints(subScore.normalized_score),
      ...(isFiniteNumber(subScore.normalized_score) ? { points: subScore.normalized_score } : {}),
      source_state: sourceState === "official" || sourceState === "partial" || sourceState === "missing"
        ? sourceState
        : subScore.available
        ? "official"
        : "missing",
      ...(isFiniteNumber(subScore.raw_value) ? { value: subScore.raw_value } : {}),
      ...(period ? { period } : {}),
      reason: reason.length > 0 ? reason : "Derived from stored macro compatibility snapshot.",
      ...(subScore.provider?.trim() ? { source_name: subScore.provider.trim() } : {}),
      ...(subScore.retrieved_at ? { retrieved_at: subScore.retrieved_at } : {}),
    };
    inputs.push(input);
  }

  const omissions = normalizeLegacyOmissions(snapshot.missing_inputs);
  const state = stateFromInputs(inputs);
  const summary = summaryFromSnapshot(state, inputs, omissions);
  const noMaterialChange =
    inputs.every((entry) => entry.pressure === "low" || entry.pressure === "unknown") &&
    omissions.length === 0;

  return {
    snapshot_id: snapshot.id,
    as_of: snapshot.market_date,
    generated_at: snapshot.calculated_at,
    state,
    summary,
    no_material_change: noMaterialChange,
    inputs,
    omissions,
  };
}

// ---- App compatibility (M3) ----
// The Android parser (ProductApiClient.mapSentimentSnapshot) needs a numeric `score` and reads `label`,
// `sub_scores` and `missing_inputs`. The old server sent only the Macro Stress shape, so the app dropped every
// row and the screen stayed empty. These extra fields are additive: every existing field keeps its name and value.
// Score: 0-100, higher means more macro pressure (the app's own label fallback reads it that way).

export type AppMacroStressLabel = "elevated_pressure" | "balanced" | "low_pressure" | "insufficient_data";

export interface AppMacroStressSnapshot extends MacroStressSnapshot {
  id: string;
  market_date: string;
  calculated_at: string;
  /** Null when the snapshot has no honest reading (insufficient_data); the app then drops the row. */
  score: number | null;
  label: AppMacroStressLabel;
  sub_scores: FearGreedSubScore[];
  missing_inputs: string[];
}

function appLabel(state: MacroStressState): AppMacroStressLabel {
  if (state === "elevated") return "elevated_pressure";
  if (state === "mixed") return "balanced";
  if (state === "stable") return "low_pressure";
  return "insufficient_data";
}

/**
 * The 0-100 score the app shows: the average pressure of the known inputs, the same number the state is the band of,
 * or null when there is no honest reading (insufficient_data): the app then says "no reading yet" instead of a
 * made-up 50.
 */
export function stressScore(snapshot: MacroStressSnapshot): number | null {
  if (snapshot.state === "insufficient_data") return null;
  const average = averagePressure(snapshot.inputs);
  if (average === null) return null;
  return Math.max(0, Math.min(100, Number(average.toFixed(2))));
}

/**
 * A day of the made-up numbers the job sent before it read the real ones (until 21 December 2026): they carry a fixed
 * time from long before the day they are for, and a real number is never read before its day. Such a day is not history:
 * next to the first real days it looked like a jump of 15 points.
 */
export function isTestReading(snapshot: FearGreedSnapshot): boolean {
  const read = snapshot.sub_scores.map((s) => s.retrieved_at?.slice(0, 10)).filter((d): d is string => !!d);
  return read.length > 0 && read.every((day) => day < snapshot.market_date);
}

export function toAppMacroStress(legacy: FearGreedSnapshot): AppMacroStressSnapshot {
  const snapshot = legacySnapshotToMacroStress(legacy);
  return {
    ...snapshot,
    id: snapshot.snapshot_id,
    market_date: snapshot.as_of,
    calculated_at: snapshot.generated_at,
    score: stressScore(snapshot),
    label: appLabel(snapshot.state),
    sub_scores: legacy.sub_scores.filter((s) => !s.input_name.startsWith("__")),
    missing_inputs: legacy.missing_inputs,
  };
}

/** One day of the real past as a stored row would hold it. */
export function pressureDaySnapshot(day: PressureDay): FearGreedSnapshot {
  const at = `${day.date}T22:00:00.000Z`;
  return macroStressToLegacySnapshot(buildMacroStressSnapshot({
    asOf: day.date,
    generatedAt: at,
    observations: PRESSURE_NUMBERS.map((number) => ({
      registry_id: number.id,
      value: day.values[number.id],
      unit: number.unit,
      // The built-in past keeps the day a yield is for; of the others only that they were known on this day.
      ...(number.part === "rates" ? { period: day.date } : {}),
      category: number.part,
      retrieval: { source: { source_name: number.source }, retrieved_at: at },
    })),
  }));
}

/**
 * Today's numbers, with the last known one in place of a number that could not be read today. An office that does not
 * answer for a day would otherwise move the score by ten points or more, and send alerts, without any news. The number
 * keeps the time it was read, so it stands only until its next one is due and is never passed on for longer.
 * `last` is newest first: a day on which nothing could be read does not hide the numbers of the day before it.
 */
export function fillFromLast(
  observations: OfficialMacroObservation[],
  last: MacroStressInput[],
  asOf: string,
): OfficialMacroObservation[] {
  // Nothing came in at all: that is a day without a reading, not yesterday once more.
  if (!observations.some((o) => isFiniteNumber(o.value))) return observations;
  const read = new Map(
    observations.map((o) => [o.registry_id?.trim().toUpperCase(), isFiniteNumber(o.value)]),
  );
  const filled = PRESSURE_NUMBERS.flatMap((number): OfficialMacroObservation[] => {
    if (read.get(number.id)) return [];
    const old = last.find((input) => input.registry_id === number.id && isFiniteNumber(input.value));
    if (!isFiniteNumber(old?.value) || !old.retrieved_at) return [];
    const age = (Date.parse(asOf) - Date.parse(old.retrieved_at)) / 86_400_000;
    if (!(age <= number.standsDays)) return [];
    return [{
      registry_id: number.id,
      value: old.value,
      unit: number.unit,
      ...(old.period ? { period: old.period } : {}),
      category: number.part,
      retrieval: {
        source: { source_name: old.source_name ?? number.source },
        retrieved_at: old.retrieved_at,
      },
    }];
  });
  const ids = new Set(filled.map((o) => o.registry_id));
  return [...observations.filter((o) => !ids.has(o.registry_id?.trim().toUpperCase())), ...filled];
}

// How hard each scenario hits. The user can change it; without a choice a run uses `default`, which gives the scores the
// scenario always gave (DECISIONS D11, D12). The app draws its slider from these fields, so a new range needs no update.
import type { ScenarioStressTemplateId } from "./types.ts";

export interface ScenarioShock {
  // What the slider asks.
  question: string;
  // One line on what the number is measured against.
  note: string;
  // The chosen number in words, with {value} in its place.
  label: string;
  // The scenario's title at this number. null: the title does not name one.
  title: string | null;
  min: number;
  max: number;
  step: number;
  default: number;
}

export const scenarioShocks: Record<ScenarioStressTemplateId, ScenarioShock> = {
  rates_higher_for_longer: {
    question: "How much more interest do companies pay?",
    note: "0% is what each company paid in its last yearly report.",
    label: "{value}% more",
    title: null,
    min: 0,
    max: 200,
    step: 10,
    default: 0,
  },
  recession_in_6m: {
    question: "How deep is the recession?",
    note: "100% is as bad as each company's own worst year for sales since 2008.",
    label: "{value}% of its worst year",
    title: null,
    min: 50,
    max: 200,
    step: 10,
    default: 100,
  },
  usd_up_10: {
    question: "How much does the dollar rise?",
    note: "Money earned abroad is then worth less in dollars.",
    label: "{value}%",
    title: "Dollar rises {value}%",
    min: 1,
    max: 40,
    step: 1,
    default: 10,
  },
  ai_hype_burst: {
    question: "How much of the recent growth is lost?",
    note: "The sales a technology company added in the last three years.",
    label: "{value}% of three years",
    title: null,
    min: 10,
    max: 100,
    step: 10,
    default: 50,
  },
  oil_120_spike: {
    question: "What does a barrel of oil cost?",
    note: "Measured against oil at about $70 a barrel.",
    label: "${value}",
    title: "Oil jumps to ${value}",
    min: 80,
    max: 200,
    step: 5,
    default: 120,
  },
};

// The price the oil scenario is measured against.
export const OIL_BASE_USD = 70;

export const shockLabel = (shock: ScenarioShock, value: number) =>
  shock.label.replace("{value}", String(value));

export function isShockValue(shock: ScenarioShock, value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= shock.min && value <= shock.max;
}

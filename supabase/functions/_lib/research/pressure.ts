// How Market pressure gives a number its points, and the real past behind them (docs/rebuild/DECISIONS.md D32).
// A number gets the share of weeks from February 2007 to the end of 2025 in which it was lower: 80 points means
// "higher than in 80 of 100 weeks". Those years hold two recessions, zero and high interest rates, and they do not
// move, so the points of one day never change afterwards.
import { PRESSURE_HISTORY_CSV } from "./pressure_history.ts";

export type PressurePart = "rates" | "inflation" | "labor" | "stress" | "dollar";

export interface PressureNumber {
  id: string;
  label: string;
  part: PressurePart;
  unit: string;
  source: string;
  /** For how many days a number that could not be read today still stands: until its next one is due. */
  standsDays: number;
}

const TREASURY = "U.S. Treasury";
const BLS = "Bureau of Labor Statistics";

/** In the order of the columns of the history. */
export const PRESSURE_NUMBERS: PressureNumber[] = [
  {
    id: "TREASURY_DAILY_2Y",
    label: "Treasury 2Y",
    part: "rates",
    unit: "percent",
    source: TREASURY,
    standsDays: 10,
  },
  {
    id: "TREASURY_DAILY_10Y",
    label: "Treasury 10Y",
    part: "rates",
    unit: "percent",
    source: TREASURY,
    standsDays: 10,
  },
  {
    id: "BLS_CPI_U_ALL_ITEMS",
    label: "CPI-U All Items",
    part: "inflation",
    unit: "percent_yoy",
    source: BLS,
    standsDays: 45,
  },
  {
    id: "BLS_UNEMPLOYMENT_RATE",
    label: "Unemployment Rate",
    part: "labor",
    unit: "percent",
    source: BLS,
    standsDays: 45,
  },
  {
    id: "UNEMPLOYMENT_RISE",
    label: "Unemployment above its low of the year before",
    part: "labor",
    unit: "percentage_points",
    source: BLS,
    standsDays: 45,
  },
  {
    id: "MARKET_STRESS",
    label: "OFR Financial Stress Index",
    part: "stress",
    unit: "index",
    source: "Office of Financial Research",
    standsDays: 10,
  },
  {
    id: "DOLLAR_OVER_A_YEAR",
    label: "US dollar over 12 months",
    part: "dollar",
    unit: "percent_yoy",
    source: "Federal Reserve",
    standsDays: 14,
  },
];

const BY_ID = new Map(PRESSURE_NUMBERS.map((number) => [number.id, number]));
export const pressureNumber = (id: string): PressureNumber | undefined => BY_ID.get(id);

const SCALE_UNTIL = "2026-01-01";

export interface PressureDay {
  date: string;
  values: Record<string, number>;
}

function parse(csv: string): PressureDay[] {
  return csv.trim().split("\n").map((line) => {
    const [date, ...cells] = line.split(",");
    return {
      date,
      values: Object.fromEntries(PRESSURE_NUMBERS.map((number, i) => [number.id, Number(cells[i])])),
    };
  });
}

/** One day a week from February 2007, every trading day of 2026 up to the day this was built. Oldest first. */
export const PRESSURE_HISTORY: PressureDay[] = parse(PRESSURE_HISTORY_CSV);

const SCALE = new Map(PRESSURE_NUMBERS.map((number) => [
  number.id,
  PRESSURE_HISTORY.filter((day) => day.date < SCALE_UNTIL).map((day) => day.values[number.id])
    .sort((a, b) => a - b),
]));

/** How many of the sorted numbers come before the first one that is not below (or, with `upTo`, that is above) the value. */
function countBelow(sorted: number[], value: number, upTo: boolean): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (upTo ? sorted[middle] <= value : sorted[middle] < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** 0 to 100; null for a number that has no scale or came in another unit. Weeks with the same number count half. */
export function pressurePoints(id: string, value: number | undefined, unit?: string): number | null {
  const number = BY_ID.get(id);
  if (!number || value === undefined || !Number.isFinite(value) || (unit && unit !== number.unit)) {
    return null;
  }
  const sorted = SCALE.get(id)!;
  const share = (countBelow(sorted, value, false) + countBelow(sorted, value, true)) / 2 / sorted.length;
  return Math.round(share * 1000) / 10;
}

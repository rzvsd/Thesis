// The six numbers a person can put a check on, in the order the app shows them.
export const METRICS = [
  "sales_growth",
  "profit_growth",
  "gross_margin",
  "operating_margin",
  "net_margin",
  "free_cash_flow",
] as const;
export type Metric = typeof METRICS[number];
export type Basis = "quarter" | "twelve_months" | "year";

// Percent with one decimal, or whole millions of the company's currency.
export const unitOf = (metric: Metric): "percent" | "money" =>
  metric === "free_cash_flow" ? "money" : "percent";

export interface MetricFigure {
  metric: Metric;
  // null: the company does not report it for its newest period. Then the rest is null too.
  value: number | null;
  period_end: string | null;
  basis: Basis | null;
  // The same metric one period earlier.
  previous_value: number | null;
  previous_period_end: string | null;
}

export interface CheckFigures {
  currency: string;
  // The last day of the newest period the company reported on, and the day that report was filed.
  period_end: string;
  filed: string;
  metrics: MetricFigure[]; // always all six
}

export const notReported = (metric: Metric): MetricFigure => ({
  metric,
  value: null,
  period_end: null,
  basis: null,
  previous_value: null,
  previous_period_end: null,
});

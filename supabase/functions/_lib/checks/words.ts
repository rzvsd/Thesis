// The alert about a person's checks after new results. The words follow docs/app-redesign/WORDS.md.
import { type Metric, unitOf } from "./metrics.ts";
import { type CheckResult, holds } from "./rules.ts";

const NAMES: Record<Metric, string> = {
  sales_growth: "Sales growth",
  profit_growth: "Profit growth",
  gross_margin: "Gross margin",
  operating_margin: "Operating margin",
  net_margin: "Profit margin",
  free_cash_flow: "Free cash flow",
};

function amount(metric: Metric, value: number, currency: string): string {
  if (unitOf(metric) === "percent") return `${value}%`;
  const sign = value < 0 ? "-" : "";
  const [size, name] = Math.abs(value) >= 1e6
    ? [1e6, "trillion"]
    : Math.abs(value) >= 1e3
    ? [1e3, "billion"]
    : [1, "million"];
  // All digits: rounded, a number just under the line would look like one that is on it.
  const money = (Math.abs(value) / Number(size)).toLocaleString("en-US", { maximumFractionDigits: 6 });
  return `${sign}${currency === "USD" ? "$" : `${currency} `}${money} ${name}`;
}

function sentence({ metric, limit, value }: CheckResult, currency: string): string {
  if (value === null) return `${NAMES[metric]} is not reported this time.`;
  const side = value === limit ? "right on" : value > limit ? "above" : "below";
  return `${NAMES[metric]} was ${amount(metric, value, currency)}, ${side} your ${
    amount(metric, limit, currency)
  }.`;
}

export function checksAlert(
  ticker: string,
  results: CheckResult[],
  currency: string,
): { title: string; body: string } {
  const all = results.length;
  const kept = results.filter((r) => r.status === "holds").length;
  const broken = results.filter((r) => r.status === "broken");
  const missing = results.filter((r) => r.status === "not_reported");
  // One that held a period earlier is the news; one that never held comes after it.
  const first =
    broken.find((r) => r.previous_value !== null && holds(r.direction, r.limit, r.previous_value)) ??
      broken[0] ?? missing[0] ?? results[0];
  return { title: `${ticker}: ${count(all, kept, missing.length)}`, body: sentence(first, currency) };
}

function count(all: number, kept: number, missing: number): string {
  if (missing === all) {
    return all === 1 ? "your check has no number this time" : "your checks have no numbers this time";
  }
  if (all === 1) return kept ? "your check holds" : "your check does not hold";
  if (kept === all) return all === 2 ? "both of your checks hold" : `all ${all} of your checks hold`;
  const broken = all - kept - missing;
  if (kept === 0 && missing > 0) {
    return `${broken} of your ${all} checks ${broken === 1 ? "does" : "do"} not hold`;
  }
  return kept === 0
    ? `none of your ${all} checks holds`
    : `${kept} of your ${all} checks ${kept === 1 ? "holds" : "hold"}`;
}

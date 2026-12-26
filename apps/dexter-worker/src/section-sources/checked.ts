// The AI texts may only use numbers the page shows. The quarters and balance sheets for them are read from the SEC data
// a second time, so after the number check (DECISIONS D22) they are held against the pack: a figure that is not in it, or
// that was taken out because the company's report prints another one, does not reach the texts.
import type { FactPack } from "../fact-pack/types";

export function keepPackFigures(pack: FactPack, end: string, values: object): void {
  if (!pack.check) return;
  const row = [...(pack.quarters ?? []), ...pack.annual].filter((one) => one.period_end === end);
  const figures = values as Record<string, unknown>;
  for (const [field, value] of Object.entries(figures)) {
    if (typeof value !== "number") continue;
    if (row.some((one) => (one as unknown as Record<string, unknown>)[field] === value)) continue;
    delete figures[field];
    // Cash without the investments that belong to it would be set against all borrowings.
    if (field === "short_term_investments") delete figures.cash;
  }
}

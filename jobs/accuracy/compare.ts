// Sets one figure of Thesis against the printed one.
import type { Ours } from "./ours.ts";
import { findDebt, findFigure, type Page } from "./statements.ts";

export type Answer =
  | "same"
  | "same, printed with the other sign" // a tax, printed as a payment
  | "different"
  | "wrong tag" // different, and the printed line has another tag than the one Thesis read
  | "we show nothing" // the report prints it
  | "not found by the tool"
  | "nothing to compare"; // neither side has it

export interface Line extends Ours {
  printed: number | null;
  label: string;
  printedTag: string;
  leases: boolean;
  answer: Answer;
}

export function compare(ours: Ours, pages: Page[]): Line {
  const found = ours.figure === "debt_total"
    ? findDebt(pages, ours.end)
    : findFigure(pages, ours.figure, ours.end, ours.months);
  let answer: Answer;
  if (!found) {
    answer = ours.value === null ? "nothing to compare" : "not found by the tool";
  } else if (ours.value === null) answer = "we show nothing";
  // Half of the last printed digit, for every line that was added up.
  else if (
    Math.abs(ours.value - found.value) <= found.digit * 0.5 * found.lines + 1e-6
  ) answer = "same";
  else if (
    ours.figure === "income_tax" && Math.abs(ours.value + found.value) <= found.digit * 0.5
  ) answer = "same, printed with the other sign";
  else if (
    ours.tag && found.tag &&
    !found.tag.split(" + ").every((tag) => ours.tag.includes(tag))
  ) {
    answer = "wrong tag";
  } else answer = "different";
  return {
    ...ours,
    printed: found?.value ?? null,
    label: found?.label ?? "",
    printedTag: found?.tag ?? "",
    leases: found?.leases ?? false,
    answer,
  };
}

export function amount(value: number | null, figure: string): string {
  if (value === null) return "-";
  if (figure === "eps_diluted") return value.toFixed(2);
  return (value / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 });
}

export function tableRow(ticker: string, line: Line): string {
  const what = line.months === 3 ? `${line.figure} (quarter)` : line.figure;
  const note = [
    line.label,
    line.leases ? "leases included" : "",
    line.answer === "wrong tag" ? line.printedTag : "",
  ]
    .filter(Boolean).join("; ");
  const cells = [
    ticker,
    what,
    line.end,
    amount(line.value, line.figure),
    amount(line.printed, line.figure),
    line.answer,
    note.replaceAll("|", "/"),
  ];
  return `| ${cells.join(" | ")} |`;
}

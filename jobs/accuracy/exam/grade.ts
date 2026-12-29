// Marks the engine's figures against the answers written from the printed reports (answers.json). score.ts runs it.
import type { AnnualFacts } from "../../../supabase/functions/_lib/reports/deep_dive_v2/fact_pack.ts";

export interface Answer {
  report: string;
  figure: "sales" | "profit" | "eps" | "ocf" | "capex" | "cash" | "invested" | "debt";
  /** The printed lines the answer is the sum of. None: the report prints no such line, so the answer is 0. */
  lines: string[];
  /** By month of the period's end, in millions; eps in dollars. */
  values: Record<string, number>;
  /** As right as the first: with or without leases, with a part that only the notes print, or as the report of that
   *  very year printed it, where a later one gives the same day anew (Pfizer's cash of 2019). */
  also?: Record<string, number | number[]>;
}

export interface Event {
  end: string;
  millions: number;
  shows: "profit" | "cash";
  effect: "+" | "-";
  what: string;
}

export type Answers = Record<string, { figures: Answer[]; events?: Event[] }>;

export const FIELD = {
  sales: "revenue",
  profit: "net_income",
  eps: "eps_diluted",
  ocf: "operating_cash_flow",
  capex: "capex",
  cash: "cash",
  invested: "short_term_investments",
  debt: "debt_total",
} as const;

export type Mark = { answer: "right" | "wrong" | "missing"; line: string };

const DAY = 86_400_000;
const isMonth = (day: string, month: string) =>
  Math.abs(Date.parse(day) - Date.parse(`${month}-15`)) < 25 * DAY;

/** One mark for each answer whose year the engine shows. */
export function grade(ticker: string, figures: Answer[], annual: AnnualFacts[]): Mark[] {
  const marks: Mark[] = [];
  for (const { figure, values, also, report } of figures) {
    for (const [end, printed] of Object.entries(values)) {
      const row = annual.find((one) => isMonth(one.period_end, end));
      if (!row) continue;
      const raw = row[FIELD[figure]];
      const ours = raw === undefined || raw === null ? null : figure === "eps" ? raw : raw / 1e6;
      // Investments are judged beside the cash they are added to: 4 million next to 6 billion changes nothing.
      const beside = figure === "invested"
        ? figures.find((one) => one.figure === "cash" && one.report === report)?.values[end] ?? 0
        : 0;
      const room = figure === "eps" ? 0.011 : Math.max((Math.abs(printed) + beside) * 0.006, 0.01);
      const isRight = (ours === null && printed === 0) ||
        (ours !== null &&
          [printed, also?.[end]].flat().some((one) => one !== undefined && Math.abs(ours - one) <= room));
      const answer = isRight ? "right" : ours === null ? "missing" : "wrong";
      marks.push({
        answer,
        line: `${ticker} ${end} ${figure}: ours ${ours}, printed ${printed} [${
          row.concepts?.[FIELD[figure]] ?? ""
        }]`,
      });
    }
  }
  return marks;
}

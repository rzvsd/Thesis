// Lets the engine take the exam: its figures against the answers written from the printed reports (answers.json).
// Needs only the SEC's data files, no contact address:
//   deno run --allow-net=data.sec.gov,www.sec.gov --allow-env --allow-read --allow-write=/tmp jobs/accuracy/exam/grade.ts
import file from "./answers.json" with { type: "json" };
import type { AnnualFacts } from "../../../supabase/functions/_lib/reports/deep_dive_v2/fact_pack.ts";

export interface Answer {
  report: string;
  figure: "sales" | "profit" | "eps" | "ocf" | "capex" | "cash" | "invested" | "debt";
  /** The printed lines the answer is the sum of. None: the report prints no such line, so the answer is 0. */
  lines: string[];
  /** By month of the period's end, in millions; eps in dollars. */
  values: Record<string, number>;
  /** As right as the first: with or without leases, or with a part that only the notes print. */
  also?: Record<string, number>;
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
          [printed, also?.[end]].some((one) => one !== undefined && Math.abs(ours - one) <= room));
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

if (import.meta.main) {
  const { buildPack } = await import("../packs.ts");
  const { companiesFor } = await import("../list.ts");
  const { read } = await import("../sec.ts");
  const answers = file as unknown as Answers;
  const wanted = Deno.args.length > 0 ? Deno.args : Object.keys(answers);
  const companies = await companiesFor(
    wanted,
    async () => JSON.parse(await read("https://www.sec.gov/files/company_tickers.json")),
  );
  const log = console.log;
  console.log = () => undefined; // the runner's own log lines
  const marks: Mark[] = [];
  const work = async () => {
    for (let one = companies.shift(); one; one = companies.shift()) {
      const built = await buildPack(one);
      marks.push(
        ...grade(one.ticker, answers[one.ticker]!.figures, built?.pack.annual as AnnualFacts[] ?? []),
      );
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  const count = (answer: Mark["answer"]) => marks.filter((one) => one.answer === answer);
  for (const { answer, line } of marks) if (answer !== "right") log(`${answer}: ${line}`);
  const bad = new Set([...count("wrong"), ...count("missing")].map((one) => one.line.split(" ")[0]));
  log(
    `\nRight ${count("right").length}, wrong ${count("wrong").length}, missing ${count("missing").length}.`,
  );
  log(`Companies without a slip: ${wanted.length - bad.size} of ${wanted.length}.`);
  if (count("wrong").length > 0) Deno.exit(1);
}

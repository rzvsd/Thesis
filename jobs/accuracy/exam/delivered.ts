// The exam for the Deep Dive as it is handed over: with the printed balance sheets in it and without the figures that
// differ. Needs the reports themselves, so it runs in the workflow (check.ts exam --delivered).
import { checkPack, withoutDifferent } from "../../../supabase/functions/_lib/figure_check/check.ts";
import type { Read } from "../../../supabase/functions/_lib/figure_check/reports.ts";
import { STRICTNESS, verdict } from "../../../supabase/functions/_lib/figure_check/rule.ts";
import type { AnnualFacts } from "../../../supabase/functions/_lib/reports/deep_dive_v2/fact_pack.ts";
import type { Build } from "../deep_dives.ts";
import type { Listed } from "../list.ts";
import { read as readSec } from "../sec.ts";
import file from "./answers.json" with { type: "json" };
import { type Answers, grade, type Mark } from "./grade.ts";

const answers = file as unknown as Answers;

export interface Delivered {
  marks: Mark[];
  /** Why the Deep Dive is not handed over, if it is not. */
  refused?: string;
}

export async function examDelivered(
  one: Listed,
  build: Build,
  read: Read = readSec,
): Promise<Delivered | null> {
  const built = await build(one);
  const key = answers[one.ticker];
  if (!built?.pack.annual.length || !key) return null;
  const check = await checkPack(built.pack, { read, restated: built.restated });
  const pack = withoutDifferent(built.pack, check);
  const said = verdict(pack, { strictness: STRICTNESS, priced: true });
  return {
    marks: grade(one.ticker, key.figures, pack.annual as unknown as AnnualFacts[]),
    ...(said.ok ? {} : { refused: said.message }),
  };
}

export function scoreLines(all: Array<Delivered & { ticker: string }>): string[] {
  const marks = all.flatMap((one) => one.marks);
  const count = (answer: Mark["answer"]) => marks.filter((one) => one.answer === answer).length;
  const refused = all.filter((one) => one.refused);
  return [
    ...marks.filter((one) => one.answer !== "right").map((one) => `${one.answer}: ${one.line}`),
    ...refused.map((one) => `refused: ${one.ticker}: ${one.refused}`),
    `As delivered: right ${count("right")}, wrong ${count("wrong")}, missing ${count("missing")}, ` +
    `${refused.length} of ${all.length} Deep Dives refused.`,
  ];
}

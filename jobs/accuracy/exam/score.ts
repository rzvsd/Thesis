// Lets the engine take the exam and prints the score. Needs only the SEC's data files, no contact address:
//   deno run --allow-net=data.sec.gov,www.sec.gov --allow-env --allow-read --allow-write=/tmp jobs/accuracy/exam/score.ts
// Kept apart from grade.ts: it needs the worker's packages for its types, so no test may import it (packs.ts).
import type { AnnualFacts } from "../../../supabase/functions/_lib/reports/deep_dive_v2/fact_pack.ts";
import { companiesFor } from "../list.ts";
import { buildPack } from "../packs.ts";
import { read } from "../sec.ts";
import file from "./answers.json" with { type: "json" };
import { type Answers, grade, type Mark } from "./grade.ts";

const answers = file as unknown as Answers;
const wanted = Deno.args.length > 0 ? Deno.args : Object.keys(answers);
const companies = await companiesFor(
  wanted,
  async () => JSON.parse(await read("https://www.sec.gov/files/company_tickers.json")),
);
const log = console.log;
console.log = () => undefined; // the runner's own log lines
const marks: Mark[] = [];
// The SEC did not answer, or the engine made nothing: that is no clean result.
const unread: string[] = [];
const work = async () => {
  for (let one = companies.shift(); one; one = companies.shift()) {
    const built = await buildPack(one);
    if (!built?.pack.annual.length) {
      unread.push(one.ticker);
      continue;
    }
    marks.push(
      ...grade(one.ticker, answers[one.ticker]!.figures, built.pack.annual as AnnualFacts[]),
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
log(`Companies without a slip: ${wanted.length - bad.size - unread.length} of ${wanted.length}.`);
if (unread.length > 0) log(`Not marked, no figures: ${unread.join(", ")}.`);
if (count("wrong").length > 0 || unread.length > 0) Deno.exit(1);

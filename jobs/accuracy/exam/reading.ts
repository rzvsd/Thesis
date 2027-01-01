// Lets the AI part of the engine read the newest yearly report of the companies named, and marks what it found.
// With the word "judge" first it takes each company through the whole engine (judging.ts).
// Started by the workflow rebuild-engine-exam: it costs money, at most MAX_USD.
import { filingHtmlToText } from "../../../apps/dexter-worker/src/section-sources/filing-html.ts";
import { hasContactAddress } from "../../../supabase/functions/_lib/figure_check/reports.ts";
import {
  type Business,
  readBusiness,
} from "../../../supabase/functions/_lib/reading/business.ts";
import { readEvents } from "../../../supabase/functions/_lib/reading/events.ts";
import { paragraphsAbove } from "../../../supabase/functions/_lib/reading/paragraphs.ts";
import { floorOf } from "../../../supabase/functions/_lib/reading/pack.ts";
import { mapAnnualFacts } from "../../../supabase/functions/_lib/sec/fact_pack/companyfacts.ts";
import { filerOf } from "../../../supabase/functions/_lib/sec/fact_pack/successors.ts";
import { companiesFor, type Listed } from "../list.ts";
import { AGENT, facts, read, yearlyReports } from "../sec.ts";
import { newAi } from "../../../supabase/functions/_lib/reading/ai.ts";
import file from "./answers.json" with { type: "json" };
import { mayStart, moneyLeft } from "./account.ts";
import { named } from "./companies.ts";
import { judge } from "./judging.ts";
import { gradeEvents } from "./events.ts";
import type { Answers } from "./grade.ts";

const need = (name: string) => {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
};
const model = need("DEXTER_OPENROUTER_MODEL");
if (
  !model.endsWith(":free") &&
  Deno.env.get("DEXTER_ALLOW_PAID_MODELS") !== "true"
) {
  throw new Error(
    "This AI model costs money and DEXTER_ALLOW_PAID_MODELS is not true",
  );
}
const maxUsd = Number(need("MAX_USD"));
if (!(maxUsd > 0 && maxUsd <= 1)) {
  throw new Error("MAX_USD must be above 0 and at most 1");
}
if (!hasContactAddress(AGENT)) {
  throw new Error("SEC_USER_AGENT has no contact address");
}
// With the word "balance" nothing is read: the run only says whether the account has enough.
const account = mayStart(
  await moneyLeft(need("OPENROUTER_API_KEY")),
  maxUsd,
);
console.log(account.words);
// A free model is not paid for: a low account is no reason to stop it.
if (!account.start && !model.endsWith(":free")) Deno.exit(1);
if (Deno.args.includes("balance")) Deno.exit(0);
const { ask, meter } = newAi({
  key: need("OPENROUTER_API_KEY"),
  model,
  maxUsd,
});

const answers = file as unknown as Answers;
const millions = (value: number) =>
  `${(value / 1e6).toLocaleString("en-US", { maximumFractionDigits: 1 })}M`;

async function one({ ticker, cik }: Listed): Promise<string[]> {
  const before = meter.spent;
  const { annual } = mapAnnualFacts(await facts(cik));
  const [newest] = await yearlyReports(cik);
  if (!newest || annual.length === 0) return [`== ${ticker}: no yearly report`];
  const last = annual.filter((row) => row.period_end <= newest.reportDate)
    .slice(-3);
  const floor = floorOf(last);
  const filer = Number(
    filerOf(String(cik).padStart(10, "0"), newest.accession),
  );
  const html = await read(
    `https://www.sec.gov/Archives/edgar/data/${filer}/${
      newest.accession.replaceAll("-", "")
    }/${newest.document}`,
  );
  const text = filingHtmlToText(html);
  const years = last.map((row) => ({
    end: row.period_end,
    name: row.fiscal_year,
  }));
  const chars = paragraphsAbove(text, floor).join("\n").length;
  const [reading, business] = await Promise.all([
    readEvents(ticker, text, years, floor, ask),
    readBusiness(ticker, text, ask),
  ]);
  const cost = `${chars} of ${text.length} characters read, $${
    (meter.spent - before).toFixed(4)
  } so far`;
  if (!reading) {
    return [`== ${ticker}: NOT READ, from ${millions(floor)}, ${cost}`];
  }
  const { found, missed, small, extra } = gradeEvents(
    answers[ticker]?.events ?? [],
    reading.events,
    floor,
  );
  score.found += found.length;
  score.missed += missed.length;
  score.extra += extra.length;
  // A report whose sentences are cut into pieces, or that writes its amounts in another way.
  const odd = chars > 5_000
    ? []
    : text.split("\n").filter((line) => /impair|settle|\$\s?\d/i.test(line))
      .slice(0, 25);
  return [
    ...odd.map((line) => `  odd ${line.slice(0, 220)}`),
    `== ${ticker}: from ${millions(floor)}, ${cost}`,
    ...found.map((words) => `  found   ${words}`),
    ...missed.map((words) => `  MISSED  ${words}`),
    ...small.map((words) => `  small   ${words}`),
    ...extra.map((event) =>
      `  extra   ${event.year_end.slice(0, 7)} ${event.effect}${
        millions(event.amount)
      } ${event.shows} ${event.kind}${
        event.comes_back ? " (every year)" : ""
      }: ${event.what} | "${event.quote.slice(0, 420)}"`
    ),
    ...businessLines(business),
    ...reading.dropped.filter((drop) => drop.why !== "too small to matter").map(
      (drop) =>
        `  dropped (${drop.why}) ${drop.what} | "${drop.quote.slice(0, 200)}"`,
    ),
  ];
}

function businessLines(read: Business | null): string[] {
  if (!read) return ["  business NOT READ"];
  return Object.entries(read).flatMap(([on, points]) =>
    (points as Business["sells"]).map((one) =>
      `  ${on}: ${one.words} | "${one.quote.slice(0, 200)}"`
    )
  );
}

const isJudging = Deno.args.includes("judge");
const score = { found: 0, missed: 0, extra: 0 };
const waiting = await companiesFor(
  Deno.args.filter((word) => word !== "judge").flatMap(named),
  async () =>
    JSON.parse(await read("https://www.sec.gov/files/company_tickers.json")),
);
const count = waiting.length;
await Promise.all([1, 2, 3].map(async () => {
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    const lines = await (isJudging ? judge(next, ask) : one(next)).catch((
      err,
    ) => [`== ${next!.ticker}: ${err instanceof Error ? err.message : err}`]);
    console.log(lines.join("\n"));
  }
}));
console.log(
  `\nEvents of the exam: ${score.found} found, ${score.missed} missed, ${score.extra} more to look at. ` +
    `${count} companies, ${meter.calls} questions, ${meter.tokens.read} tokens read and ${meter.tokens.written} written, ` +
    `$${meter.spent.toFixed(4)} spent${
      meter.refused
        ? `, ${meter.refused} questions not asked (limit of the run)`
        : ""
    }.`,
);

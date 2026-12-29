// Checks the numbers of Thesis against the statements the companies filed. See README.md.
import { hasContactAddress } from "../../supabase/functions/_lib/figure_check/reports.ts";
import { type Found, lineOf, look, marksOf, totals } from "./before_buy.ts";
import { checkCompany, newTally, summary } from "./deep_dives.ts";
import { checkDayPrices } from "./day_prices.ts";
import { EXAM } from "./exam/companies.ts";
import { balancePages } from "./exam/balance_pages.ts";
import { type Delivered, examDelivered, scoreLines } from "./exam/delivered.ts";
import { printExam } from "./exam/print.ts";
import { checkFigures } from "./figures.ts";
import { companiesFor } from "./list.ts";
import { buildPack } from "./packs.ts";
import { AGENT, read } from "./sec.ts";

const flag = (name: string) => Deno.args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const has = (name: string) => Deno.args.includes(`--${name}`);
const companies = await companiesFor(
  Deno.args.filter((a) => !a.startsWith("--")).flatMap((word) => word === "exam" ? EXAM : [word]),
  async () => JSON.parse(await read("https://www.sec.gov/files/company_tickers.json")),
);

if (["figures", "pages", "facts-only"].some(has)) {
  const isWhole = await checkFigures(companies, {
    factsOnly: has("facts-only"),
    showPages: has("pages"),
    save: flag("save"),
    before: flag("before"),
  });
  Deno.exit(isWhole ? 0 : 1);
}

if (!hasContactAddress(AGENT)) {
  console.error(
    "The SEC opens filed reports only to callers with a contact address. Set SEC_USER_AGENT.",
  );
  Deno.exit(1);
}
if (has("day-prices")) {
  await checkDayPrices(companies);
  Deno.exit(0);
}
// The workflow stops after 45 minutes: what is not reached by then is named at the end.
const until = Date.now() + Number(flag("minutes") ?? 38) * 60_000;
const tally = newTally();
const waiting = [...companies];
const failed: string[] = [];
const asksBeforeBuy = has("before-buy");
const found: Found[] = [];
const exam: Array<Delivered & { ticker: string }> = [];
const work = async () => {
  for (
    let one = waiting.shift();
    one;
    one = Date.now() < until ? waiting.shift() : undefined
  ) {
    try {
      if (has("exam-pages")) {
        console.log((await printExam(one)).join("\n"));
        continue;
      }
      if (has("balance-pages")) {
        for (const line of await balancePages(one, buildPack)) console.log(line);
        continue;
      }
      if (has("delivered")) {
        const taken = await examDelivered(one, buildPack);
        if (!taken) throw new Error("no figures, or not in the exam");
        exam.push({ ticker: one.ticker, ...taken });
        continue;
      }
      if (has("marks")) {
        console.log((await marksOf(one)).join("\n"));
        continue;
      }
      if (asksBeforeBuy) {
        const answer = await look(one);
        if (!answer) throw new Error("no yearly report");
        found.push(answer);
        console.log(lineOf(answer));
        continue;
      }
      const lines = await checkCompany(one, buildPack, tally);
      console.log(lines.join("\n"));
    } catch (err) {
      failed.push(
        `${one.ticker} (${err instanceof Error ? err.message : err})`,
      );
    }
  }
};
// The runner's own log lines, one for each pack, say nothing here.
const log = console.log;
console.log = (...words: unknown[]) => String(words[0]).startsWith('{"level"') ? undefined : log(...words);
await Promise.all([work(), work(), work()]);
if (!has("exam-pages") && !has("balance-pages")) {
  const end = has("delivered") ? scoreLines(exam) : asksBeforeBuy ? totals(found) : summary(tally);
  log(`\n${end.join("\n")}`);
}
if (failed.length > 0) log(`Could not be read: ${failed.join(", ")}.`);
if (waiting.length > 0) {
  log(
    `Out of time, not reached: ${waiting.map((one) => one.ticker).join(" ")}`,
  );
}

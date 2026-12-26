// What a number story can be about. Fixed rules pick the facts of one company from its official numbers and work out
// every figure, the big number and the bars. The AI only puts them into words (jobs/stories/run.mts), so a wrong sum
// cannot come from it. A figure the company did not report makes no story, never a guess.
import type { CompanyFiling } from "../sec/filings.ts";
import { isPeriodic } from "../sec/filings.ts";
import { numbersBehind } from "../sec/company.ts";
import { daysBetween } from "../sec/key_numbers.ts";
import { salesOf } from "../today/sales.ts";
import type { HistoryYear } from "../sec/history.ts";
import type { InsiderSummary } from "../sec/insider_trades.ts";
import type { CompanySecRow } from "../sec/store.ts";

export interface StoryBar {
  label: string;
  value: number;
  text: string;
}

export interface StorySource {
  title: string;
  url: string | null;
  date: string | null;
}

export interface StoryFact {
  // Topic and period: the same fact is not told twice.
  key: string;
  topic: string;
  // What the story should bring across.
  angle: string;
  // All the AI may use. Every number of the story must stand here.
  facts: string;
  figure: string | null;
  bars: StoryBar[] | null;
  // The direction of the change the story is about.
  way: "up" | "down" | null;
  source: StorySource;
}

const ANNUAL = /^(10-K|20-F|40-F)$/;
const BARS = 5;
// A quarter of 16 weeks is not "three months".
const QUARTER_DAYS = 100;
const SECONDS_A_YEAR = 365 * 24 * 3600;
const DAY = 86_400_000;
// New sales by quarter come first for this long after the report.
const FRESH_DAYS = 21;
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

type Known<K extends keyof HistoryYear> = HistoryYear & { [P in K]: NonNullable<HistoryYear[P]> };
const having = <K extends keyof HistoryYear>(years: HistoryYear[], ...keys: K[]) =>
  years.filter((y): y is Known<K> => keys.every((k) => y[k] !== null));

const month = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const digits = (n: number, places: number) => n.toLocaleString("en-US", { maximumFractionDigits: places });

function scaled(n: number): { amount: string; word: string; letter: string } {
  const size = Math.abs(n);
  const [by, word, letter] = size >= 999.5e9
    ? [1e12, " trillion", "T"] as const
    : size >= 999.5e6
    ? [1e9, " billion", "B"] as const
    : size >= 1e6
    ? [1e6, " million", "M"] as const
    : [1, "", ""] as const;
  const value = size / by;
  return { amount: digits(value, value >= 100 && by < 1e9 ? 0 : by === 1 ? 0 : 1), word, letter };
}

class Money {
  constructor(private readonly currency: string) {}
  get cents(): boolean {
    return this.currency === "USD";
  }
  private sign(): string {
    return this.currency === "USD" ? "$" : `${this.currency} `;
  }
  // "$478.8 billion"
  long(n: number): string {
    const s = scaled(n);
    return `${n < 0 ? "minus " : ""}${this.sign()}${s.amount}${s.word}`;
  }
  // "$478.8B"
  short(n: number): string {
    const s = scaled(n);
    return `${n < 0 ? "-" : ""}${this.sign()}${s.amount}${s.letter}`;
  }
}

const bars = <T extends HistoryYear>(years: T[], value: (y: T) => number, text: (n: number) => string) =>
  years.slice(-BARS).map((y): StoryBar => ({
    label: String(y.fiscal_year),
    value: Math.round(value(y) * 100) / 100,
    text: text(value(y)),
  }));

const wayOf = (now: number, before: number): "up" | "down" | null =>
  now === before ? null : now > before ? "up" : "down";

// Consecutive business years up to the newest: a missing year would make a change look faster than it was.
function unbroken<T extends HistoryYear>(years: T[], newest: number): T[] {
  if (years.at(-1)?.fiscal_year !== newest) return [];
  let from = years.length - 1;
  while (from > 0 && years[from - 1].fiscal_year === years[from].fiscal_year - 1) from--;
  return years.slice(from);
}

export function storyFacts(name: string, row: CompanySecRow, bosses: InsiderSummary | null): StoryFact[] {
  const out: StoryFact[] = [];
  const history = row.history;
  if (!row.keyNumbers || !history?.years.length) return out;
  const money = new Money(history.currency);
  const all = history.years;
  const last = all[all.length - 1];
  // A newer report is out and its numbers have not reached the SEC's number file: these are not the newest any more.
  if (
    numbersBehind(row) ||
    row.filings.some((f) => ANNUAL.test(f.form) && (f.period_end ?? "") > last.period_end)
  ) {
    return out;
  }
  const yearly = filingFor(row.filings, last.period_end, ANNUAL);
  const yearSource: StorySource = {
    title: yearly?.title ?? "Yearly report",
    url: yearly?.url ?? null,
    date: yearly?.accepted_at.slice(0, 10) ?? null,
  };
  const about = `Company: ${name}. Its newest business year ended in ${month(last.period_end)}. ` +
    `A year such as ${last.fiscal_year} means the business year with that name.`;
  const add = (
    topic: string,
    fact: Omit<StoryFact, "key" | "topic" | "source" | "facts"> & { facts: string[] },
  ) =>
    out.push({
      ...fact,
      topic,
      key: `${topic}:${last.period_end}`,
      facts: [about, ...fact.facts].join("\n"),
      source: yearSource,
    });
  const run = <K extends keyof HistoryYear>(...keys: K[]) => unbroken(having(all, ...keys), last.fiscal_year);

  // Of every dollar of sales, the profit.
  const kept = unbroken(having(all, "revenue", "net_income").filter((y) => y.revenue > 0), last.fiscal_year);
  if (kept.length >= 3) {
    const share = (y: Known<"revenue" | "net_income">) => Math.round(y.net_income / y.revenue * 100);
    const shown = kept.slice(-BARS);
    const [first, now] = [shown[0], shown[shown.length - 1]];
    const of = (y: Known<"revenue" | "net_income">) =>
      share(y) < 0
        ? `In ${y.fiscal_year} it lost ${-share(y)} cents for every dollar it sold.`
        : `In ${y.fiscal_year} it kept ${share(y)} cents of every dollar it sold as profit.`;
    if (money.cents && Math.abs(share(now)) <= 100 && Math.abs(share(first)) <= 100) {
      add("kept", {
        angle:
          "How much of every dollar of sales is left as profit after all costs and taxes, and how that changed.",
        facts: [
          of(first),
          of(now),
          `Sales in ${now.fiscal_year}: ${money.long(now.revenue)}. ${
            now.net_income < 0 ? "Loss" : "Profit"
          }: ${money.long(Math.abs(now.net_income))}.`,
          ...(share(now) > 0
            ? [`So on a sale of $100, about $${share(now)} is profit. The rest goes to costs and taxes.`]
            : []),
        ],
        figure: `${share(now)}¢`,
        bars: bars(shown, share, (n) => `${n}¢`),
        way: wayOf(share(now), share(first)),
      });
    }
  }

  const sales = unbroken(having(all, "revenue").filter((y) => y.revenue > 0), last.fiscal_year);
  if (sales.length >= 4) {
    const shown = sales.slice(-BARS);
    const [first, now] = [shown[0], shown[shown.length - 1]];
    const change = Math.round((now.revenue / first.revenue - 1) * 100);
    if (Math.abs(change) >= 3 && Math.abs(change) < 1000) {
      add("sales_years", {
        angle: "How its yearly sales moved over these years, in plain words.",
        facts: [
          ...shown.map((y) => `Sales in ${y.fiscal_year}: ${money.long(y.revenue)}.`),
          `From ${first.fiscal_year} to ${now.fiscal_year} sales went ${change > 0 ? "up" : "down"} ${
            Math.abs(change)
          }%.`,
        ],
        figure: money.short(now.revenue),
        bars: bars(shown, (y) => y.revenue, (n) => money.short(n)),
        way: wayOf(now.revenue, first.revenue),
      });
    }
  }
  const second = (last.revenue ?? 0) / SECONDS_A_YEAR;
  if (second >= 10) {
    const rounded = Number(second.toPrecision(2));
    add("per_second", {
      angle: "How much it sells every second of the year, day and night, to make a huge number easy to feel.",
      facts: [
        `Sales in ${last.fiscal_year}: ${money.long(last.revenue!)}.`,
        `That is about ${money.long(rounded)} every second, day and night.`,
      ],
      figure: money.short(rounded),
      bars: null,
      way: null,
    });
  }

  const worst = sales.slice(1).map((y, i) => ({ y, change: (y.revenue / sales[i].revenue - 1) * 100 }))
    .sort((a, b) => a.change - b.change)[0];
  if (sales.length >= 6 && worst) {
    const since = sales[0].fiscal_year;
    const fell = Math.round(-worst.change);
    if (fell >= 2) {
      const at = sales.indexOf(worst.y);
      const near = sales.slice(Math.max(0, at - 2), at + 3);
      add("worst_year", {
        angle: "Its worst year for sales in this time, and what the years around it looked like.",
        facts: [
          `Between ${since} and ${last.fiscal_year}, the worst year for sales was ${worst.y.fiscal_year}: sales went down ${fell}%.`,
          ...near.map((y) => `Sales in ${y.fiscal_year}: ${money.long(y.revenue)}.`),
        ],
        figure: `-${fell}%`,
        bars: bars(near, (y) => y.revenue, (n) => money.short(n)),
        way: "down",
      });
    } else if (worst.change > 0) {
      add("worst_year", {
        angle: "Its sales went up every year in this time.",
        facts: [
          `Sales went up every year from ${since} to ${last.fiscal_year}.`,
          `Sales in ${since}: ${money.long(sales[0].revenue)}. Sales in ${last.fiscal_year}: ${
            money.long(last.revenue!)
          }.`,
        ],
        figure: money.short(last.revenue!),
        bars: bars(sales, (y) => y.revenue, (n) => money.short(n)),
        way: "up",
      });
    }
  }

  const profit = run("net_income");
  if (profit.length >= 6) {
    const best = profit.reduce((a, b) => b.net_income > a.net_income ? b : a);
    if (best.net_income > 0) {
      add("best_profit", {
        angle: "In which year it made its highest profit in this time, and how the newest year compares.",
        facts: [
          `Between ${profit[0].fiscal_year} and ${last.fiscal_year}, the highest yearly profit was ${
            money.long(best.net_income)
          }, in ${best.fiscal_year}.`,
          best === profit.at(-1)
            ? "That is the newest year."
            : last.net_income! < 0
            ? `In the newest year, ${last.fiscal_year}, it lost ${money.long(-last.net_income!)}.`
            : `In the newest year, ${last.fiscal_year}, the profit was ${money.long(last.net_income!)}.`,
        ],
        figure: money.short(best.net_income),
        // Only when the year it is about is among them.
        bars: profit.slice(-BARS).includes(best)
          ? bars(profit, (y) => y.net_income, (n) => money.short(n))
          : null,
        way: null,
      });
    }
  }

  const cash = run("free_cash_flow");
  if (cash.length >= 3) {
    const shown = cash.slice(-BARS);
    const now = shown[shown.length - 1];
    add("cash_left", {
      angle: "The cash left over after running the business and paying for buildings and equipment.",
      facts: [
        ...shown.map((y) =>
          y.free_cash_flow < 0
            ? `In ${y.fiscal_year}, ${
              money.long(-y.free_cash_flow)
            } more cash went out than came in, after buildings and equipment.`
            : `In ${y.fiscal_year}, ${
              money.long(y.free_cash_flow)
            } of cash was left after running the business and paying for buildings and equipment.`
        ),
        "A company can use cash that is left to pay back debt, buy other companies or pay its owners.",
      ],
      figure: money.short(now.free_cash_flow),
      bars: bars(shown, (y) => y.free_cash_flow, (n) => money.short(n)),
      // Five years with ups and downs have no one way.
      way: null,
    });
  }

  // The cash of a bank is mostly what its customers put there.
  const sic = row.stress?.sic ?? 0;
  const isFinancial = sic >= 6000 && sic < 6800;
  if (!isFinancial && last.cash !== null && last.debt !== null && last.debt > 0 && last.cash > 0) {
    add("cash_debt", {
      angle: "What it has in cash against what it owes to lenders.",
      facts: [
        `At the end of ${last.fiscal_year} it had ${
          money.long(last.cash)
        } in cash and short-term investments.`,
        `It owed lenders ${money.long(last.debt)}.`,
        last.cash >= last.debt
          ? "It could pay back all of it at once with its cash."
          : "Its cash would not be enough to pay back all of it at once. That alone is not unusual for a company.",
      ],
      figure: money.short(last.debt),
      bars: [
        { label: "Cash", value: last.cash, text: money.short(last.cash) },
        { label: "Debt", value: last.debt, text: money.short(last.debt) },
      ],
      way: null,
    });
  }

  const shares = unbroken(having(all, "shares").filter((y) => y.shares > 0), last.fiscal_year);
  if (shares.length >= 4) {
    const shown = shares.slice(-BARS);
    const [first, now] = [shown[0], shown[shown.length - 1]];
    const change = Math.round((now.shares / first.shares - 1) * 1000) / 10;
    if (Math.abs(change) >= 5 && Math.abs(change) <= 60) {
      const count = (n: number) => `${scaled(n).amount}${scaled(n).word}`;
      add("shares", {
        angle: change < 0
          ? "There are fewer shares than before, so each remaining share stands for a bigger part of the company."
          : "There are more shares than before, so each share stands for a smaller part of the company.",
        facts: [
          `Shares in ${first.fiscal_year}: ${count(first.shares)}. Shares in ${now.fiscal_year}: ${
            count(now.shares)
          }.`,
          `That is ${Math.abs(change)}% ${change < 0 ? "fewer" : "more"}.`,
          `With ${change < 0 ? "fewer" : "more"} shares, each one stands for a ${
            change < 0 ? "bigger" : "smaller"
          } part of the company.`,
        ],
        figure: `${change < 0 ? "-" : "+"}${Math.abs(change)}%`,
        bars: bars(shown, (y) => y.shares, (n) => `${scaled(n).amount}${scaled(n).letter}`),
        way: wayOf(now.shares, first.shares),
      });
    }
  }

  const gross = unbroken(
    having(all, "gross_margin").filter((y) => y.gross_margin > 0 && y.gross_margin < 100),
    last.fiscal_year,
  );
  if (money.cents && gross.length >= 3) {
    const shown = gross.slice(-BARS);
    const [first, now] = [shown[0], shown[shown.length - 1]];
    const made = (y: Known<"gross_margin">) => Math.round(y.gross_margin);
    add("made_for", {
      angle:
        "What is left of every dollar of sales after making or buying the things it sold, before all other costs.",
      facts: [first, now].map((y) =>
        `In ${y.fiscal_year}, of every dollar of sales, ${
          made(y)
        } cents were left after making or buying what it sold. ` +
        "Other costs, such as research, shops, offices and taxes, still came off that."
      ),
      figure: `${made(now)}¢`,
      bars: bars(shown, made, (n) => `${n}¢`),
      way: wayOf(made(now), made(first)),
    });
  }

  const stress = row.stress;
  if (stress?.year_end === last.period_end && stress.profit_abroad && stress.profit_at_home) {
    const [abroad, home] = [stress.profit_abroad, stress.profit_at_home];
    if (abroad > 0 && home > 0) {
      const share = Math.round(abroad / (abroad + home) * 100);
      add("abroad", {
        angle: "How much of its profit is made outside its home country.",
        facts: [
          `In ${last.fiscal_year} it made ${money.long(abroad)} of profit abroad and ${
            money.long(home)
          } at home, both before taxes.`,
          `So ${share}% of its profit came from abroad.`,
          ...(money.cents && share >= 5 && share <= 95
            ? [`Out of every $100 of profit, about $${share} came from abroad and $${100 - share} from home.`]
            : []),
        ],
        figure: `${share}%`,
        bars: [
          { label: "Home", value: home, text: money.short(home) },
          { label: "Abroad", value: abroad, text: money.short(abroad) },
        ],
        way: null,
      });
    }
  }
  if (stress?.year_end === last.period_end && stress.equipment && last.revenue && money.cents) {
    const part = Math.round(stress.equipment / last.revenue * 100);
    if (part >= 1 && part <= 100) {
      add("equipment", {
        angle: "How much it spends on buildings and equipment, such as factories, shops or data centres.",
        facts: [
          `In ${last.fiscal_year} it spent ${money.long(stress.equipment)} on buildings and equipment.`,
          `That is ${part} cents of every dollar it sold.`,
        ],
        figure: money.short(stress.equipment),
        bars: null,
        way: null,
      });
    }
  }

  // salesOf leaves out companies that stopped giving quarters, and `growth` is null when the two are not equally long.
  const quarter = salesOf(row)?.last;
  if (
    quarter?.year_ago && quarter.growth !== null && quarter.sales > 0 && quarter.year_ago_end &&
    daysBetween(quarter.start, quarter.end) <= QUARTER_DAYS
  ) {
    const report = filingFor(row.filings, quarter.end, /^10-[KQ]$/);
    const change = Math.round((quarter.sales / quarter.year_ago - 1) * 100);
    const days = daysBetween(quarter.start, quarter.end) + 1;
    const perDay = Number((quarter.sales / days).toPrecision(2));
    out.push({
      key: `sales_quarter:${quarter.end}`,
      topic: "sales_quarter",
      angle: "Its sales in the newest three months against the same three months a year earlier.",
      facts: [
        `Company: ${name}. The newest three months it reported on ended in ${month(quarter.end)}.`,
        `Sales in those three months: ${money.long(quarter.sales)}.`,
        `Sales in the same three months a year earlier: ${money.long(quarter.year_ago)}.`,
        change === 0
          ? "That is about the same."
          : `That is ${Math.abs(change)}% ${change > 0 ? "more" : "less"}.`,
        ...(perDay >= 100_000 ? [`That is about ${money.long(perDay)} of sales every day.`] : []),
      ].join("\n"),
      figure: money.short(quarter.sales),
      bars: [
        {
          label: month(quarter.year_ago_end),
          value: quarter.year_ago,
          text: money.short(quarter.year_ago),
        },
        { label: month(quarter.end), value: quarter.sales, text: money.short(quarter.sales) },
      ],
      way: change === 0 ? null : change > 0 ? "up" : "down",
      source: {
        title: report?.title ?? "Quarterly report",
        url: report?.url ?? null,
        date: report?.accepted_at.slice(0, 10) ?? null,
      },
    });
  }

  if (bosses && bosses.bought_times + bosses.sold_times > 0) {
    const times = (n: number) => n === 0 ? "never" : n === 1 ? "once" : `${n} times`;
    const top = bosses.groups[0];
    const planned = bosses.groups.reduce((sum, g) => sum + g.planned_times, 0);
    out.push({
      key: `bosses:${top.last_on.slice(0, 7)}`,
      topic: "bosses",
      angle: "What its own bosses and board members did with their shares in the last twelve months. " +
        "People sell for many reasons, so this says nothing certain about the company.",
      facts: [
        `Company: ${name}. In the last twelve months its bosses and board members bought its shares ${
          times(bosses.bought_times)
        } ` +
        `and sold them ${times(bosses.sold_times)}.`,
        ...(planned > 0 ? [`${planned} of these trades were planned in advance.`] : []),
        "People sell shares for many reasons, for example to pay for a house or taxes.",
      ].join("\n"),
      figure: String(Math.max(bosses.bought_times, bosses.sold_times)),
      bars: null,
      way: null,
      source: {
        title: "Reports of bosses' trades (Form 4)",
        url: top.url || null,
        date: top.last_on || null,
      },
    });
  }
  return out;
}

function filingFor(filings: CompanyFiling[], end: string, form: RegExp): CompanyFiling | undefined {
  return filings.find((f) => form.test(f.form) && f.period_end === end);
}

// The newest report whose words the AI may read.
export function newestReport(filings: CompanyFiling[]): CompanyFiling | undefined {
  const report = filings.find((f) => isPeriodic(f.form));
  return report && report.form !== "40-F" && /\.html?$/i.test(report.url) &&
      !/-index\.html?$/i.test(report.url)
    ? report
    : undefined;
}

export interface Told {
  week: string;
  key: string;
}

// A fact is told again only after this long, when nothing else is left.
const AGAIN_DAYS = 26 * 7;

// A stable shuffle per company, so not every company has the same subject in one week.
function place(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function nextFact(ticker: string, facts: StoryFact[], told: Told[], week: string): StoryFact | null {
  const toldAt = new Map<string, string>();
  for (const t of told) if ((toldAt.get(t.key) ?? "") < t.week) toldAt.set(t.key, t.week);
  const left = facts.filter((f) => !toldAt.has(f.key));
  const age = (iso: string) => (Date.parse(week) - Date.parse(iso)) / DAY;
  const fresh = left.find((f) =>
    f.topic === "sales_quarter" && f.source.date && age(f.source.date) <= FRESH_DAYS
  );
  if (fresh) return fresh;
  if (left.length > 0) return left.sort((a, b) => place(ticker + a.topic) - place(ticker + b.topic))[0];
  const old = facts.filter((f) => age(toldAt.get(f.key)!) >= AGAIN_DAYS);
  return old.sort((a, b) => toldAt.get(a.key)!.localeCompare(toldAt.get(b.key)!))[0] ?? null;
}

// Deep Dive 2.0: the leading chapter of a Deep Dive on one quarter. Every comparison is with the same quarter a year
// before, because most companies earn more in some quarters than in others. The yearly chapters follow, named as years.
// A report on a year, or one made before quarters were kept, does not have this chapter. Pure TS (no Deno APIs).
import type { ReportFacts } from "./adapter.ts";
import { type Change, changesHtml } from "./chapters_a.ts";
import { columns } from "./charts.ts";
import type { QuarterFacts } from "./fact_pack.ts";
import { fmt, NOT_DISCLOSED } from "./format.ts";
import {
  type Card,
  type Chapter,
  chg,
  type Ctx,
  dateText,
  grew,
  isNum,
  listText,
  m,
  p,
  pa,
  type Para,
  pts,
  ref,
  shareText,
  splitRatioText,
  tbl,
  usd,
} from "./story.ts";
import { behind, marginEvents, profitEvents, salesEvents } from "./judge.ts";
import { CASH_FIELDS, marked } from "./number_check.ts";

type Num = number | null;

export interface QuarterView {
  now: QuarterFacts;
  /** The same quarter a year before. */
  before: QuarterFacts | null;
  /** Oldest first, `now` last. */
  all: QuarterFacts[];
}

/** The quarter this Deep Dive is about, or null: it is about a year, or its quarter has no figures of its own. */
export function quarterView(f: ReportFacts): QuarterView | null {
  const k = f.quarters.findIndex((q) => q.label === f.latestFiling?.label);
  if (k < 0) return null;
  const now = f.quarters[k];
  if (!isNum(now.revenue) && !isNum(now.net_income)) return null;
  // Also in time: a company can move its fiscal year.
  const same = (q: QuarterFacts) =>
    q.fiscal_year === now.fiscal_year - 1 && q.fiscal_quarter === now.fiscal_quarter &&
    Math.abs(days(q.period_end, now.period_end) - 365) <= 15 && isCountedLike(q, now);
  return { now, before: f.quarters.find(same) ?? null, all: f.quarters.slice(0, k + 1) };
}

const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
/** The company did not count its sales anew between the two, for example without a part it split off. */
const isCountedLike = (a: QuarterFacts, b: QuarterFacts) =>
  (a.recounted_since ?? 0) === (b.recounted_since ?? 0);

/** "Q3 fiscal 2026". */
export const quarterName = (q: QuarterFacts): string => `Q${q.fiscal_quarter} fiscal ${q.fiscal_year}`;
const tick = (q: QuarterFacts) => `Q${q.fiscal_quarter} ’${String(q.fiscal_year).slice(2)}`;

const val = (v: unknown): Num => (isNum(v) ? v : null);
const share = (part: Num, whole: Num): Num =>
  isNum(part) && isNum(whole) && whole > 0 ? (part / whole) * 100 : null;
const less = (a: Num, b: Num): Num => (isNum(a) && isNum(b) ? a - b : null);

/** What the page shows of a quarter. */
export function quarterFigures(q: QuarterFacts | null) {
  const sales = val(q?.revenue), cash = val(q?.cash);
  return {
    sales,
    profit: val(q?.net_income),
    grossMargin: share(val(q?.gross_profit), sales),
    opMargin: share(val(q?.operating_income), sales),
    fcf: val(q?.free_cash_flow),
    eps: val(q?.eps_diluted),
    cash: cash === null ? null : cash + (val(q?.short_term_investments) ?? 0),
    debt: val(q?.debt_total),
    netCash: cash === null ? null : less(cash + (val(q?.short_term_investments) ?? 0), val(q?.debt_total)),
    shares: val(q?.shares_outstanding),
  };
}

/**
 * On a page about a quarter: cash less debt at the end of it, when it points the other way than at the end of the
 * year. "More cash than it owes" next to a quarter with net debt reads as a mistake.
 */
export function netCashTurned(c: Ctx): { net: number; name: string } | null {
  const q = quarterView(c.f), year = c.d.netCash.at(-1) ?? null;
  const net = q && quarterFigures(q.now).netCash;
  if (!q || !isNum(net) || !isNum(year) || c.d.financial || (net < 0) === (year < 0)) return null;
  return { net, name: quarterName(q.now) };
}

const profitText = (v: number) => (v < 0 ? `a loss of ${m(-v)}` : m(v));
export const netText = (v: number) => `${v < 0 ? "net debt" : "net cash"} of ${m(Math.abs(v))}`;
const upDown = (v: number) => (Math.abs(v) < 0.05 ? "unchanged" : `${v > 0 ? "up" : "down"} ${pa(v)}`);
const dirOf = (v: number): Change["dir"] => (Math.abs(v) < 0.05 ? "w" : v > 0 ? "up" : "dn");
const weeks = (q: QuarterFacts) => Math.round(days(q.period_start, q.period_end) / 7);

/** The events the quarterly report names that pushed this quarter's figure the way it went from the year before. */
export function quarterBehind(c: Ctx, q: QuarterView, of: "profit" | "margin" | "sales"): string {
  // A bank has no operating margin, but a sale of shares moves its profit too (JPMorgan and Visa, 2024).
  if (!q.before || (c.d.financial && of !== "profit")) return "";
  const rows = [q.before, q.now].map((one) => ({
    fiscal_year: one.fiscal_year,
    period_end: one.period_end,
    revenue: one.revenue,
    net_income: one.net_income,
    operating_income: one.operating_income,
  }));
  const now = quarterFigures(q.now), before = quarterFigures(q.before);
  const step = of === "profit"
    ? less(now.profit, before.profit)
    : of === "sales"
    ? less(now.sales, before.sales)
    : less(now.opMargin, before.opMargin);
  const change = of === "margin" && step !== null ? (now.sales ?? 0) * step / 100 : step;
  const counted = { profit: profitEvents, margin: marginEvents, sales: salesEvents }[of](
    rows,
    c.f.quarterEvents,
  );
  const found = behind(
    of === "sales" ? counted.filter((one) => one.fiscal_year === q.now.fiscal_year) : counted,
    { now: q.now.fiscal_year, before: q.before.fiscal_year },
    change,
  );
  if (found.length === 0) return "";
  const names = listText(
    found.map((one) =>
      `${one.what} (${m(one.amount)} in ${
        quarterName(one.fiscal_year === q.now.fiscal_year ? q.now : q.before!)
      })`
    ),
  );
  return of === "sales"
    ? ` The report names a part of this change that did not come from the business as it was: ${names}.`
    : ` The report names ${
      found.length === 1 ? "a one-time amount that plays" : "one-time amounts that play"
    } a part in this: ${names}.`;
}

/** One or two sentences for the header. */
export function quarterThesis(c: Ctx, q: QuarterView): string {
  const now = quarterFigures(q.now), before = quarterFigures(q.before);
  const name = quarterName(q.now);
  const bits: string[] = [];
  const grown = chg(before.sales, now.sales);
  if (isNum(now.sales)) {
    bits.push(
      `${c.short} had sales of ${m(now.sales)} in ${name}${
        isNum(grown) ? `, ${upDown(grown)} from the same quarter a year before` : ""
      }.`,
    );
  }
  if (isNum(now.profit)) {
    bits.push(
      now.profit < 0
        ? `It lost ${m(-now.profit)}${
          isNum(before.profit) ? `, against ${profitText(before.profit)} a year before` : ""
        }.`
        : `Profit was ${m(now.profit)}${
          isNum(before.profit) ? `, against ${profitText(before.profit)} a year before` : ""
        }.`,
    );
  }
  return bits.join(" ") || `The report on ${name} gives few figures for the quarter alone.`;
}

const PROFIT_OF = { "Gross margin": "gross_profit", "Operating margin": "operating_income" } as const;

function changes(f: ReportFacts, q: QuarterView): Change[] {
  if (!q.before) return [];
  const now = quarterFigures(q.now), before = quarterFigures(q.before);
  const out: Change[] = [];
  const mark = (shown: string, ...fields: string[]) => marked(f, q.now.label, shown, ...fields);
  const money = (title: string, field: string, a: Num, b: Num) => {
    if (!isNum(a) || !isNum(b)) return;
    const percent = grew(b, a);
    out.push({
      dir: isNum(percent) ? dirOf(percent) : dirOf(a - b),
      title: isNum(percent)
        ? `${title} ${upDown(percent)} to ${mark(m(a), field)}`
        : `${title}: ${mark(profitText(a), field)}`,
      text: `It was ${profitText(b)} in ${quarterName(q.before!)}.`,
    });
  };
  const margin = (title: keyof typeof PROFIT_OF, a: Num, b: Num) => {
    const change = less(a, b);
    if (change === null) return;
    out.push({
      dir: dirOf(change),
      title: `${title} ${mark(p(a), "revenue", PROFIT_OF[title])}${
        Math.abs(change) < 0.05 ? ", unchanged" : `, ${pts(change)} ${change > 0 ? "higher" : "lower"}`
      }`,
      text: `It was ${p(b)} in ${quarterName(q.before!)}.`,
    });
  };
  money("Sales", "revenue", now.sales, before.sales);
  margin("Gross margin", now.grossMargin, before.grossMargin);
  margin("Operating margin", now.opMargin, before.opMargin);
  money("Profit", "net_income", now.profit, before.profit);
  if (isNum(now.fcf) && isNum(before.fcf)) {
    const percent = grew(before.fcf, now.fcf);
    out.push({
      dir: isNum(percent) ? dirOf(percent) : dirOf(now.fcf - before.fcf),
      title: isNum(percent)
        ? `Free cash flow ${upDown(percent)} to ${mark(m(now.fcf), "free_cash_flow")}`
        : `Free cash flow ${mark(m(now.fcf), "free_cash_flow")}`,
      text: `It was ${m(before.fcf)} in ${quarterName(q.before)}.`,
    });
  }
  return out;
}

function figuresTable(f: ReportFacts, q: QuarterView, isFinancial: boolean): string {
  const now = quarterFigures(q.now), before = quarterFigures(q.before);
  const percent = (a: Num, b: Num) => {
    const v = a !== null && a > 0 ? chg(b, a) : null;
    return isNum(v) ? fmt(v, "pct", { sign: true }) : "Does not apply";
  };
  const points = (a: Num, b: Num) => (less(a, b) === null ? NOT_DISCLOSED : fmt(less(a, b), "pp"));
  const shares = (v: Num) => (isNum(v) ? shareText(v) : NOT_DISCLOSED);
  const row = (
    name: string,
    fields: string[],
    a: Num,
    b: Num,
    show: (v: Num) => string,
    change = percent,
  ) => [
    name,
    marked(f, q.now.label, show(a), ...fields),
    q.before ? marked(f, q.before.label, show(b), ...fields) : NOT_DISCLOSED,
    isNum(a) && isNum(b) ? change(a, b) : NOT_DISCLOSED,
  ];
  return tbl(
    `${quarterName(q.now)} and the same quarter a year before`,
    ["Figure", quarterName(q.now), "A year before", "Change"],
    [
      row("Sales", ["revenue"], now.sales, before.sales, m),
      row("Gross margin", ["revenue", "gross_profit"], now.grossMargin, before.grossMargin, p, points),
      row("Operating margin", ["revenue", "operating_income"], now.opMargin, before.opMargin, p, points),
      row("Profit", ["net_income"], now.profit, before.profit, m),
      row("Profit per share", ["eps_diluted"], now.eps, before.eps, usd),
      ...(isFinancial ? [] : [
        row("Free cash flow", ["free_cash_flow"], now.fcf, before.fcf, m),
        row("Cash and short-term investments", CASH_FIELDS, now.cash, before.cash, m),
        row("Debt", ["debt_total"], now.debt, before.debt, m),
      ]),
      row("Shares", ["shares_outstanding"], now.shares, before.shares, shares),
    ],
  );
}

export function quarterChart(
  c: Ctx,
  q: QuarterView,
  id: string,
  name: string,
  pick: "sales" | "profit",
  height?: number,
): Card | null {
  const values = q.all.map((x) => isCountedLike(x, q.now) ? quarterFigures(x)[pick] : null);
  if (values.filter(isNum).length < 2) return null;
  const isWhole = q.all.every((x) => isCountedLike(x, q.now));
  // The two quarters to compare stand out; the others are there for the rhythm of the year.
  const isMain = (x: QuarterFacts) => x === q.now || x === q.before;
  const chart = columns({
    title: `${name} by quarter`,
    labels: q.all.map(tick),
    series: [
      {
        name: "This quarter and a year before",
        values: values.map((v, i) => (isMain(q.all[i]) ? v : null)),
        tone: "s1",
      },
      { name: "Other quarters", values: values.map((v, i) => (isMain(q.all[i]) ? null : v)), tone: "deemph" },
    ],
    unit: "usd",
    stacked: true,
    labelLast: true,
    height,
  });
  return {
    id,
    title: `${name} by quarter`,
    sub: `${tick(q.all[0])} to ${tick(q.now)}, in ${c.short}'s own fiscal years${
      isWhole ? "" : ". Empty: only counted the old way"
    }`,
    chart: true,
    html: chart,
    src: "10-Q and 10-K reports",
    table: tbl(
      `${name} by quarter`,
      ["Quarter", "Ended", name],
      q.all.map((x, i) => [
        quarterName(x),
        dateText(x.period_end),
        marked(c.f, x.label, m(values[i]), pick === "sales" ? "revenue" : "net_income"),
      ]).reverse(),
    ),
  };
}

export function quarter(c: Ctx, q: QuarterView): Chapter {
  const { short: S, f } = c;
  const now = quarterFigures(q.now), before = quarterFigures(q.before);
  const name = quarterName(q.now), then = q.before ? quarterName(q.before) : null;
  const grown = chg(before.sales, now.sales);
  const list = changes(f, q);

  const verdict: Para = {
    lead: isNum(grown)
      ? `${S}'s sales were ${
        Math.abs(grown) < 0.05 ? "level with" : `${pa(grown)} ${grown > 0 ? "higher" : "lower"} than`
      } a year before.`
      : isNum(now.sales)
      ? `${S} had sales of ${m(now.sales)} in ${name}.`
      : isNum(now.profit)
      ? `${S} ${now.profit < 0 ? `lost ${m(-now.profit)}` : `made a profit of ${m(now.profit)}`} in ${name}.`
      : `The reports give few figures for ${name} alone.`,
    body: `${name} ran from ${dateText(q.now.period_start)} to ${dateText(q.now.period_end)}.${
      isNum(grown)
        ? ` Sales were ${m(now.sales)}, against ${m(before.sales)}.${quarterBehind(c, q, "sales")}`
        : ""
    }${
      !isNum(now.opMargin)
        ? ""
        : now.opMargin < 0
        ? ` The business cost more to run than it sold: an operating loss of ${pa(now.opMargin)} of sales.`
        : ` Of each 100 of sales, ${fmt(now.opMargin, "plain", { digits: 1 })} was left as operating profit${
          isNum(before.opMargin) && before.opMargin >= 0
            ? `, against ${fmt(before.opMargin, "plain", { digits: 1 })}`
            : ""
        }.`
    }${quarterBehind(c, q, "margin")}`,
  };

  const compare: string[] = [
    then
      ? `Many companies sell more in some months than in others, such as shops before Christmas. So this chapter compares ${name} with ${then}, not with the quarter before it.`
      : `The reports do not give the same quarter a year before, so there is nothing to compare ${name} with.`,
  ];
  if (q.before && weeks(q.now) !== weeks(q.before)) {
    compare.push(
      `The two are not equally long: ${weeks(q.now)} weeks against ${
        weeks(q.before)
      }. That alone moves the sales.`,
    );
  }
  if (q.all.some((x) => !isCountedLike(x, q.now))) {
    compare.push(
      `${S} now counts its sales in another way than before, as companies do when a part is sold or split off. Quarters that its reports give only the old way are left out of the charts, because they cannot be set against this one.`,
    );
  }
  if (q.now.fiscal_quarter === 4) {
    compare.push("No report gives the fourth quarter by itself: it is the year minus its first nine months.");
  }
  if (f.quarterSplits.length) {
    compare.push(
      `Figures per share and share counts, also of the years, are changed to fit the ${
        listText(f.quarterSplits.map((x) => splitRatioText(x.ratio)))
      } share split since the last yearly report.`,
    );
  }

  const money: string[] = [];
  if (isNum(now.profit)) {
    money.push(
      `Profit was ${profitText(now.profit)}${
        isNum(before.profit) ? `, against ${profitText(before.profit)} a year before` : ""
      }.${quarterBehind(c, q, "profit")}`.replace("Profit was a loss of", "The quarter ended with a loss of"),
    );
  }
  if (isNum(now.eps)) {
    money.push(
      `${
        now.eps === 0 && now.profit
          ? "The company reports a profit per share, counting shares that can still be added, of"
          : "Per share that is"
      } ${usd(now.eps)}${isNum(before.eps) ? `, against ${usd(before.eps)}` : ""}.`,
    );
  }
  if (isNum(now.fcf)) {
    money.push(
      `Free cash flow, the cash left after running the business and buying equipment, was ${m(now.fcf)}${
        isNum(before.fcf) ? `, against ${m(before.fcf)}` : ""
      }.`,
    );
  }
  if (isNum(now.netCash)) {
    money.push(
      `At the end of the quarter ${S} had ${netText(now.netCash)}${
        isNum(before.netCash) ? `, against ${netText(before.netCash)} a year before` : ""
      }.`,
    );
  }

  const cards: Card[] = [{
    id: "q-changes",
    title: then && list.length ? `What changed since ${then}` : `The figures of ${name}`,
    sub: then && list.length ? `${name} against the same quarter a year before` : undefined,
    html: list.length
      ? changesHtml(list)
      : `<p class="note">There is nothing to set the quarter against. Its own figures are in the table.</p>`,
    src: `${f.latestFiling?.form ?? "Report"} filed ${dateText(q.now.filed)}`,
    table: figuresTable(f, q, c.d.financial !== null),
  }];
  const charts = [
    quarterChart(c, q, "q-sales", "Sales", "sales"),
    quarterChart(c, q, "q-profit", "Profit", "profit"),
  ]
    .filter((card) => card !== null);
  cards.push(...charts);

  return {
    id: "quarter",
    chip: "The quarter",
    src: `${f.latestFiling?.form ?? "Report"} filed ${dateText(q.now.filed)}`,
    h2: `How ${name} went`,
    verdict,
    story: [
      { lead: "Why a year before, and not the last quarter.", body: compare.join(" ") },
      {
        lead: "What was left of the sales.",
        body: `${money.join(" ") || "The reports do not give profit or cash for this quarter alone."}${
          charts.length
            ? ` The charts show the quarters in a row (${charts.map((x) => ref(x.id)).join(" and ")}).`
            : ""
        }`,
      },
    ],
    cards,
    upshot: `One quarter says little by itself. The chapters below look at full years, up to ${c.L}.`,
  };
}

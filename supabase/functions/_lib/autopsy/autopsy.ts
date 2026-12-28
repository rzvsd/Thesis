// The Investment Autopsy: what happened to a company between the day somebody bought its share and today. It puts together
// the price (price.ts), the numbers and warning signs as known then and now (snapshot.ts, signs.ts) and the news since
// (events.ts), and says in fixed sentences what they add up to. An AI may tell the same again (story.ts); no number here
// comes from it.
import type { CompanySecRow } from "../sec/store.ts";
import type { MonthPrices } from "../sec/month_prices.ts";
import type { CompanyEvent, Events } from "./events.ts";
import {
  type Bought,
  type Moved,
  type PricePath,
  pricePath,
  round,
  splitsAfter,
  whatMoved,
} from "./price.ts";
import { financialKind } from "../sec/financial.ts";
import { type Sign, signsOf } from "./signs.ts";
import type { Snapshot } from "./snapshot.ts";
import { change, type State, statesOf } from "./states.ts";
import { dayText, dollars, percent } from "./words.ts";

export interface NumberLine {
  key: string;
  label: string;
  unit: "money" | "percent" | "per_share";
  then: number | null;
  now: number | null;
  // "+12%", "-3.4 points"; empty when it cannot be worked out.
  change: string;
  good: boolean | null;
}

export interface ReportSince {
  period: string;
  filed: string;
  sales_change: number | null;
  profit_change: number | null;
}

export interface Verdict {
  kind: "business" | "tag" | "both" | "against" | "same" | "unknown";
  headline: string;
  text: string;
}

export interface Autopsy {
  verdict: Verdict;
  price: PricePath | null;
  moved: Moved | null;
  currency: string;
  // The reports the two sides rest on.
  known_then: { period: string; period_end: string; filed: string | null } | null;
  known_now: { period: string; period_end: string; filed: string | null } | null;
  numbers: NumberLine[];
  signs: Sign[];
  signs_then: { on: number; known: number };
  reports: ReportSince[];
  events: CompanyEvent[];
  // What it cannot say, one sentence each.
  limits: string[];
}

// A change smaller than this is no change.
const FLAT = 3;
const RECOUNTED = 0.02;

export function autopsyOf(
  company: string,
  row: Pick<CompanySecRow, "history" | "quarterHistory" | "filings" | "stress">,
  prices: MonthPrices | undefined,
  bought: Bought,
  snapshot: Snapshot,
  events: Events,
): Autopsy {
  const states = statesOf(row.history, row.quarterHistory);
  const then = snapshot.state ?? undefined;
  const since = states.filter((s) =>
    s.filed !== null && s.filed >= bought.bought_on && (!then || s.period_end > then.period_end)
  );
  const now = since.at(-1) ?? then;
  const splits = prices?.splits ?? [];
  const path = pricePath(prices, bought);
  const isForeign = row.filings.some((f) => /^(20-F|40-F|6-K)/.test(f.form));
  const currency = row.history?.currency ?? snapshot.currency ?? "USD";

  // The last full year of then, as it stands in the reports of today.
  const same = row.history?.years.find((y) => y.fiscal_year === snapshot.year?.fiscal_year);
  const ratio = (a: number | null | undefined, b: number | null | undefined) => a && b ? a / b : null;
  const salesRatio = ratio(same?.revenue, snapshot.year?.sales);
  const isRecounted = salesRatio !== null && Math.abs(salesRatio - 1) > RECOUNTED;
  const sharesRatio = ratio(same?.shares, snapshot.year?.shares);
  const splitRatio = then && now
    ? splitsAfter(splits, then.filed ?? then.period_end) / splitsAfter(splits, now.filed ?? now.period_end)
    : 1;
  // The reports and the price list see the same splits.
  const isSplitClear = sharesRatio === null || Math.abs(sharesRatio / splitRatio - 1) < 0.05;

  const canSplit = path && then && now && currency === "USD" && !isForeign && isSplitClear;
  const moved = canSplit ? whatMoved(path, then, now, splits, !isRecounted) : null;
  // The debt and the cash of a bank are its daily work, so they are no warning and no comparison (DECISIONS D34).
  const isOrdinary = !financialKind(row.stress?.sic);
  const says = (key: string) => isOrdinary || !["cash", "debt", "free_cash_flow"].includes(key);
  const signs = signsOf(then, since).filter((sign) => says(sign.key));
  const perShare = isSplitClear ? splitRatio : null;
  return {
    verdict: verdictOf(company, path, moved, since.length > 0),
    price: path,
    moved,
    currency,
    known_then: then ? { period: then.period, period_end: then.period_end, filed: then.filed } : null,
    known_now: now ? { period: now.period, period_end: now.period_end, filed: now.filed } : null,
    numbers: then && now && since.length > 0
      ? numbersOf(then, now, perShare).filter((line) => says(line.key))
      : [],
    signs,
    signs_then: {
      on: signs.filter((s) => s.then.on).length,
      known: signs.filter((s) => s.then.on !== null).length,
    },
    reports: since.map((s) => ({
      period: s.period,
      filed: s.filed!,
      sales_change: s.versus?.sales_change ?? null,
      profit_change: change(s.versus?.profit_before ?? null, s.versus?.profit ?? null),
    })),
    events: events.list,
    limits: limitsOf({
      company,
      path,
      then,
      since,
      moved,
      isForeign,
      isRecounted,
      isSplitClear,
      currency,
      events,
    }),
  };
}

function numbersOf(then: State, now: State, split: number | null): NumberLine[] {
  const line = (
    key: string,
    label: string,
    unit: NumberLine["unit"],
    a: number | null,
    b: number | null,
    // false: less of it is better.
    isMoreGood = true,
  ): NumberLine => {
    const by = a === null || b === null ? null : unit === "percent" ? b - a : change(a, b);
    const flat = unit === "percent" ? 0.5 : 1;
    const text = by === null
      ? ""
      : `${by >= 0 ? "+" : "-"}${
        unit === "percent"
          ? `${round(Math.abs(by), 1)} points`
          : percent(Math.abs(by), Math.abs(by) < 10 ? 1 : 0)
      }`;
    // From a loss there is no percentage, but the direction is known.
    const way = by ?? (a !== null && b !== null ? Math.sign(b - a) * 100 : null);
    return {
      key,
      label,
      unit,
      then: a,
      now: b,
      change: text,
      good: way === null || Math.abs(way) < flat ? null : way > 0 === isMoreGood,
    };
  };
  const hasMargin = then.margin !== null && now.margin !== null;
  return [
    line("sales", "Sales", "money", then.sales, now.sales),
    line("profit", "Profit", "money", then.profit, now.profit),
    split === null || then.eps === null
      ? line("eps", "Profit per share", "per_share", null, now.eps)
      : line("eps", "Profit per share", "per_share", round(then.eps / split, 2), now.eps),
    hasMargin
      ? line(
        "margin",
        "Operating margin",
        "percent",
        then.margin,
        now.margin,
      )
      : line("margin", "Profit margin", "percent", then.net_margin, now.net_margin),
    line("free_cash_flow", "Spare cash (free cash flow)", "money", then.free_cash_flow, now.free_cash_flow),
    line("debt", "Debt", "money", then.debt, now.debt, false),
  ].filter((l) => l.then !== null || l.now !== null);
}

const ofEach = (by: Moved["by"]) =>
  by === "profit" ? "$1 the company earned in a year" : "$1 of yearly sales";

function verdictOf(company: string, path: PricePath | null, m: Moved | null, hasReport: boolean): Verdict {
  if (!path) {
    return {
      kind: "unknown",
      headline: `Here is what changed at ${company}.`,
      text:
        "There is no share price for these days. Type the price you paid and the price now to see what moved it.",
    };
  }
  const t = path.change;
  if (!hasReport) {
    return {
      kind: "tag",
      headline: Math.abs(t) < FLAT ? "Little has happened so far." : "Only the price has moved so far.",
      text:
        `${company} has not published a new report since you bought. What the business earns is not known yet for this ` +
        "time, so the price shows what people expect, not what happened.",
    };
  }
  if (!m) {
    return {
      kind: "unknown",
      headline: `The share is ${t < 0 ? "down" : "up"} ${
        percent(Math.abs(t))
      }. The reports show what changed.`,
      text:
        "The price cannot be split into the business and the price tag here. The reason is at the end of this page.",
    };
  }
  const what = m.by === "profit" ? "Profit per share" : "Sales per share";
  const flat = (v: number) => Math.abs(v) < FLAT;
  const move = (v: number) =>
    flat(v) ? "stayed about the same" : `${v > 0 ? "rose" : "fell"} ${percent(Math.abs(v))}`;
  const text = `${what} ${move(m.business)}, from ${dollars(m.then)} to ${dollars(m.now)} a year. ` +
    `When you bought, people paid ${dollars(m.tag_then)} for each ${ofEach(m.by)}. Now they pay ${
      dollars(m.tag_now)
    }.`;
  const say = (kind: Verdict["kind"], headline: string): Verdict => ({ kind, headline, text });

  if (flat(t)) {
    return flat(m.business)
      ? say("same", "The price is about where you bought it.")
      : say("against", "The price is about the same. The business is not.");
  }
  const way = Math.sign(t);
  const business = Math.log(1 + m.business / 100) * way;
  const tag = Math.log(1 + m.tag / 100) * way;
  // One of the two pulled the other way.
  if (business <= 0 || flat(m.business)) {
    if (way < 0) {
      return say(
        "tag",
        flat(m.business)
          ? "The business held up. People pay less for it."
          : "The business did better. People pay less for it.",
      );
    }
    return say(
      "tag",
      flat(m.business)
        ? "The business is the same. People pay more for it."
        : "The business did worse. People pay more for it.",
    );
  }
  if (tag <= 0 || flat(m.tag)) {
    return say("business", way < 0 ? "It was the business." : "The business earned it.");
  }
  const part = business / (business + tag);
  if (part >= 0.6) {
    return say("business", way < 0 ? "It was mostly the business." : "Mostly, the business earned it.");
  }
  if (part <= 0.4) return say("tag", "It was mostly the price tag.");
  return say(
    "both",
    way < 0 ? "The business and the price tag both fell." : "The business and the price tag both rose.",
  );
}

function limitsOf(c: {
  company: string;
  path: PricePath | null;
  then: State | undefined;
  since: State[];
  moved: Moved | null;
  isForeign: boolean;
  isRecounted: boolean;
  isSplitClear: boolean;
  currency: string;
  events: Events;
}): string[] {
  const out: string[] = [];
  if (!c.then) out.push(`${c.company} had no yearly or quarterly numbers at the SEC on the day you bought.`);
  if (c.path && c.then && c.since.length > 0 && !c.moved) {
    out.push(
      c.isForeign || c.currency !== "USD"
        ? "The price is not split into the business and the price tag, because one US share of a foreign company can stand for several of its own."
        : c.isRecounted
        ? `${c.company} has counted its sales in a new way since you bought, for example without a part it sold. So then and now are not the same company.`
        : !c.isSplitClear
        ? "The number of shares does not fit between the old and the new reports, so nothing is worked out per share."
        : "The price is not split into the business and the price tag, because profit and sales per share are not known for both days.",
    );
  } else if (c.isRecounted) {
    out.push(
      `${c.company} has counted its sales in a new way since you bought. Compare then and now with care.`,
    );
  }
  // Quarters are kept for about three years, so further back only the yearly reports count.
  const quarter = c.since.find((s) => !s.period.endsWith("-FY"));
  if (quarter && c.since[0] !== quarter) {
    out.push(
      `Before the report of ${
        dayText(quarter.filed!)
      } only the yearly reports are read here. A warning sign can have come earlier than shown, or have come and gone in between.`,
    );
  }
  if (c.path?.odd) {
    out.push("The price you typed is far from the prices of those weeks. Check the price and the day.");
  }
  if (c.path?.to.by === "sec") {
    out.push(
      `The newest price here is from ${
        dayText(c.path.to.on)
      }, not from today. You can type today's price yourself.`,
    );
  }
  if (c.path) out.push("Dividends, taxes and fees are not counted.");
  if (c.events.since) out.push(`The list of company news starts on ${dayText(c.events.since)}.`);
  out.push(
    "What the managers promised, and news from papers, is not read here. A report can also leave things out.",
  );
  return out;
}

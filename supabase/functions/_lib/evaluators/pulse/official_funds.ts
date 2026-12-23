// The words about the funds in a Pulse made of real numbers (IEX's free prices, _lib/store/fund_prices.ts). A fund
// stands in for a share index, gold or oil, and is always named as the fund it is. Every sentence here names a symbol
// or IEX, so that _lib/reports/fund_rows.ts can take it out again when fund prices are switched off.
import { IEX_CREDIT } from "../../store/fund_prices.ts";
import type { Change, NewsItem } from "./official_editorial.ts";

interface Fund {
  /** "SPY, a fund of 500 large US companies, fell 1.4%" */
  is: string;
  /** "US shares fell, with SPY down 1.4%" */
  tells: string;
  /** From here a change is news, in percent. */
  news: number;
}

export const FUNDS: Record<string, Fund> = {
  SPY: { is: "a fund of 500 large US companies", tells: "US shares", news: 1 },
  QQQ: { is: "a fund of mostly large technology companies", tells: "US technology shares", news: 1.5 },
  DIA: { is: "a fund of 30 large US companies", tells: "Shares of the best-known US companies", news: 1 },
  IWM: { is: "a fund of small US companies", tells: "Shares of small US companies", news: 1.5 },
  GLD: { is: "a fund that holds gold", tells: "Gold", news: 1.5 },
  USO: { is: "a fund that follows the oil price", tells: "Oil", news: 3 },
};

/** IEX asks for its credit line and this sentence. Its terms are linked as the source of every fund. */
export const IEX_NOTE =
  `${IEX_CREDIT}. By accessing or using IEX Historical Data, you agree to the IEX Historical Data Terms of Use.`;

const fundOf = (change: Change): Fund | undefined => FUNDS[change.move.instrument_id];
const isShares = (change: Change) => change.move.family === "core_index";
const moved = (percent: number) =>
  Math.abs(percent) < 0.05
    ? "barely moved"
    : `${percent > 0 ? "rose" : "fell"} ${Math.abs(percent).toFixed(1)}%`;

export function isFundNews(change: Change): boolean {
  const fund = fundOf(change);
  return fund !== undefined && Math.abs(change.percent) >= fund.news;
}

function newsOf(changes: Change[], title: string): NewsItem[] {
  const [first, ...rest] = changes;
  const fund = first && fundOf(first);
  if (!fund) return [];
  const { move, percent } = first;
  const others = rest.map((change) =>
    `${change.move.instrument_id}, ${fundOf(change)?.is}, ${moved(change.percent)}`
  );
  return [{
    kind: "market_tape",
    title,
    headline: `${fund.tells} ${percent > 0 ? "rose" : "fell"}, with ${move.instrument_id} ${
      percent > 0 ? "up" : "down"
    } ${Math.abs(percent).toFixed(1)}%`,
    body: [
      `${move.instrument_id}, ${fund.is}, ${moved(percent)} to $${move.value?.toFixed(2)}.`,
      ...(others.length > 0 ? [`${others.join("; ")}.`] : []),
    ].join(" "),
    importance: isShares(first) ? "high" : "medium",
    ids: changes.map((change) => change.move.instrument_id),
  }];
}

/** One item for the shares, led by the widest fund that made news, and one each for gold and oil. */
export function fundNews(funds: Change[]): { shares: NewsItem[]; goods: NewsItem[] } {
  const news = funds.filter(isFundNews);
  return {
    shares: newsOf(news.filter(isShares), "US shares"),
    goods: news.filter((change) => !isShares(change))
      .flatMap((change) => newsOf([change], fundOf(change)?.tells ?? "")),
  };
}

/** What to say about the shares on a day without news. Undefined when there is no new price. */
export function fundQuiet(funds: Change[]): string | undefined {
  const shares = funds.find(isShares);
  if (!shares) return undefined;
  const { move: { instrument_id: symbol }, percent } = shares;
  return Math.abs(percent) < 0.05
    ? `${symbol} barely moved.`
    : `The step of ${symbol}, ${Math.abs(percent).toFixed(1)}% ${
      percent > 0 ? "up" : "down"
    }, is normal for one day.`;
}

/** The fund steps that are no news, for the noise. */
export function fundSmallSteps(small: Change[]): string | undefined {
  const steps = small.map(({ move, percent }) => `${move.instrument_id} (${Math.abs(percent).toFixed(1)}%)`);
  if (steps.length === 0) return undefined;
  const list = steps.length === 1 ? steps[0] : `${steps.slice(0, -1).join(", ")} and ${steps.at(-1)}`;
  return `${list} moved no more than on a normal day.`;
}

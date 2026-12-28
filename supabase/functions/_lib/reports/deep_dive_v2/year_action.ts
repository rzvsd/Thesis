// The fallback of month_action.ts: a line of one price a month over the year before the report, with the same three parts.
// A line of thirteen prices shows direction, high, low and turns, and nothing finer. A TRIAL for the owner: the Deep Dive
// does not use it yet. Pure TS (no Deno APIs).
import type { MonthAnswer } from "../../sec/price_month.ts";
import type { YearAnswer, YearRead } from "../../sec/price_year.ts";
import { n1, niceTicks, svgOpen, textW, titleTag, wide } from "./charts.ts";
import { esc } from "./format.ts";
import { monthHtml, type MonthText, readingHtml, type Seen } from "./month_action.ts";
import { dateText, usd } from "./story.ts";
import { ideasHtml } from "./year_ideas.ts";

const day = (one: { on: string }) => dateText(one.on);
const pct = (v: number) => `${Math.abs(v).toFixed(1)}%`;
const change = (from: number, to: number) => (to / from - 1) * 100;

function titleOf(y: YearRead): string {
  const now = y.prices[y.prices.length - 1];
  if (Math.abs(y.percent) < y.typical) return "After a year it is almost back where it began";
  const back = Math.abs(change(y.high.price, now.price));
  const more = y.percent > 0 && back >= 2 * y.typical ? `, but it has fallen ${pct(back)} from its high` : "";
  return `It ${y.percent > 0 ? "rose" : "fell"} ${pct(y.percent)} in a year${more}`;
}

/** The text of the year. */
export function yearText(y: YearRead): MonthText {
  const { prices, high, low, floor, ceiling, lately } = y;
  const first = prices[0], now = prices[prices.length - 1];
  const seen: Seen[] = [];
  if (high !== first) {
    seen.push({
      at: high,
      title: high === now ? "The highest price is the last one" : "The highest price",
      text: `${usd(high.price)} on ${day(high)}${
        high === now ? "." : `. Since then it has fallen ${pct(change(high.price, now.price))}.`
      }`,
    });
  }
  if (low !== first) {
    seen.push({
      at: low,
      title: low === now ? "The lowest price is the last one" : "The lowest price",
      text: `${usd(low.price)} on ${day(low)}${
        low === now ? "." : `. Since then it has risen ${pct(change(low.price, now.price))}.`
      }`,
    });
  }
  const turn = [floor, ceiling].filter((one) => one && one.on !== high.on && one.on !== low.on)
    .sort((a, b) => b!.at - a!.at)[0];
  if (turn) {
    seen.push({
      at: turn,
      title: turn.kind === "low" ? "The last time it turned up" : "The last time it turned down",
      text: `On ${day(turn)}, at ${usd(turn.price)}.`,
    });
  }
  seen.sort((a, b) => a.at!.at - b.at!.at).forEach((one, i) => one.mark = "ABCDEFG"[i]);

  const levels: MonthText["levels"] = [{ price: now.price, name: `Last price, ${day(now)}`, now: true }];
  const add = (one: { on: string; price: number } | undefined, name: string) => {
    if (one && !levels.some((x) => usd(x.price) === usd(one.price))) {
      levels.push({ price: one.price, name: `${name}, ${day(one)}` });
    }
  };
  add(high, "Highest");
  add(low, "Lowest");
  add(ceiling, "Last turn down");
  add(floor, "Last turn up");
  levels.sort((a, b) => b.price - a.price);

  const up = ceiling ?? high, down = floor ?? low;
  const next: MonthText["next"] = [
    {
      dir: "up",
      when: `A price above ${usd(up.price)}`,
      then: high === now
        ? "The rise goes on: a new high for the year."
        : up.price === high.price
        ? `It has made up the whole fall since ${day(up)}: a new high for the year.`
        : low === now
        ? `It has made up the whole fall since ${day(up)}.`
        : "It is higher than where it last turned down. The next price above is the year's high.",
    },
    {
      dir: "down",
      when: `A price below ${usd(down.price)}`,
      then: low === now
        ? "The fall goes on: a new low for the year."
        : down.price === low.price
        ? `It has lost the whole rise since ${day(down)}: a new low for the year.`
        : high === now
        ? `It has lost the whole rise since ${day(down)}.`
        : "It is lower than where it last turned up. The next price below is the year's low.",
    },
  ];
  const recent = lately
    ? Math.abs(lately.percent) < 1
      ? ` Since ${day(lately.from)} it has hardly moved.`
      : ` Since ${day(lately.from)} it has ${lately.percent > 0 ? "risen" : "fallen"} ${pct(lately.percent)}.`
    : "";
  return {
    title: titleOf(y),
    lead: `The share was at ${usd(first.price)} on ${day(first)} and at ${usd(now.price)} on ${
      day(now)
    }.${recent}`,
    seen,
    levels,
    next,
    known: `One price a month, the last we know of each${
      y.missing ? `; ${y.missing === 1 ? "one month is" : `${y.missing} months are`} missing` : ""
    }. Between two points the price may have been higher or lower.`,
  };
}

function yearChart(y: YearRead, t: MonthText, W: number, H: number): string {
  const { prices } = y, first = prices[0], now = prices[prices.length - 1];
  const all = prices.map((one) => one.price);
  const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.14 || hi * 0.01;
  const ticks = niceTicks(lo, hi, 4).filter((one) => one > lo - pad && one < hi + pad);
  const tick = (v: number) => usd(v).replace(/\.00$/, "");
  const mr = Math.ceil(Math.max(textW(usd(now.price), 11, 600), ...ticks.map((one) => textW(tick(one))))) +
    12;
  const ml = 8, mt = 14, mb = 26;
  const ph = H - mt - mb, pw = W - ml - mr;
  const yy = (v: number) => mt + ph - (v - (lo - pad)) / (hi - lo + 2 * pad) * ph;
  // By day, so that two prices close together also stand close together.
  const span = Date.parse(now.on) - Date.parse(first.on);
  const x = (one: { on: string }) => ml + 8 + (Date.parse(one.on) - Date.parse(first.on)) / span * (pw - 16);
  let s = svgOpen(W, H, `One price a month, ${day(first)} to ${day(now)}`);
  for (const one of ticks) {
    s += `<line class="grid" x1="${ml}" x2="${n1(W - mr)}" y1="${n1(yy(one))}" y2="${n1(yy(one))}"/>`;
    if (Math.abs(yy(one) - yy(now.price)) > 12) {
      s += `<text class="tx" x="${n1(W - mr + 6)}" y="${n1(yy(one) + 4)}">${esc(tick(one))}</text>`;
    }
  }
  prices.slice(1).forEach((one, i) => {
    const was = prices[i];
    s += `<line class="ln ${one.at - was.at === 1 ? "st-s4" : "pm-gap"}" x1="${n1(x(was))}" y1="${
      n1(yy(was.price))
    }" x2="${n1(x(one))}" y2="${n1(yy(one.price))}"/>`;
  });
  for (const one of prices) {
    s += `<circle class="f-s4 dot" cx="${n1(x(one))}" cy="${n1(yy(one.price))}" r="4">${
      titleTag(day(one), usd(one.price))
    }</circle>`;
  }
  for (const one of t.seen) {
    const i = prices.findIndex((c) => c.on === one.at!.on), price = one.at!.price;
    const around = [prices[i - 1], prices[i + 1]].filter(Boolean).map((c) => c.price);
    const above = around.reduce((sum, v) => sum + v, 0) / around.length <= price;
    const cx = x(one.at!), cy = Math.min(H - mb - 2, Math.max(9, yy(price) + (above ? -17 : 17)));
    s += `<g class="pm-mk"><circle cx="${n1(cx)}" cy="${n1(cy)}" r="8.5"/><text x="${n1(cx)}" y="${
      n1(cy + 3.8)
    }" text-anchor="middle">${one.mark}</text></g>`;
  }
  s += `<text class="tx-ink pm-now" x="${n1(W - mr + 6)}" y="${n1(yy(now.price) + 4)}">${
    esc(usd(now.price))
  }</text>`;
  const middle = prices[Math.floor(prices.length / 2)];
  for (const [one, anchor] of [[first, "start"], [middle, "middle"], [now, "end"]] as const) {
    s += `<text class="tx" x="${n1(x(one))}" y="${H - 7}" text-anchor="${anchor}">${day(one)}</text>`;
  }
  return s + "</svg>";
}

/** The month when its days are known, else the year, else the reason why there is neither. */
export function actionHtml(month: MonthAnswer, year: YearAnswer, session: string): string {
  if (month.ok) return monthHtml(month, session);
  if (!year.ok) {
    return `<p class="pm-lead">There is no price chart here: we know too few of this share's prices to say anything honest.</p>`;
  }
  const t = yearText(year.read);
  return readingHtml(t, wide(yearChart(year.read, t, 360, 250), yearChart(year.read, t, 800, 290))) +
    ideasHtml(year.read);
}

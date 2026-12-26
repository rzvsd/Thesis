// Deep Dive 2.0 chapter 08 with real prices: one share price a month from the SEC's own files, up to ten years
// (_lib/sec/month_prices.ts). It says what the price did, never what it will do or whether it is high. A report made
// without prices shows the "Not seen yet" version (chapters_later.ts). Pure TS (no Deno APIs).
import { type MonthPricePoint } from "./adapter.ts";
import { lines, wide } from "./charts.ts";
import { type Card, type Chapter, type Ctx, dateText, notSeen, p, ref, tbl, usd } from "./story.ts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const TIMES = [[1, "one year"], [5, "five years"], [10, "ten years"]] as const;

const whole = (v: number) => p(Math.abs(v), 0);
const change = (from: number, to: number) => (to / from - 1) * 100;
const monthText = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;

function moved(percent: number): string {
  if (Math.round(percent) === 0) return "barely moved";
  return `${percent > 0 ? "rose" : "fell"} ${whole(percent)}`;
}

function yearsBefore(points: MonthPricePoint[], years: number): MonthPricePoint | undefined {
  const on = points[points.length - 1].on;
  const month = `${Number(on.slice(0, 4)) - years}${on.slice(4, 7)}`;
  return points.find((x) => x.on.startsWith(month));
}

/** The last price of each calendar year, oldest first; the newest year holds the last price there is. */
export function yearEnds(points: MonthPricePoint[]): MonthPricePoint[] {
  const ends = new Map<string, MonthPricePoint>();
  for (const x of points) ends.set(x.on.slice(0, 4), x);
  return [...ends.values()];
}

export function sharePrice(c: Ctx, points: MonthPricePoint[]): Chapter {
  const { short: S } = c;
  const first = points[0], end = points[points.length - 1];
  const day = dateText(end.on);
  const since = TIMES.flatMap(([years, text]) => {
    const then = yearsBefore(points, years);
    return then ? [{ text, percent: change(then.price, end.price), then }] : [];
  });
  const lead = since.find((x) => x.text === "five years") ?? since[since.length - 1];
  const high = points.reduce((a, b) => (b.price > a.price ? b : a));
  const low = points.reduce((a, b) => (b.price < a.price ? b : a));
  // The deepest fall from a month's price to a later one.
  let top = first, fall = { from: first, to: first };
  for (const x of points) {
    if (x.price > top.price) top = x;
    if (x.price / top.price < fall.to.price / fall.from.price) fall = { from: top, to: x };
  }
  const fell = change(fall.from.price, fall.to.price);

  const chart = (width?: number, height?: number) =>
    lines({
      title: "Share price, one a month",
      labels: points.map((x) => monthText(x.on)),
      series: [{ name: "Share price", values: points.map((x) => x.price), tone: "s1" }],
      unit: "usd_ps",
      labelLast: true,
      width,
      height,
    });
  const ends = yearEnds(points);
  const cards: Card[] = [
    {
      id: "pa-months",
      title: lead ? `The price ${moved(lead.percent)} in ${lead.text}` : `The price up to ${day}`,
      sub: `One price a month, ${monthText(first.on)} to ${monthText(end.on)}, in dollars a share`,
      chart: true,
      span2: true,
      html: wide(chart(), chart(760, 260)),
      src: "SEC, fails-to-deliver files",
      table: tbl(
        "Share price at the end of each year",
        ["Year", "Price", "Day", "Change"],
        ends.map((x, i) => [
          x.on.slice(0, 4),
          usd(x.price),
          dateText(x.on),
          i
            ? `${change(ends[i - 1].price, x.price) < 0 ? "−" : "+"}${
              whole(change(ends[i - 1].price, x.price))
            }`
            : "First year here",
        ]).reverse(),
      ),
    },
    notSeen(
      "pa-candles",
      "The days around the report",
      "The daily prices around the filing date. Needs",
      "an end-of-day price feed.",
      3,
    ),
  ];

  return {
    id: "action",
    chip: "Share price",
    phases: [3],
    src: "SEC, one price a month",
    h2: "What the share price did",
    verdict: {
      lead: lead
        ? `${S}'s share price ${moved(lead.percent)} in ${lead.text}.`
        : `${S}'s last price here is ${usd(end.price)}.`,
      body: `It was ${usd(end.price)} on ${day}. That is the last price in the SEC's files ${
        c.f.asOf?.older ? "up to the day this Deep Dive looks at" : "when this Deep Dive was made"
      }. It may be very different by now.`,
    },
    story: [
      ...(since.length > 1
        ? [{
          lead: "The answer depends on where you start.",
          body: `Up to ${day}, the price ${
            since.map((x) => `${moved(x.percent)} over ${x.text} (from ${usd(x.then.price)})`).join(", ")
          } (${ref("pa-months")}).`,
        }]
        : []),
      {
        lead: `The highest month here was ${monthText(high.on)}, the lowest ${monthText(low.on)}.`,
        body: `The price was ${usd(high.price)} in the first and ${usd(low.price)} in the second.${
          fell <= -10
            ? ` The deepest fall between two months was ${whole(fell)}, from ${monthText(fall.from.on)} to ${
              monthText(fall.to.on)
            }.`
            : ""
        }`,
      },
      {
        lead: "How to read these prices.",
        body: `There is one price for each month, so the days in between can have been higher or lower. ${
          c.f.asOf?.older
            ? "Older prices are changed to fit the number of shares on the day this Deep Dive looks at."
            : "Older prices are changed to fit the newest number of shares after a share split."
        } Dividends are not counted. If the company gave a part of itself to its shareholders, that shows as a fall.`,
      },
    ],
    cards,
    upshot:
      "A past price says what people paid then, and nothing about what comes next. The reasons to own the company are in the other chapters.",
  };
}

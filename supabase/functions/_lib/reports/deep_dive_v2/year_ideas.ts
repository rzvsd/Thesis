// The words and the small drawings of the price action patterns in sec/price_ideas.ts. Part of the price
// action card (year_action.ts). Pure TS (no Deno APIs).
import type { Close } from "../../sec/price_month.ts";
import { type Idea, ideasOf } from "../../sec/price_ideas.ts";
import type { YearRead } from "../../sec/price_year.ts";
import { n1, svgOpen, textW, wide } from "./charts.ts";
import { esc } from "./format.ts";
import { dateText, usd, word } from "./story.ts";

export interface IdeaText {
  title: string;
  seen: string;
  above: string;
  below: string;
}

const day = (one: Close) => dateText(one.on);
const pct = (from: number, to: number) => `${Math.abs((to / from - 1) * 100).toFixed(1)}%`;

export function ideaText({ kind, up, points, above, below, done }: Idea): IdeaText {
  const p = points, at = (i: number) => `${usd(p[i].price)} on ${day(p[i])} (${i + 1})`;
  const [rise, high, over] = up ? ["rise", "high", "above"] : ["fall", "low", "below"];
  const [fall, low, under] = up ? ["fall", "low", "below"] : ["rise", "high", "above"];
  const higher = up ? "higher" : "lower", rose = up ? "rose" : "fell", fell = up ? "fell" : "rose";
  // `on`: the price goes further in the pattern's direction; `back`: it turns against it.
  const tell = (title: string, seen: string, on: string, back: string): IdeaText => ({
    title,
    seen,
    above: up ? on : back,
    below: up ? back : on,
  });
  switch (kind) {
    case "breakout":
      return tell(
        `Breakout ${over} the old ${high}`,
        `The old ${high} was ${at(0)}. The last price, ${at(1)}, is ${
          pct(p[0].price, p[1].price)
        } ${over} it.`,
        "The breakout goes on.",
        `Back ${under} the old ${high}: the breakout has failed.`,
      );
    case "failed_breakout":
      return tell(
        `Failed breakout ${over} the old ${high}`,
        `It went past ${at(0)} and reached ${
          at(1)
        }. Then it came back and is ${under} the old ${high} again (3).`,
        `Back ${over} the old ${high}: a second try.`,
        `The ${fall} after the failed breakout goes on.`,
      );
    case "double":
      return tell(
        up ? "Double top" : "Double bottom",
        `It turned twice at almost the same price: ${at(0)} and ${at(2)}. The ${low} between them was ${
          at(1)
        }. ${
          done
            ? `The price is now ${under} it, which completes the pattern.`
            : `The pattern is complete only ${under} it.`
        }`,
        done
          ? `Back ${over} the ${low} between the two: the pattern gets weaker.`
          : `${up ? "Above" : "Below"} both ${up ? "tops" : "bottoms"}: the pattern is over.`,
        done ? `The ${fall} after the two ${up ? "tops" : "bottoms"} goes on.` : "The pattern is complete.",
      );
    case "second_try":
      return tell(
        `Second try at the ${high} fell short`,
        `After a strong ${rise} to ${at(0)} it ${fell} to ${at(1)}. The second try ended at ${
          at(2)
        }. A first sign that the move may turn, not a proof.${
          done ? ` The price is already ${under} the ${low} between them.` : ""
        }`,
        "It has gone past the second try: no turn.",
        done
          ? `The turn goes on.`
          : `It is ${under} the ${low} between the two tries: the pattern is complete.`,
      );
    case "steps": {
      const ends = p.filter((_, i) => i % 2 === (p.length - 1) % 2),
        others = p.filter((one) => !ends.includes(one));
      const pair = (a: Close[]) =>
        a.map((one) => `${usd(one.price)} (${p.indexOf(one) + 1})`).join(", then ");
      const [tops, bottoms] = ends[1].price > others[1].price ? [ends, others] : [others, ends];
      return tell(
        up ? "A rise in steps" : "A fall in steps",
        `Each high is ${higher} than the one before: ${pair(tops)}. Each low too: ${
          pair(bottoms)
        }. That is what a steady ${rise} looks like.`,
        `One more ${higher} ${high}: the steps go on.`,
        `It is ${under} the last ${low}: the steps are broken.`,
      );
    }
    case "three_pushes":
      return tell(
        `Three pushes ${up ? "up" : "down"}`,
        `It made three ${higher} ${high}s: ${at(0)}, ${at(1)} and ${
          at(2)
        }. With this pattern one asks if the move is getting tired.`,
        "The third push goes on.",
        `The third push is lost: in this pattern, the sign of a turn.`,
      );
    case "zone":
      return {
        title: "A price it keeps coming back to",
        seen: `${
          word(p.length - 1).replace(/^./, (c) => c.toUpperCase())
        } earlier months ended close to the last price: ${
          p.slice(0, -1).map((one, i) => `${usd(one.price)} (${i + 1})`).join(", ").replace(
            /, ([^,]*)$/,
            " and $1",
          )
        }. Such a price can work like a magnet.`,
        above: "It leaves this area upward.",
        below: "It leaves this area downward.",
      };
    case "two_legs":
      return tell(
        `The first and the second ${rise}`,
        `The first ${rise} went from ${at(0)} to ${at(1)}. The second began at ${at(2)}. ${
          done
            ? "It is already longer than the first."
            : `The pattern compares the two: is the second as long as the first?`
        }`,
        done ? `The second ${rise} goes on.` : `The second ${rise} is then longer than the first.`,
        `It is back where the second ${rise} began: that ${rise} is over.`,
      );
    case "big_month":
      return tell(
        `One very large month`,
        `It ${rose} ${pct(p[0].price, p[1].price)} in one month, from ${at(0)} to ${
          at(1)
        }, much more than in a normal month.${done ? " It has given all of it back." : ""}`,
        done ? `It starts to win the large month back.` : `The ${up ? "jump" : "drop"} holds.`,
        done
          ? `It moves further away from the large month.`
          : `${(up ? below : above) === p[0].price ? "All of" : "Part of"} the ${
            up ? "jump" : "drop"
          } is given back.`,
      );
  }
}

function ideaChart(y: YearRead, idea: Idea, W: number, H: number): string {
  const { prices } = y, first = prices[0], now = prices[prices.length - 1];
  const all = [...prices.map((one) => one.price), idea.above, idea.below];
  const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.16 || hi * 0.01;
  const mr = Math.ceil(Math.max(textW(usd(idea.above), 11, 600), textW(usd(idea.below), 11, 600))) + 12;
  const span = Date.parse(now.on) - Date.parse(first.on);
  const yy = (v: number) => 8 + (H - 16) * (1 - (v - (lo - pad)) / (hi - lo + 2 * pad));
  const x = (one: Close) => 14 + (Date.parse(one.on) - Date.parse(first.on)) / span * (W - mr - 28);
  let s = svgOpen(W, H, `${ideaText(idea).title}, drawn on the line of the year`);
  // The two labels never lie on each other.
  const ya = yy(idea.above), yb = yy(idea.below), push = Math.max(0, 13 - (yb - ya)) / 2;
  for (const [price, at, name] of [[idea.above, ya - push, "up"], [idea.below, yb + push, "down"]] as const) {
    s += `<line class="pi-${name}" x1="8" x2="${n1(W - mr)}" y1="${n1(yy(price))}" y2="${n1(yy(price))}"/>`;
    s += `<text class="tx-ink" x="${n1(W - mr + 6)}" y="${n1(at + 4)}">${esc(usd(price))}</text>`;
  }
  const path = (list: Close[]) => list.map((one) => `${n1(x(one))},${n1(yy(one.price))}`).join(" ");
  s += `<polyline class="ln st-s4 pi-all" points="${path(prices)}"/>`;
  if (idea.kind !== "zone") {
    const from = idea.points[0].at, to = idea.points[idea.points.length - 1].at;
    s += `<polyline class="ln st-s4" points="${
      path(prices.filter((one) => one.at >= from && one.at <= to))
    }"/>`;
  }
  s += `<circle class="f-s4 dot" cx="${n1(x(now))}" cy="${n1(yy(now.price))}" r="4"/>`;
  idea.points.forEach((one, i) => {
    s += `<g class="pm-mk"><circle cx="${n1(x(one))}" cy="${n1(yy(one.price))}" r="8"/><text x="${
      n1(x(one))
    }" y="${n1(yy(one.price) + 3.8)}" text-anchor="middle">${i + 1}</text></g>`;
  });
  return s + "</svg>";
}

export const IDEAS_CSS = [
  ".pi{display:grid;gap:22px}@media print{.pi{display:block}.pi>div{break-inside:avoid;margin:0 0 18px}}.pi h5{font:600 15px/1.3 var(--f-body);margin:0 0 4px}",
  ".pi p{font-size:14px;color:var(--ink-2);margin:0 0 10px}.pi .chart{margin:0 0 6px}.pi-all{opacity:.35}",
  ".pi-up,.pi-down{stroke-width:1.3;stroke-dasharray:5 4}.pi-up{stroke:var(--s4)}.pi-down{stroke:var(--s5)}",
].join("\n");

export function ideasHtml(y: YearRead): string {
  const ideas = ideasOf(y);
  if (!ideas.length) return "";
  const rows = ideas.map((idea) => {
    const t = ideaText(idea);
    return `<div><h5>${esc(t.title)}</h5><p>${esc(t.seen)}</p><div class="chart">${
      wide(ideaChart(y, idea, 360, 130), ideaChart(y, idea, 800, 160))
    }</div><div class="pm-go"><div class="up"><i aria-hidden="true">▲</i><span><b>A price above ${
      esc(usd(idea.above))
    }</b> ${esc(t.above)}</span></div><div class="down"><i aria-hidden="true">▼</i><span><b>A price below ${
      esc(usd(idea.below))
    }</b> ${esc(t.below)}</span></div></div></div>`;
  });
  return `<h4>${
    ideas.length === 1
      ? "One price action idea"
      : `${word(ideas.length).replace(/^./, (c) => c.toUpperCase())} price action ideas`
  }</h4>
<div class="pi">${rows.join("")}</div>
<p class="pm-note">These patterns describe the past. They can point in different ways, and prices moved by chance show them too.</p>`;
}

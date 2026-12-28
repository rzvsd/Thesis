// The month before the report, in three short parts: what we see, the prices that matter, and what would need to happen
// (_lib/sec/price_month.ts reads the prices). It describes a chart and never says what to do. A TRIAL for the owner: the
// Deep Dive does not use it yet. Pure TS (no Deno APIs).
import type { Close, MonthAnswer, MonthRead } from "../../sec/price_month.ts";
import { n1, niceTicks, svgOpen, textW, titleTag, wide } from "./charts.ts";
import { esc } from "./format.ts";
import { dateText, usd, word } from "./story.ts";

export interface Seen {
  // The letter on the chart.
  mark?: string;
  at?: Close;
  title: string;
  text: string;
}

export interface MonthText {
  title: string;
  lead: string;
  seen: Seen[];
  levels: Array<{ price: number; name: string; now?: true }>;
  next: Array<{ dir: "up" | "down"; when: string; then: string }>;
  known: string;
}

const day = (one: { on: string }) => dateText(one.on).replace(/ \d{4}$/, "");
const pct = (v: number) => `${Math.abs(v).toFixed(1)}%`;
const change = (from: number, to: number) => (to / from - 1) * 100;

function wentText(m: MonthRead): string {
  const first = m.closes[0], last = m.closes[m.closes.length - 1];
  const went = m.dir === "flat" && Math.abs(m.percent) < 1
    ? "almost where it began"
    : `${pct(m.percent)} ${m.percent > 0 ? "higher" : "lower"}`;
  return `The share closed at ${usd(first.price)} on ${day(first)} and at ${usd(last.price)} on ${
    day(last)
  }, ${went}.`;
}

function boxSeen(m: MonthRead): Seen {
  const box = m.box!;
  const moved = change(m.closes[0].price, box.from.price);
  const lead = box.from.at > 2 && Math.abs(moved) >= 2 * m.typical
    ? `First it ${moved > 0 ? "rose" : "fell"} ${pct(moved)}. Then, from`
    : "From";
  return {
    at: box.from,
    title: "A sideways stretch",
    text: `${lead} ${day(box.from)} to ${day(box.to)} every close we know was between ${
      usd(box.bottom)
    } and ${usd(box.top)}. The price turned back at both ends, so these are the two prices to remember.`,
  };
}

function breakoutSeen(m: MonthRead): Seen[] {
  const b = m.breakout!, last = m.closes[m.closes.length - 1];
  const up = b.close.price > b.level;
  const out: Seen[] = [{
    at: b.close,
    title: up ? "It rose out of it" : "It fell out of it",
    text: `On ${day(b.close)} it closed at ${usd(b.close.price)}, ${up ? "above" : "below"} the ${
      up ? "top" : "bottom"
    }. Chart readers call this a breakout.${
      b.close === last ? " It is the last price we know, so nothing shows yet whether it lasts." : ""
    }`,
  }];
  if (b.back) {
    out.push({
      at: b.back,
      title: "It did not last",
      text: `On ${day(b.back)} it closed at ${usd(b.back.price)}, back ${
        up ? "below" : "above"
      } the line it had crossed. That makes it a failed breakout.`,
    });
  } else if (b.test) {
    const later = m.closes.filter((one) => one.at > b.test!.at);
    out.push({
      at: b.test,
      title: later.length ? "The line was tested and stayed" : "It is back at the line",
      text: `On ${day(b.test)} it closed at ${usd(b.test.price)}, close to the old ${
        up ? "top" : "bottom"
      } of ${usd(b.level)}, ${
        later.length
          ? `and moved away again. An old ${
            up ? "ceiling had become a floor" : "floor had become a ceiling"
          }.`
          : `but still ${up ? "above" : "below"} it. The next closes decide.`
      }`,
    });
  }
  return out;
}

// What else stands out; the largest things first, two at most.
function extras(m: MonthRead, said: Seen[]): Seen[] {
  const out: Seen[] = [];
  const free = (one: Close) => !said.some((x) => x.at?.on === one.on);
  if (m.big) {
    const { before, after, percent, times } = m.big;
    const missing = after.at - before.at - 1;
    out.push({
      at: after,
      title: `A sudden ${percent > 0 ? "rise" : "fall"} of ${pct(percent)}`,
      text: missing
        ? `Between ${day(before)} and ${day(after)} it went from ${usd(before.price)} to ${
          usd(after.price)
        }. ${
          missing === 1 ? "The day between is" : `The ${word(missing)} days between are`
        } missing, so we cannot say on which day.`
        : `On ${day(after)} it went from ${usd(before.price)} to ${usd(after.price)}, about ${
          Math.round(times)
        } times a normal day of this month.`,
    });
  }
  if (m.twice && free(m.twice[1])) {
    const [a, b] = m.twice;
    const top = a.kind === "high";
    out.push({
      at: b,
      title: `Twice turned back near ${usd(b.price)}`,
      text: `It ${top ? "rose" : "fell"} to ${usd(a.price)} on ${day(a)} and to ${usd(b.price)} on ${
        day(b)
      }, and ${top ? "came down" : "went up"} both times.`,
    });
  }
  if (m.pushes.length === 3) {
    const up = m.dir === "up";
    out.push({
      at: m.pushes[2],
      title: `Three steps ${up ? "up" : "down"}`,
      text: `${
        m.pushes.map((x) => usd(x.price)).join(", then ")
      }. After a third step the book expects a rest more often.`,
    });
  }
  if (m.oneWay && out.length < 2) {
    const { from, to, days } = m.oneWay;
    out.push({
      at: to,
      title: "One way without a rest",
      text: `Every close we know from ${day(from)} to ${day(to)} was ${
        to.price > from.price ? "higher" : "lower"
      } than the one before: ${days} trading days. The book says that such a run seldom goes on for long.`,
    });
  }
  return out.slice(0, 2);
}

function trendSeen(m: MonthRead): Seen[] {
  const up = m.dir === "up", last = m.closes[m.closes.length - 1];
  const far = up ? m.high : m.low;
  const back = change(far.price, last.price);
  const out: Seen[] = [{
    at: far,
    title: up ? "A rise" : "A fall",
    text: `It reached its ${up ? "highest" : "lowest"} close, ${usd(far.price)}, on ${day(far)}${
      Math.abs(back) >= m.typical && far !== last
        ? `, and has gone ${up ? "down" : "up"} ${pct(back)} from there.`
        : "."
    }`,
  }];
  const guard = m.guard;
  if (guard && guard.on !== (up ? m.low : m.high).on) {
    out.push({
      at: guard,
      title: up ? "The last low" : "The last high",
      text: up
        ? `On ${day(guard)} it stopped falling at ${
          usd(guard.price)
        }, higher than where the month began to rise. Rising lows are what makes a rise.`
        : `On ${day(guard)} it stopped rising at ${
          usd(guard.price)
        }, lower than before. Falling highs are what makes a fall.`,
    });
  }
  return out;
}

function nextOf(m: MonthRead): MonthText["next"] {
  const { high, low, box, breakout: b } = m;
  const now = m.closes[m.closes.length - 1].price;
  if (b && !b.back) {
    const up = b.close.price > b.level;
    const far = up ? high : low;
    const beyond = up ? "above" : "below", back = up ? "below" : "above";
    const goesOn = b.reached
      ? {
        when: `A close ${beyond} ${usd(far.price)}`,
        then: `The move goes on. It has already gone as far as the box was tall (${
          usd(b.measured)
        }), so the chart gives no next price.`,
      }
      : {
        when: `More closes ${beyond} ${usd(b.level)}`,
        then: `The breakout is alive. The next price is ${usd(b.measured)}: the height of the box, ${
          up ? "added on top" : "taken off below"
        }.`,
      };
    const fails = {
      when: `A close back ${back} ${usd(b.level)}`,
      then: `The breakout has failed. The price is in its box again, and the other end is ${
        usd(up ? box!.bottom : box!.top)
      }.`,
    };
    return up
      ? [{ dir: "up", ...goesOn }, { dir: "down", ...fails }]
      : [{ dir: "up", ...fails }, { dir: "down", ...goesOn }];
  }
  if (b?.back) {
    const up = b.close.price > b.level;
    const again = {
      when: `A close ${up ? "above" : "below"} ${usd(up ? high.price : low.price)}`,
      then: "The second try works. Markets often try the same thing twice.",
    };
    const other = {
      when: `A close ${up ? "below" : "above"} ${
        usd(up ? Math.min(box!.bottom, now) : Math.max(box!.top, now))
      }`,
      then: "It leaves the box at the other end, and the first try was a false start.",
    };
    return up
      ? [{ dir: "up", ...again }, { dir: "down", ...other }]
      : [{ dir: "up", ...other }, { dir: "down", ...again }];
  }
  if (m.shape === "range" && box) {
    const tall = box.top - box.bottom;
    return [
      {
        dir: "up",
        when: `A close clearly above ${usd(box.top)}`,
        then: `It leaves the box upwards. The next price would be ${
          usd(box.top + tall)
        }: the height of the box, added on top.`,
      },
      {
        dir: "down",
        when: `A close clearly below ${usd(box.bottom)}`,
        then: `It leaves the box downwards. The next price would be ${
          usd(box.bottom - tall)
        }: the height of the box, taken off below.`,
      },
    ];
  }
  if (m.shape === "trend" && m.guard) {
    const up = m.dir === "up";
    const guard = usd(m.guard.price);
    const on = {
      when: `A close ${up ? "above" : "below"} ${usd(up ? high.price : low.price)}`,
      then: `The ${up ? "rise" : "fall"} goes on.`,
    };
    const start = m.guard.on === (up ? low : high).on;
    const off = {
      when: `A close ${up ? "below" : "above"} ${guard}`,
      then: start
        ? `The whole ${up ? "rise" : "fall"} of this month is undone.`
        : up
        ? "The rise is broken. One such day is not yet a fall: the book waits for a second, lower high."
        : "The fall is broken. One such day is not yet a rise: the book waits for a second, higher low.",
    };
    return up
      ? [{ dir: "up", ...on }, { dir: "down", ...off }]
      : [{ dir: "up", ...off }, { dir: "down", ...on }];
  }
  return [
    {
      dir: "up",
      when: `A close above ${usd(high.price)}`,
      then: "The first new high after a month without a clear direction.",
    },
    {
      dir: "down",
      when: `A close below ${usd(low.price)}`,
      then: "The first new low after a month without a clear direction.",
    },
  ];
}

function levelsOf(m: MonthRead): MonthText["levels"] {
  const { box, breakout: b } = m, last = m.closes[m.closes.length - 1];
  const all: MonthText["levels"] = [{
    price: last.price,
    name: `Last price we know, ${day(last)}`,
    now: true,
  }];
  const add = (price: number, name: string) => {
    if (!all.some((one) => usd(one.price) === usd(price))) all.push({ price, name });
  };
  if (b && !b.back) {
    const side = b.close.price > b.level ? "above" : "below";
    add(b.measured, `One box height ${side} the box${b.reached ? ", reached" : ""}`);
  }
  if (box && (b || m.shape === "range")) {
    add(box.top, "Top of the box");
    add(box.bottom, "Bottom of the box");
  }
  if (m.guard && m.shape === "trend") {
    const start = m.guard.on === m.low.on || m.guard.on === m.high.on;
    const name = start
      ? (m.dir === "up" ? "Lowest close" : "Highest close")
      : m.dir === "up"
      ? "Last low"
      : "Last high";
    add(m.guard.price, `${name}, ${day(m.guard)}`);
  }
  add(m.high.price, `Highest close, ${day(m.high)}`);
  add(m.low.price, `Lowest close, ${day(m.low)}`);
  return all.sort((x, y) => y.price - x.price);
}

function titleOf(m: MonthRead): string {
  const b = m.breakout;
  if (b) {
    const up = b.close.price > b.level;
    return b.back
      ? `It ${up ? "rose above" : "fell below"} ${usd(b.level)}, but did not stay there`
      : `It ${up ? "rose above" : "fell below"} ${usd(b.level)}, the ${up ? "top" : "bottom"} of its box`;
  }
  if (m.shape === "range") return `It moved sideways between ${usd(m.box!.bottom)} and ${usd(m.box!.top)}`;
  if (m.shape === "trend") return `It ${m.dir === "up" ? "rose" : "fell"} ${pct(m.percent)} in the month`;
  return "No clear direction this month";
}

/** The text of the month. `filed`: the last trading day before the report. */
export function monthText(m: MonthRead, session: string): MonthText {
  const seen: Seen[] = m.shape === "trend" ? trendSeen(m) : m.shape === "mixed" ? [] : [boxSeen(m)];
  if (m.breakout) seen.push(...breakoutSeen(m));
  seen.push(...extras(m, seen));
  seen.sort((a, b) => a.at!.at - b.at!.at);
  seen.forEach((one, i) => one.mark = "ABCDEFG"[i]);
  const last = m.closes[m.closes.length - 1];
  const known = m.missing
    ? `We know ${m.closes.length} of the ${m.days.length} closing prices of this month. The others are missing, not guessed.`
    : "We know every closing price of this month.";
  return {
    title: titleOf(m),
    lead: wentText(m),
    seen,
    levels: levelsOf(m),
    next: nextOf(m),
    known: known +
      (last.on === session
        ? ""
        : ` The last one is of ${day(last)}; the month ends on ${day({ on: session })}.`),
  };
}

// ---------------------------------------------------------------- chart

function monthChart(m: MonthRead, t: MonthText, W: number, H: number): string {
  const { closes, box, breakout: b } = m;
  const last = closes[closes.length - 1];
  const lines: Array<{ price: number; cls: string }> = [];
  if (box && (b || m.shape === "range")) {
    lines.push({ price: box.top, cls: "pm-edge" }, { price: box.bottom, cls: "pm-edge" });
  }
  if (b && !b.back) lines.push({ price: b.measured, cls: "pm-far" });
  if (m.guard && m.shape === "trend") lines.push({ price: m.guard.price, cls: "pm-edge" });
  const all = [...closes.map((one) => one.price), ...lines.map((one) => one.price)];
  const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.12 || hi * 0.01;
  const labels = [...lines.map((one) => ({ ...one, text: usd(one.price), now: false })), {
    price: last.price,
    cls: "",
    text: usd(last.price),
    now: true,
  }];
  const mr = Math.ceil(Math.max(...labels.map((one) => textW(one.text, 11, 600)))) + 12;
  const ml = 8, mt = 14, mb = 26;
  const ph = H - mt - mb, pw = W - ml - mr;
  const y = (v: number) => mt + ph - (v - (lo - pad)) / (hi - lo + 2 * pad) * ph;
  const x = (at: number) => ml + 8 + at * (pw - 16) / (m.days.length - 1);
  let s = svgOpen(W, H, `Closing prices, ${dateText(m.days[0])} to ${dateText(m.days[m.days.length - 1])}`);
  for (const tick of niceTicks(lo, hi, 4)) {
    if (tick > lo - pad && tick < hi + pad) {
      s += `<line class="grid" x1="${ml}" x2="${n1(W - mr)}" y1="${n1(y(tick))}" y2="${n1(y(tick))}"/>`;
    }
  }
  if (box && (b || m.shape === "range")) {
    s += `<rect class="pm-box" x="${n1(x(box.from.at) - 6)}" width="${
      n1(x(box.to.at) - x(box.from.at) + 12)
    }" y="${n1(y(box.top))}" height="${n1(y(box.bottom) - y(box.top))}" rx="3"/>`;
  }
  for (const one of lines) {
    const from = one.cls === "pm-far" ? x(b!.close.at) : box && m.shape !== "trend" ? x(box.from.at) - 6 : ml;
    s += `<line class="${one.cls}" x1="${n1(from)}" x2="${n1(W - mr)}" y1="${n1(y(one.price))}" y2="${
      n1(y(one.price))
    }"/>`;
  }
  // A solid line joins two days in a row, a dotted one goes over missing days.
  closes.slice(1).forEach((one, i) => {
    const was = closes[i];
    s += `<line class="ln ${one.at - was.at === 1 ? "st-s4" : "pm-gap"}" x1="${n1(x(was.at))}" y1="${
      n1(y(was.price))
    }" x2="${n1(x(one.at))}" y2="${n1(y(one.price))}"/>`;
  });
  for (const one of closes) {
    s += `<circle class="f-s4 dot" cx="${n1(x(one.at))}" cy="${n1(y(one.price))}" r="4">${
      titleTag(dateText(one.on), usd(one.price))
    }</circle>`;
  }
  // Letters stand above a high and below a low, away from the line.
  for (const one of t.seen) {
    const i = closes.findIndex((c) => c.on === one.at!.on), price = one.at!.price;
    const around = [closes[i - 1], closes[i + 1]].filter(Boolean).map((c) => c.price);
    const above = around.reduce((sum, v) => sum + v, 0) / around.length <= price;
    const cy = Math.min(H - mb - 2, Math.max(9, y(price) + (above ? -17 : 17)));
    s += `<g class="pm-mk"><circle cx="${n1(x(one.at!.at))}" cy="${n1(cy)}" r="8.5"/><text x="${
      n1(x(one.at!.at))
    }" y="${n1(cy + 3.8)}" text-anchor="middle">${one.mark}</text></g>`;
  }
  const placed = labels.map((one) => ({ ...one, y: y(one.price) + 4 })).sort((p, q) => p.y - q.y);
  for (let i = 1; i < placed.length; i++) placed[i].y = Math.max(placed[i].y, placed[i - 1].y + 13);
  const over = placed[placed.length - 1].y - (H - mb + 6);
  if (over > 0) placed.forEach((one) => one.y -= over);
  for (const one of placed) {
    s += `<text class="${one.now ? "tx-ink pm-now" : "tx"}" x="${n1(W - mr + 6)}" y="${n1(one.y)}">${
      esc(one.text)
    }</text>`;
  }
  for (const at of [0, 5, 10, 15, 20]) {
    s += `<text class="tx" x="${n1(x(at))}" y="${H - 7}" text-anchor="${
      at === 0 ? "start" : at === 20 ? "end" : "middle"
    }">${day({ on: m.days[at] })}</text>`;
  }
  return s + "</svg>";
}

export const MONTH_CSS = [
  ".pm-box{fill:var(--s1);opacity:.13}.pm-edge{stroke:var(--s1);stroke-width:1.4}",
  ".pm-far{stroke:var(--s2);stroke-width:1.4;stroke-dasharray:5 4}",
  ".pm-gap{stroke:var(--s4);opacity:.55;stroke-dasharray:1.5 5}",
  ".pm-mk circle{fill:var(--surface);stroke:var(--ink);stroke-width:1.4}",
  ".pm-mk text{fill:var(--ink);font-size:10.5px;font-weight:700}.pm-now{fill:var(--s4)}",
  ".pm h4{font:600 12.5px/1.3 var(--f-body);color:var(--accent);margin:6px 0 0}",
  ".pm-go{display:grid;gap:8px}.pm-go div{display:grid;grid-template-columns:22px minmax(0,1fr);gap:10px;font-size:14px}",
  ".pm-go i{font-style:normal;font-weight:700;text-align:center}.pm-go .up i{color:var(--s4)}.pm-go .down i{color:var(--s5)}",
  ".pm-go b{display:block;font-weight:600}.pm-go span{color:var(--ink-2)}",
  ".pm-lv{display:grid;font-size:13.5px}.pm-lv div{display:flex;justify-content:space-between;gap:12px;padding:6px 0;" +
  "border-bottom:1px solid var(--line)}.pm-lv div:last-child{border:0}.pm-lv b{font-variant-numeric:tabular-nums}",
  ".pm-lv .now{color:var(--s4);font-weight:600}.pm .marks div,.pm .pm-lead{font-size:14px}.pm .pm-lead{margin:0}",
  ".pm-note{font-size:12.5px;color:var(--muted);margin:0}",
].join("\n");

/** The card of the month, or the reason why there is none. */
export function monthHtml(answer: MonthAnswer, session: string): string {
  if (!answer.ok) {
    return `<p class="pm-lead">There is no reading of this month. We know only ${answer.known} of its ${answer.days.length} closing prices${
      answer.hole > 4 ? `, with ${answer.hole} days missing in a row` : ""
    }. That is too few to say anything honest about it.</p>`;
  }
  const m = answer.read, t = monthText(m, session);
  return readingHtml(t, wide(monthChart(m, t, 360, 250), monthChart(m, t, 800, 290)));
}

/** A chart and its three parts, also for the year (year_action.ts). */
export function readingHtml(t: MonthText, chart: string): string {
  return `<div class="chart">${chart}</div>
<h4>What we see</h4>
<p class="pm-lead">${esc(t.lead)}</p>
<div class="marks">${
    t.seen.map((one) =>
      `<div><i>${one.mark}</i><span><b>${esc(one.title)}.</b> ${esc(one.text)}</span></div>`
    ).join("")
  }</div>
<h4>The prices that matter</h4>
<div class="pm-lv">${
    t.levels.map((one) =>
      `<div${one.now ? ' class="now"' : ""}><span>${esc(one.name)}</span><b>${esc(usd(one.price))}</b></div>`
    )
      .join("")
  }</div>
<h4>What would need to happen</h4>
<div class="pm-go">${
    t.next.map((one) =>
      `<div class="${one.dir}"><i aria-hidden="true">${one.dir === "up" ? "▲" : "▼"}</i><span><b>${
        esc(one.when)
      }</b> ${esc(one.then)}</span></div>`
    ).join("")
  }</div>
<p class="pm-note">${esc(t.known)}</p>`;
}

// Deep Dive 2.0 chart kit, part 2: donut, waterfall (bridge) and meter.
// Same conventions as charts.ts: pure functions, static SVG, colours only via CHART_CSS classes, escaped text.

import { esc, fmt, NOT_DISCLOSED, type Unit } from "./format.ts";
import {
  bgCls,
  ellipsize,
  fillCls,
  FONT_LABEL,
  FONT_TICK,
  isNum,
  n1,
  niceTicks,
  NODATA,
  rectPath,
  svgOpen,
  textW,
  titleTag,
  type Tone,
  vBar,
  yAxisWidth,
  yGrid,
} from "./charts.ts";

// ---------------------------------------------------------------- donut

function shareText(part: number, total: number): string {
  const p = (part / total) * 100;
  return fmt(p, "pct", { digits: p < 1 ? 1 : 0 });
}

/** Donut (six parts or fewer) plus an HTML legend list with each part's share. */
export function donut(o: {
  title: string;
  parts: Array<{ label: string; value: number; tone: Tone }>;
  center?: { value: string; label: string };
  size?: number;
}): string {
  const size = Math.max(96, o.size ?? 176);
  const parts = o.parts.filter((p) => isNum(p.value) && p.value > 0);
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!parts.length || !(total > 0)) return NODATA;
  const c = size / 2;
  const ro = c - 8;
  const ri = ro - Math.max(14, ro * 0.3);
  const gap = parts.length > 1 ? 0.022 : 0;
  const P = (rad: number, a: number) => `${n1(c + rad * Math.cos(a))},${n1(c + rad * Math.sin(a))}`;
  let s =
    `<svg class="ch dn-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" ` +
    `height="${size}" role="img" aria-label="${esc(o.title)}">`;
  let a0 = -Math.PI / 2;
  for (const p of parts) {
    const ang = (p.value / total) * Math.PI * 2;
    const t = titleTag(p.label, shareText(p.value, total));
    if (parts.length === 1) {
      // a full ring: two half arcs outside, two inside, even-odd fill
      const d = `M${P(ro, 0)}A${ro},${ro} 0 1 1 ${P(ro, Math.PI)}A${ro},${ro} 0 1 1 ${P(ro, 0)}Z` +
        `M${P(ri, 0)}A${ri},${ri} 0 1 0 ${P(ri, Math.PI)}A${ri},${ri} 0 1 0 ${P(ri, 0)}Z`;
      s += `<path class="${fillCls(p.tone)}" fill-rule="evenodd" d="${d}">${t}</path>`;
      break;
    }
    const s0 = a0 + gap / 2;
    const s1 = a0 + ang - gap / 2;
    a0 += ang;
    if (s1 <= s0) continue;
    const large = s1 - s0 > Math.PI ? 1 : 0;
    const d = `M${P(ro, s0)}A${n1(ro)},${n1(ro)} 0 ${large} 1 ${P(ro, s1)}L${P(ri, s1)}A${n1(ri)},${
      n1(ri)
    } 0 ${large} 0 ${P(ri, s0)}Z`;
    s += `<path class="${fillCls(p.tone)}" d="${d}">${t}</path>`;
  }
  if (o.center) {
    const room = ri * 2 - 12;
    const need = textW(o.center.value, 20, 600);
    const fs = need > room ? Math.max(11, Math.floor((20 * room) / need)) : 20;
    s += `<text class="dn-c" x="${n1(c)}" y="${n1(c + 2)}" text-anchor="middle"${
      fs !== 20 ? ` style="font-size:${fs}px"` : ""
    }>${esc(o.center.value)}</text>`;
    const sub = ellipsize(o.center.label, room, FONT_TICK);
    if (sub) s += `<text class="tx" x="${n1(c)}" y="${n1(c + 18)}" text-anchor="middle">${esc(sub)}</text>`;
  }
  s += "</svg>";
  const rows = parts.map((p) =>
    `<div><i class="sw ${bgCls(p.tone)}"></i><span>${esc(p.label)}</span><b>${
      esc(shareText(p.value, total))
    }</b></div>`
  ).join("");
  return `<div class="dn">${s}<div class="dn-lg">${rows}</div></div>`;
}

// ---------------------------------------------------------------- waterfall

/** Splits a label into two balanced lines when both fit `maxW`; null when they do not. */
function twoLines(label: string, maxW: number): [string, string] | null {
  const words = label.split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  let best: [string, string] | null = null;
  let bestW = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const w = Math.max(textW(a, FONT_TICK), textW(b, FONT_TICK));
    if (w <= maxW && w < bestW) {
      best = [a, b];
      bestW = w;
    }
  }
  return best;
}

/** Bridge from a start total through signed steps to an end total, every step labelled (like the EPS bridge). */
export function waterfall(o: {
  title: string;
  start: { label: string; value: number };
  steps: Array<{ label: string; value: number }>;
  end: { label: string; value: number };
  unit: Unit;
  width?: number;
}): string {
  const W = o.width ?? 360;
  if (!isNum(o.start?.value) || !isNum(o.end?.value)) return NODATA;
  const items = [
    { label: o.start.label, value: o.start.value, tot: true },
    ...o.steps.filter((st) => isNum(st.value)).map((st) => ({
      label: st.label,
      value: st.value,
      tot: false,
    })),
    { label: o.end.label, value: o.end.value, tot: true },
  ];
  const n = items.length;
  const levels: Array<{ from: number; to: number }> = [];
  let acc = 0;
  for (const it of items) {
    if (it.tot) {
      levels.push({ from: 0, to: it.value });
      acc = it.value;
    } else {
      levels.push({ from: acc, to: acc + it.value });
      acc += it.value;
    }
  }
  const all = levels.flatMap((l) => [l.from, l.to]);
  const lo = Math.min(0, ...all);
  const hi = Math.max(0, ...all);
  const span = hi - lo || 1;
  const ticks = niceTicks(lo < 0 ? lo - span * 0.06 : lo, hi > 0 ? hi + span * 0.06 : hi, 4);
  const t0 = ticks[0];
  const t1 = ticks[ticks.length - 1];
  const ml = yAxisWidth(ticks, o.unit);
  const mr = 8;
  const pw = W - ml - mr;
  const band = pw / n;
  const bw = Math.min(56, band * 0.62);
  const texts = items.map((it) => (it.tot ? fmt(it.value, o.unit) : fmt(it.value, o.unit, { sign: true })));
  const stagger = Math.max(...texts.map((t) => textW(t, FONT_LABEL, 600))) > band - 4;
  const cats = items.map((it) => {
    const room = band - 4;
    if (textW(it.label, FONT_TICK) <= room) return [it.label];
    return twoLines(it.label, room) ?? [ellipsize(it.label, room, FONT_TICK)];
  });
  const twoRow = cats.some((c) => c.length > 1);
  const mt = stagger ? 34 : 22;
  const negLabel = levels.some((l, i) => items[i].tot && l.to < 0);
  const mb = (twoRow ? 36 : 24) + (negLabel ? 14 : 0);
  const H = 240 + (twoRow ? 12 : 0);
  const ph = H - mt - mb;
  const y = (v: number) => mt + ph - ((v - t0) / (t1 - t0)) * ph;
  let s = svgOpen(W, H, o.title);
  s += yGrid(ticks, o.unit, y, ml, W - mr);
  items.forEach((it, i) => {
    const cx = ml + band * i + band / 2;
    const x = cx - bw / 2;
    const l = levels[i];
    let d: string;
    let cls: string;
    if (it.tot) {
      d = vBar(x, bw, y(0), y(l.to));
      cls = "f-s1";
    } else {
      const top = y(Math.max(l.from, l.to));
      const h = Math.max(2, Math.abs(y(l.from) - y(l.to)));
      d = rectPath(x, top, bw, h);
      cls = it.value >= 0 ? "f-s4" : "f-s5";
    }
    s += `<path class="${cls}" d="${d}">${titleTag(it.label, texts[i])}</path>`;
    if (i < n - 1) {
      const lv = y(l.to);
      s += `<line class="conn" x1="${n1(x + bw)}" x2="${n1(x + band)}" y1="${n1(lv)}" y2="${n1(lv)}"/>`;
    }
    const below = it.tot && l.to < 0;
    const ly = below ? y(l.to) + 12 : y(Math.max(l.from, l.to)) - 5 - (stagger && i % 2 === 1 ? 12 : 0);
    s += `<text class="tx-ink halo" x="${n1(cx)}" y="${n1(ly)}" text-anchor="middle">${esc(texts[i])}</text>`;
    const c = cats[i];
    const yb = H - 7;
    if (c.length > 1) {
      s += `<text class="tx" x="${n1(cx)}" y="${n1(yb - 12)}" text-anchor="middle">${esc(c[0])}</text>`;
      s += `<text class="tx" x="${n1(cx)}" y="${n1(yb)}" text-anchor="middle">${esc(c[1])}</text>`;
    } else {
      s += `<text class="tx" x="${n1(cx)}" y="${n1(yb)}" text-anchor="middle">${esc(c[0])}</text>`;
    }
  });
  s += `<line class="axis" x1="${n1(ml)}" x2="${n1(W - mr)}" y1="${n1(y(0))}" y2="${n1(y(0))}"/>`;
  return s + "</svg>";
}

// ---------------------------------------------------------------- range (football field)

// ---------------------------------------------------------------- meter

/** Scorecard row: name, a thin track filled to value/max, the value, and a note line. */
export function meter(
  o: { label: string; value: number | null; max: number; tone?: Tone; note?: string },
): string {
  const max = isNum(o.max) && o.max > 0 ? o.max : 10;
  const has = isNum(o.value);
  const v = has ? Math.max(0, Math.min(max, o.value as number)) : 0;
  const vt = has ? fmt(o.value, "plain", { digits: 1 }) : "n/a";
  const aria = has ? `${o.label}: ${vt} of ${fmt(max, "plain")}` : `${o.label}: ${NOT_DISCLOSED}`;
  const fill = has && v > 0
    ? `<rect class="${fillCls(o.tone)}" width="${((v / max) * 100).toFixed(1)}%" height="8" rx="4"/>`
    : "";
  const note = o.note ?? (has ? "" : NOT_DISCLOSED);
  return `<div class="mtr"><span class="mtr-n">${esc(o.label)}</span>` +
    `<svg class="mtr-t" xmlns="http://www.w3.org/2000/svg" width="100%" height="8" role="img" aria-label="${
      esc(aria)
    }"><title>${esc(aria)}</title><rect class="trk" width="100%" height="8" rx="4"/>${fill}</svg>` +
    `<span class="mtr-v${has ? "" : " na"}">${esc(vt)}</span>` +
    (note ? `<span class="mtr-r">${esc(note)}</span>` : "") + `</div>`;
}

// ---------------------------------------------------------------- heat grid

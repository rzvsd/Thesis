// Deep Dive 2.0: page assembly. buildDeepDiveV2Html(report) returns the whole share page: head with the embedded
// fonts and page CSS, app bar, dark header with the price box, chip nav, the 13 chapters in SPEC order, footer,
// the JSON data block and the one constant client script (its hash is in the share page CSP). The same page is
// shown in the app (GET /v1/reports/:id/page): RenderOptions.theme and .embed change only the html tag, the app
// bar, the app link and the chip nav offset.
// Pure TS (no Deno APIs). Every string from the report is escaped; charts are static SVG.

import type { AnalysisReport } from "../types.ts";
import { asOfDate, madeOn, priceAtReport, readReportFacts, type ReportFacts } from "./adapter.ts";
import { derive } from "./derive.ts";
import { CLIENT_JS, type ClientData, priceTexts } from "./client.ts";
import { PAGE_CSS } from "./css.ts";
import { FONT_CSS } from "./fonts.ts";
import { currencyCode, esc, fmt, withCurrency } from "./format.ts";
import { modelRange } from "./chapters_b.ts";
import { business, netCashSentence, owners, summary } from "./chapters_a.ts";
import { links } from "./chapter_links.ts";
import { disagree } from "./chapter_disagree.ts";
import { financialKind, withoutDebtAndCash } from "../../sec/financial.ts";
import { priceActionOnly, sharePrice } from "./chapters_price.ts";
import { MONTH_CSS } from "./month_action.ts";
import { IDEAS_CSS } from "./year_ideas.ts";
import {
  quarter,
  quarterFigures,
  quarterName,
  quarterThesis,
  type QuarterView,
  quarterView,
} from "./chapters_quarter.ts";
import { financials } from "./chapters_fin.ts";
import { forecasts, risks, value } from "./chapters_b.ts";
import { bottom, events, sources } from "./chapters_c.ts";
import { SHORT_ID, shortHtml } from "./short.ts";
import {
  CASH_FIELDS,
  drawMarks,
  hasMarks,
  marked,
  markedCheck,
  markedYear,
  numberCheckLegend,
  shareField,
} from "./number_check.ts";
import {
  canCompare,
  type Card,
  type Chapter,
  checkLimit,
  type Ctx,
  dateText,
  fyT,
  grew,
  isNum,
  last,
  longDateText,
  lower,
  m,
  monthOf,
  noModel,
  p,
  pa,
  pair,
  prev,
  priceOffNote,
  runway,
  salesSince,
  shareText,
  shortName,
  tightest,
  upper,
  usd,
  wholeAmounts,
} from "./story.ts";

export interface RenderOptions {
  downloadUrl: string;
  /** Sets html[data-theme] on the server, so the page opens in the app's theme with no flash. */
  theme?: "light" | "dark";
  /** Blue and clay instead of green and red, for readers who chose the colour-blind colours in the app. */
  colourBlind?: boolean;
  /**
   * The in-app page (GET /v1/reports/:id/page?embed=1): no app bar (so no theme switch), no "Get the Thesis app"
   * link. The app draws its own top bar, so the chip nav sticks to the top. A sample report keeps its sample label,
   * in a plain row above the header.
   */
  embed?: boolean;
  /** What is known, when the page is served, of a yearly or quarterly report after the one it rests on: the day it came
   *  out, or "probably" when Thesis does not know and enough time has passed. */
  newer?: string | "probably";
}

/** Extra CSS for the in-app page: there is no app bar above the chip nav. */
// The chip nav in the app's WebView is opaque and on its own layer, with no backdrop blur: the blur over a sticky,
// see-through bar left old chip text painted under the new one while scrolling (phone test D-07).
export const EMBED_CSS = "\n.chipnav{top:env(safe-area-inset-top,0px);background:var(--bg);" +
  "-webkit-backdrop-filter:none;backdrop-filter:none;transform:translateZ(0);will-change:transform;contain:paint}" +
  "\nsection{scroll-margin-top:calc(env(safe-area-inset-top,0px) + 60px)}" +
  // Room under the last card for the app's floating dock (Notes, Compare, Stress, Conviction), which sat over it.
  "\nfooter{padding-bottom:96px}" +
  "\n.embed-sample{padding-block:10px;background:var(--surface);border-bottom:1px solid var(--line)}";

/** Without scripts the switch does nothing, so both versions show. */
const NO_SCRIPT_CSS = `body.short-view main section:not(#${SHORT_ID}){display:grid!important}`;

const SAMPLE_PILL =
  `<span class="sample-pill"><span class="l">Sample report · approximate figures</span><span class="s">Sample data</span></span>`;

export const NOT_ADVICE_TEXT =
  "Thesis is research, not financial advice. This report describes a company from its " +
  "public filings. It is general information, not a personal opinion on any security. Do your own research before " +
  "you invest.";

/**
 * Builds the render context: facts, derived values, the stored price and the client data. A report whose figures
 * are not in dollars gets no price at all (priceOff): its EPS and model values are in the reporting currency per
 * reported share, and comparing them with a price needs the exchange rate and the ADR ratio (SPEC section 3).
 */
export function buildContext(report: unknown): Ctx {
  const read = readReportFacts(report);
  const kind = financialKind(read.sic);
  const f = kind
    ? { ...read, annual: withoutDebtAndCash(read.annual), quarters: withoutDebtAndCash(read.quarters) }
    : read;
  const d = derive(f.annual, f.splits, kind);
  const currency = currencyCode(f.currency);
  const priceOff = currency !== "USD";
  const price = f.price && !priceOff ? f.price.value : null;
  const sc = (k: "bear" | "base" | "bull") => d.dcf?.scenarios.find((s) => s.key === k)?.value ?? null;
  const data: ClientData = priceOff ? { price: null, eps: null, scenarios: null, dcf: null, currency } : {
    price,
    eps: last(d.eps),
    scenarios: d.dcf ? { bear: sc("bear"), base: sc("base"), bull: sc("bull") } : null,
    dcf: d.dcf ? d.dcf.inputs : null,
    currency,
  };
  return {
    f,
    d,
    short: shortName(f.name, f.ticker),
    L: d.years.length ? fyT(d.latest.fiscal_year) : "the latest fiscal year",
    price,
    priceDate: f.price && !priceOff ? dateText(f.price.date) : null,
    pt: priceTexts(data, price),
    data,
    currency,
    priceOff,
  };
}

/** The chapters in SPEC order; one without data is left out. They come after "Let us disagree" (not in Deep Dives made before it) and after "The quarter" when
 *  the Deep Dive is about one. */
export function buildChapters(c: Ctx): Chapter[] {
  const q = quarterView(c.f);
  const years = summary(c);
  if (q) {
    years.chip = "Full years";
    years.h2 = "The full years in one minute";
    years.intro = `<p class="callout"><b>From here on: full years.</b> ${
      esc(`The newest one is ${c.L}, to ${dateText(c.d.latest.period_end)}.`)
    }</p>`;
  }
  const prices = withCurrency(
    "USD",
    () => c.f.monthPrices.length ? sharePrice(c, c.f.monthPrices) : priceActionOnly(c),
  );
  const against = disagree(c), network = links(c);
  return [
    ...(against ? [against] : []),
    ...(q ? [quarter(c, q)] : []),
    years,
    business(c),
    ...(network ? [network] : []),
    owners(c),
    financials(c),
    ...present(value(c)),
    // These prices are in dollars, whatever currency the company reports in.
    ...(prices ? [prices] : []),
    ...present(forecasts(c)),
    risks(c),
    ...(c.f.mode === "fact_pack" ? [events(c)] : []),
    bottom(c),
    sources(c),
  ].map(withoutEmptyCards);
}

const present = (ch: Chapter | null): Chapter[] => (ch ? [ch] : []);

/** A chapter without its empty charts, and without the words that point to them: a box that says "Not disclosed"
 *  tells the reader nothing. */
export function withoutEmptyCards(ch: Chapter): Chapter {
  const empty = ch.cards.filter((cd) => cd.title && cd.html.includes('class="nodata"')).map((cd) => cd.id);
  if (!empty.length) return ch;
  const ordinal = ["First", "Second", "Third"];
  const tidy = (text: string): string =>
    empty.reduce((t, id) => {
      const mark = `[[ref:${id}]]`;
      return t.replaceAll(` (${mark})`, "").split(/(?<=[.?]) (?=[A-Z])/).filter((s) => !s.includes(mark))
        .join(" ");
    }, text);
  // A paragraph that only pointed to them goes too, and the others count on: "First", "Second".
  const told = ch.story.map((s) => ({ lead: tidy(s.lead), body: tidy(s.body) })).filter((s) => s.body)
    .map((s, i) =>
      ch.id === "financials" ? { ...s, lead: s.lead.replace(/^(First|Second|Third)\b/, ordinal[i]) } : s
    );
  return {
    ...ch,
    verdict: { lead: tidy(ch.verdict.lead), body: tidy(ch.verdict.body) },
    story: told.length || !ch.story.length
      ? told
      : [{ lead: tidy(ch.story[0].lead), body: "The filings on record give no more than this." }],
    cards: ch.cards.filter((cd) => !empty.includes(cd.id)),
    upshot: ch.upshot && tidy(ch.upshot),
  };
}

const REF = /\[\[ref:([A-Za-z0-9_-]+)\]\]/g;

/**
 * Escapes plain text and turns [[ref:id]] into a "Chart N" link when the card is titled and in this chapter.
 */
function richText(
  text: string,
  nums: Map<string, number>,
  problems: string[],
  where: string,
): string {
  return esc(text).replace(REF, (_, id: string) => {
    const n = nums.get(id);
    if (n === undefined) {
      problems.push(`${where}: no titled card ${id} in this chapter`);
      return "the chart";
    }
    return `<a class="figref" href="#${esc(id)}">Chart ${n}</a>`;
  });
}

function cardHtml(card: Card, num: number | undefined): string {
  const cls = ["card", card.span2 ? "span2" : ""].filter(Boolean).join(" ");
  const head = card.title ? `<div class="fignum">Chart ${num}</div><h3>${esc(card.title)}</h3>` : "";
  const sub = card.sub ? `<div class="sub">${esc(card.sub)}</div>` : "";
  const body = card.chart ? `<div class="chart">${card.html}</div>` : card.html;
  const foot = card.src ? `<div class="foot"><span class="src">${esc(card.src)}</span></div>` : "";
  return `<div class="${cls}" id="${esc(card.id)}">${head}${sub}${body}${foot}${card.table ?? ""}</div>`;
}

function chapterHtml(ch: Chapter, index: number, nums: Map<string, number>, problems: string[]): string {
  const local = new Map([...nums].filter(([id]) => ch.cards.some((cd) => cd.id === id)));
  const rt = (t: string, where: string) => richText(t, local, problems, `${ch.id} ${where}`);
  const kicker = `<div class="sec-kicker"><span class="chap"><em>${String(index + 1).padStart(2, "0")}</em>${
    esc(ch.chip)
  }</span><span class="src">${esc(ch.src)}</span></div>`;
  const verdict = `<p class="verdict"><b>${rt(ch.verdict.lead, "verdict")}</b>${
    ch.verdict.body ? " " + rt(ch.verdict.body, "verdict") : ""
  }</p>`;
  const story = ch.story.length
    ? `<div class="story">${
      ch.story.map((s, i) => `<p><b class="o">${rt(s.lead, `p${i + 1}`)}</b> ${rt(s.body, `p${i + 1}`)}</p>`)
        .join("")
    }</div>`
    : "";
  const cards = ch.cards.length
    ? `<div class="grid2">${ch.cards.map((cd) => cardHtml(cd, nums.get(cd.id))).join("")}</div>`
    : "";
  const upshot = ch.upshot ? `<p class="upshot"><b>The upshot</b>${rt(ch.upshot, "upshot")}</p>` : "";
  return `<section id="${esc(ch.id)}"><div class="sec-head">${kicker}<h2>${esc(ch.h2)}</h2>${verdict}</div>${
    ch.intro ?? ""
  }${story}${cards}${upshot}</section>`;
}

/** "From the 10-K for fiscal 2025" / "From the 10-Q for Q2 fiscal 2026". */
export function filingEyebrow(f: ReportFacts, c: Ctx): string {
  const lf = f.latestFiling;
  if (lf && lf.fiscalYear) {
    const asked = /-(Q[1-4])$/.exec(lf.label ?? "")?.[1];
    const q = asked ? `${asked} ` : lf.fiscalPeriod && lf.fiscalPeriod !== "FY" ? `${lf.fiscalPeriod} ` : "";
    return `From the ${lf.form} for ${q}fiscal ${lf.fiscalYear}`;
  }
  return c.d.years.length ? `From the annual reports to ${c.L}` : "From SEC filings";
}

function kpi(label: string, valueHtml: string, delta: string, cls: "up" | "dn" | "n"): string {
  return `<div class="kpi"><div class="l">${
    esc(label)
  }</div><div class="v">${valueHtml}</div><div class="d ${cls}">${esc(delta)}</div></div>`;
}

const dirCls = (
  v: number | null,
): "up" | "dn" | "n" => (!isNum(v) || Math.abs(v) < 0.05 ? "n" : v > 0 ? "up" : "dn");

/**
 * The tile note when a one-year change is missing. "No prior year" only when the row for the year before is not
 * on record; otherwise the year-earlier figure, or a note that one of the two years is not tagged.
 */
function noChange(c: Ctx, series: Array<number | null>, show: (v: number) => string): string {
  const { d } = c;
  if (!d.prior) return "No prior year";
  const before = prev(d, series);
  if (isNum(before)) return `${show(before)} a year earlier`;
  return isNum(last(series))
    ? `Not disclosed for ${fyT(d.prior.fiscal_year)}`
    : "Not disclosed for either year";
}

/** The header figures of a Deep Dive on a quarter, each against the same quarter a year before. */
function quarterKpis(f: ReportFacts, q: QuarterView): string {
  const mark = (shown: string, ...fields: string[]) => esc(marked(f, q.now.label, shown, ...fields));
  const now = quarterFigures(q.now), before = quarterFigures(q.before);
  const was = (v: number | null, show: (v: number) => string) => isNum(v) ? `${show(v)} a year before` : "";
  const money = (label: string, field: string, a: number | null, b: number | null, show = m) => {
    if (!isNum(a)) return "";
    const grown = grew(b, a);
    return kpi(
      label,
      mark(show(a), field),
      isNum(grown) ? `${fmt(grown, "pct", { sign: true })} in a year` : was(b, show),
      dirCls(grown ?? (isNum(a) && isNum(b) ? a - b : null)),
    );
  };
  const margin = isNum(now.opMargin) && isNum(before.opMargin) ? now.opMargin - before.opMargin : null;
  const net = now.netCash;
  return `<div class="kpis">${
    [
      money(`Sales, ${quarterName(q.now)}`, "revenue", now.sales, before.sales),
      isNum(now.opMargin)
        ? kpi(
          "Operating margin",
          mark(p(now.opMargin), "revenue", "operating_income"),
          isNum(margin) ? `${fmt(margin, "pp")} in a year` : "",
          dirCls(margin),
        )
        : "",
      money("Profit", "net_income", now.profit, before.profit),
      money("Profit per share", "eps_diluted", now.eps, before.eps, usd),
      money("Free cash flow", "free_cash_flow", now.fcf, before.fcf),
      isNum(net)
        ? kpi(
          net < 0 ? "Net debt" : "Net cash",
          mark(m(Math.abs(net)), ...CASH_FIELDS, "debt_total"),
          isNum(before.netCash)
            ? `${before.netCash < 0 ? "net debt" : "net cash"} ${m(Math.abs(before.netCash))} a year before`
            : "",
          "n",
        )
        : "",
    ].join("")
  }</div>`;
}

const KPI_TILES = 6;

function kpis(c: Ctx): string {
  const { d, L } = c;
  const yoy = d.growth.revenueYoY, omc = d.marginChange1y.op, sh = d.sharesChange1y;
  const fy = grew(prev(d, d.fcf), last(d.fcf));
  const nc = last(d.netCash), ncp = prev(d, d.netCash);
  const mark = (shown: string, ...fields: string[]) =>
    esc(marked(c.f, `${d.latest.fiscal_year}-FY`, shown, ...fields));
  const year = (
    label: string,
    v: number | null,
    show: (v: number | null) => string,
    series: Array<number | null>,
    ...fields: string[]
  ) => [v, kpi(label, mark(show(v), ...fields), noChange(c, series, show), "n")] as const;
  const profit = year("Net profit", last(d.netIncome), m, d.netIncome, "net_income");
  const hasPe = !c.priceOff && (last(d.eps) ?? 0) > 0;
  const tiles: Array<readonly [number | null, string]> = [
    [
      last(d.revenue),
      kpi(
        `Sales, ${L}`,
        mark(m(last(d.revenue)), "revenue"),
        isNum(yoy) ? `${fmt(yoy, "pct", { sign: true })} on the year` : noChange(c, d.revenue, m),
        dirCls(yoy),
      ),
    ],
    [
      last(d.opMargin),
      kpi(
        "Operating margin",
        mark(p(last(d.opMargin)), "revenue", "operating_income"),
        isNum(omc) ? fmt(omc, "pp") : noChange(c, d.opMargin, (v) => p(v)),
        dirCls(omc),
      ),
    ],
    [
      last(d.fcf),
      kpi(
        "Free cash flow",
        mark(m(last(d.fcf)), "free_cash_flow"),
        isNum(fy) ? `${fmt(fy, "pct", { sign: true, digits: 0 })} on the year` : noChange(c, d.fcf, m),
        dirCls(fy ?? (isNum(prev(d, d.fcf)) && isNum(last(d.fcf)) ? last(d.fcf)! - prev(d, d.fcf)! : null)),
      ),
    ],
    [
      nc,
      kpi(
        isNum(nc) && nc < 0 ? "Net debt" : "Net cash",
        mark(isNum(nc) ? m(Math.abs(nc)) : m(null), ...CASH_FIELDS, "debt_total"),
        isNum(ncp)
          ? `${ncp >= 0 ? "net cash" : "net debt"} ${m(Math.abs(ncp))} a year earlier`
          : noChange(c, d.netCash, m),
        "n",
      ),
    ],
    [
      sh,
      kpi(
        "Shares, change in the year",
        mark(isNum(sh) ? fmt(sh, "pct", { sign: true }) : m(null), shareField(c, d.years.length - 1)),
        isNum(sh)
          ? (sh < 0 ? "fewer shares" : sh > 0 ? "more shares" : "unchanged")
          : noChange(c, d.shares, (v) => `${shareText(v)} shares`),
        isNum(sh) ? (sh < 0 ? "up" : sh > 0 ? "dn" : "n") : "n",
      ),
    ],
    // No price or no profit per share, so no price to earnings: the profit itself says more than an empty tile.
    hasPe
      ? [
        last(d.eps),
        kpi("Price to earnings", `<span data-dd="pe">${esc(c.pt.pe)}</span>`, "at your price", "n"),
      ]
      : profit,
    // These only stand in for one the company does not report.
    ...(hasPe ? [profit] : []),
    year("Profit per share", last(d.eps), usd, d.eps, "eps_diluted"),
    year("Cash", last(d.cash), m, d.cash, ...CASH_FIELDS),
    year("Debt", last(d.debt), m, d.debt, "debt_total"),
    year("Gross margin", last(d.grossMargin), (v) => p(v), d.grossMargin, "revenue", "gross_profit"),
  ];
  const known = tiles.filter(([v]) => isNum(v)).slice(0, KPI_TILES).map(([, html]) => html);
  return known.length ? `<div class="kpis">${known.join("")}</div>` : "";
}

function heroThesis(c: Ctx): string {
  const { d, short: S } = c;
  const om = last(d.opMargin), g = d.growth.revenueCagrAll, sh = d.sharesChange1y;
  const bits: string[] = [];
  if (isNum(om)) {
    bits.push(
      om > 0
        ? `${S} keeps ${p(om)} of its sales as operating profit.`
        : `${S} runs at an operating loss of ${pa(om)} of sales.`,
    );
  }
  if (isNum(g) && d.years.length > 1) {
    bits.push(
      `Sales ${g >= 0 ? "grew" : "shrank"} ${pa(g)} a year since ${fyT(salesSince(d).from)}${
        isNum(sh)
          ? Math.abs(sh) < 0.05
            ? `, and the share count was unchanged in ${c.L}`
            : `, and the share count ${sh < 0 ? "fell" : "rose"} ${pa(sh)} in ${c.L}`
          : ""
      }.`,
    );
  }
  const nc = netCashSentence(c);
  if (bits.length < 2 && nc) bits.push(nc);
  return bits.join(" ") ||
    `${S}'s filings on record are thin, so this Deep Dive is a short one.`;
}

function evidenceCount(f: ReportFacts): number {
  let n = 0;
  for (const row of f.annual) {
    for (const [k, v] of Object.entries(row)) {
      if (k !== "fiscal_year" && typeof v === "number" && Number.isFinite(v)) n++;
    }
  }
  return n;
}

/** The one place that says there is no value estimate, why, and what matters more for such a company. */
function noValue(c: Ctx): string {
  const { why, back } = noModel(c);
  const needs = /^it needs /.test(why);
  const text = needs
    ? `${why.replace(/^it/, "Our cash-flow model")}.`
    : `${why.charAt(0).toUpperCase()}${why.slice(1)}. ${back}${
      c.d.belowZero ? " It does not mean that the shares have no value." : ""
    }`;
  const lasts = runway(c, (shown, ...fields) => markedYear(c, c.d.years.length - 1, shown, ...fields));
  return `<div class="novalue"><b>No value estimate for ${esc(c.short)}</b><p>${wholeAmounts(esc(text))}</p>${
    lasts ? `<p>${wholeAmounts(esc(`What counts more here is how long the cash lasts. ${lasts}`))}</p>` : ""
  }</div>`;
}

/** The price box for a report not in dollars: no input, the model range (no price line) and the honest note. */
function offBox(c: Ctx): string {
  return `<div class="pricebox noprice-state"><div class="row"><span class="noprice">These values are not compared with a share price.</span></div>` +
    (c.d.dcf ? `<div class="rangewrap">${pair((w) => modelRange(c, w, true))}</div>` : noValue(c)) +
    `<div class="small-note">${esc(priceOffNote(c))}</div></div>`;
}

/** "2024", "Q2 2024". */
function periodText(period: string): string {
  const [year, part] = period.split("-");
  return part === "FY" ? year : `${part} ${year}`;
}

function olderText(f: ReportFacts, newer: RenderOptions["newer"]): string {
  if (f.asOf?.older) {
    return `This Deep Dive looks at ${periodText(f.asOf.period)} the way it stood on ${
      longDateText(f.asOf.filed)
    }. Newer reports are out.`;
  }
  const made = madeOn(f);
  if (newer) {
    return `${made ? `This Deep Dive was made on ${longDateText(made)}. ` : ""}The company ${
      newer === "probably"
        ? "has probably published a newer report since."
        : `published a newer report on ${longDateText(newer)}, which is not in it.`
    }`;
  }
  const about = f.latestFiling?.label;
  return f.newerReport && about
    ? `This Deep Dive looks at ${periodText(about)}. The company published a newer report on ${
      longDateText(f.newerReport)
    }, but its numbers were not at the SEC yet.`
    : "";
}

/** Over everything else on a Deep Dive that is not on the company's newest report. */
function olderNote(f: ReportFacts, newer: RenderOptions["newer"]): string {
  const text = olderText(f, newer);
  return text && `<p class="older" role="note">${esc(text)}</p>`;
}

function hero(c: Ctx, newer: RenderOptions["newer"]): string {
  const { f } = c;
  const q = quarterView(f);
  const meta = [
    `<b>${esc(f.ticker || "n/a")}</b>`,
    f.exchange ? esc(f.exchange) : "",
    f.industry ? esc(f.industry) : "",
    monthOf(f.fiscalYearEnd) ? `Fiscal year ends in ${esc(monthOf(f.fiscalYearEnd))}` : "",
  ].filter(Boolean).join(" · ");
  const t = tightest(c.d);
  const pills = [
    // What happened comes first and the limit after it: the rule alone read as if it had been broken.
    t
      ? `<span class="pill lead"><span class="dot ${t.passes ? "ok" : "bad"}"></span><span>${
        // A quarter's page: the tests are on the full year, so the line says so.
        esc(
          `${q ? `${upper(c.L)}: ${lower(markedCheck(c, t))}` : markedCheck(c, t)}. ${upper(checkLimit(t))}.`,
        )}</span></span>`
      : "",
    `<span class="pill evidence">Evidence: ${
      evidenceCount(f)
    } figures from ${f.annual.length} annual reports</span>`,
  ].filter(Boolean).join("");
  const has = c.price !== null;
  const at = priceAtReport(f);
  const hid = (when: "price" | "noprice") => ((when === "price") === has ? "" : " hidden");
  const note = has
    ? `Opens at the ${
      usd(c.price)
    } close on ${c.priceDate}. Type another price to compare it. Nothing you type is stored.`
    : at
    ? `The share cost ${usd(at.price)} on ${dateText(at.on)}, ${
      at.on === at.filed
        ? "the day this report came out"
        : `one trading day from this report (${dateText(at.filed)})`
    }. ${
      f.asOf?.older
        ? "Type that price, or another one of that time"
        : "Type that price, or the one you see at your broker"
    }. The range, the ratios and the growth the price assumes then update. Nothing you type is stored.`
    : f.asOf?.older
    ? `The figures are from ${
      longDateText(f.asOf.filed)
    }, so type a share price of that time, not today's. The range, the ratios and the growth the price assumes then update. Nothing you type is stored.`
    : "Type the price you see at your broker, and the range, the ratios and the growth the price assumes follow it. Nothing you type is stored.";
  // Without a value estimate only the price to earnings follows a price.
  const shown = c.d.dcf ? note : note.replace(
    "The range, the ratios and the growth the price assumes then update.",
    "The price to earnings then updates.",
  )
    .replace(
      "the range, the ratios and the growth the price assumes follow it",
      "the price to earnings follows it",
    );
  const value = has ? (c.price as number).toFixed(2) : "";
  const head = `<header class="hero"><div class="wrap">${
    olderNote(f, newer)
  }<div><div class="eyebrow">Deep Dive · ${esc(filingEyebrow(f, c))}</div><h1>${
    esc(f.name)
  }</h1><div class="meta">${meta}</div></div><div class="stance">${pills}</div><p class="thesis">${
    esc(q ? quarterThesis(c, q) : heroThesis(c))
  }</p>`;
  const tail = (q ? quarterKpis(f, q) : kpis(c)) +
    `<div class="readmode" role="group" aria-label="Reading mode"><span>Read as</span><button type="button" data-dd-mode="short" aria-pressed="true">Short version</button><button type="button" data-dd-mode="full" aria-pressed="false">Full report</button></div>` +
    `</div></header>`;
  if (c.priceOff) return head + offBox(c) + tail;
  if (!canCompare(c)) {
    return head + `<div class="pricebox noprice-state">${noValue(c)}</div>` + tail;
  }
  return head +
    `<div class="pricebox${
      has ? "" : " noprice-state"
    }"><div class="row"><label for="dd-price">Price</label><span class="priceinput priceinput-edit"><span>$</span><input id="dd-price" data-dd="price" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="Price" value="${
      esc(value)
    }" aria-describedby="dd-price-note"></span><span class="atprice" data-dd-when="price"${
      hid("price")
    }>At <b data-dd="price-text">${esc(c.pt.price)}</b></span>${
      c.d.dcf
        ? `<span class="updown ${c.pt.gapClass}" data-dd="gap" data-dd-when="price"${hid("price")}>${
          esc(c.pt.gap)
        }</span>`
        : `<span data-dd-when="price"${hid("price")}><b data-dd="pe">${
          esc(c.pt.pe)
        }</b> the year's profit per share</span>`
    }<span class="noprice" data-dd-when="noprice" aria-live="polite"${hid("noprice")}>${
      c.d.dcf
        ? "Type a price to compare it with the model range."
        : "Type a price to see the price to earnings."
    }</span><span class="ask" data-dd="ask" hidden><button type="button" data-dd-pick="whole"></button><button type="button" data-dd-pick="decimal"></button></span></div>` +
    (c.d.dcf ? `<div class="rangewrap">${pair((w) => modelRange(c, w, true))}</div>` : noValue(c)) +
    `<div class="small-note" id="dd-price-note">${esc(shown)}</div></div>` +
    tail;
}

export interface RenderResult {
  html: string;
  chapters: Chapter[];
  /** Chart references that did not resolve (should be empty). */
  problems: string[];
}

/** Full render with diagnostics (used by tests and previews). Money is formatted in the report currency. */
export function renderDeepDiveV2(report: AnalysisReport, opts: RenderOptions): RenderResult {
  const c = buildContext(report);
  return withCurrency(c.currency, () => renderWith(c, opts));
}

function renderWith(c: Ctx, opts: RenderOptions): RenderResult {
  const { f } = c;
  const chapters = buildChapters(c);
  const nums = new Map<string, number>();
  let n = 0;
  for (const ch of chapters) for (const cd of ch.cards) if (cd.title) nums.set(cd.id, ++n);
  const problems: string[] = [];
  const main = chapters.map((ch, i) => chapterHtml(ch, i, nums, problems)).join("");
  const short = shortHtml(c, chapters);
  const chips = chapters.map((ch) => `<a href="#${esc(ch.id)}">${esc(ch.chip)}</a>`).join("");
  const asOf = dateText(asOfDate(f));
  const data = JSON.stringify(c.data).replace(/</g, "\\u003c");
  const theme = opts.theme === "light" || opts.theme === "dark" ? ` data-theme="${opts.theme}"` : "";
  const updown = opts.colourBlind ? ' data-updown="cb"' : "";
  const appbar = opts.embed
    ? (f.sample ? `<div class="embed-sample"><div class="wrap">${SAMPLE_PILL}</div></div>` : "")
    : `<div class="appbar"><div class="wrap"><span class="brand">Thesis</span><span class="tk">${
      esc(f.ticker)
    }</span>${
      f.sample ? SAMPLE_PILL : ""
    }<span class="spacer"></span><button class="iconbtn" type="button" data-dd-print aria-label="Save as PDF"><span class="l">Save</span>PDF</button><button class="iconbtn" type="button" data-dd-theme aria-label="Switch light or dark"><span class="l">Theme: </span>Auto</button></div></div>`;
  const appLink = opts.embed ? "" : `<p><a href="${esc(opts.downloadUrl)}">Get the Thesis app</a></p>`;
  const top = hero(c, opts.newer);
  const html = `<!doctype html><html lang="en"${theme}${updown}><head><meta charset="utf-8" />` +
    `<meta name="viewport" content="width=device-width, initial-scale=1" />` +
    `<meta name="robots" content="noindex, nofollow" /><meta name="color-scheme" content="light dark" />` +
    `<title>${esc(f.name)} Deep Dive</title><style>${FONT_CSS}\n${PAGE_CSS}\n${MONTH_CSS}\n${IDEAS_CSS}${
      opts.embed ? EMBED_CSS : ""
    }</style><noscript><style>${NO_SCRIPT_CSS}</style></noscript></head><body class="short-view">` +
    appbar +
    drawMarks(top) +
    `<nav class="chipnav" aria-label="Report sections"><div class="wrap">${chips}</div></nav>` +
    `<main><div class="wrap">${drawMarks(short)}${drawMarks(main)}</div></main>` +
    `<footer><div class="wrap">${numberCheckLegend(f, hasMarks(top + short + main))}<p><b>${
      f.sample ? "Sample report." : `As of ${esc(asOf || "the filing date")}.`
    }</b> <span class="frozen">Figures from SEC filings, frozen at the filing date. Only the share price of that time can be added later, because the SEC publishes it some weeks after.</span></p><p class="notice">${
      esc(NOT_ADVICE_TEXT)
    }</p>${appLink}</div></footer>` +
    `<script type="application/json" id="dd-data">${data}</script>` +
    `<script>${CLIENT_JS}</script></body></html>`;
  return { html, chapters, problems };
}

/** The Deep Dive 2.0 share page for a stored report (fact pack or legacy). */
export function buildDeepDiveV2Html(report: AnalysisReport, opts: RenderOptions): string {
  return renderDeepDiveV2(report, opts).html;
}

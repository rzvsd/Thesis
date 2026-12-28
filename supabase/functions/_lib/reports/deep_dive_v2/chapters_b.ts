// Deep Dive 2.0 chapters 07 to 10: Price & value, Price action, Forecasts, Risks. Pure TS (no Deno APIs).
// The value model is dcf.ts; the price parts read only price_at_filing and the reader's typed price (client.ts).

import { esc, moneyUnit } from "./format.ts";
import { lines, NODATA, type Series } from "./charts.ts";
import { heat, range } from "./charts_more.ts";
import type { Dcf, Scenario } from "./dcf.ts";
import { A_KIND, WHY_NOT_CASH } from "../../sec/financial.ts";
import type { NextLine } from "./derive.ts";
import { NA_TEXT } from "./client.ts";
import {
  canCompare,
  type Card,
  cashName,
  type Chapter,
  checkCounts,
  checkLine,
  checkNow,
  checkStatus,
  countOfFour,
  type Ctx,
  fyT,
  isNum,
  last,
  leftOutForFinancials,
  listText,
  m,
  noModel,
  overYears,
  p,
  pair,
  type Para,
  priceOffNote,
  ratioRows,
  ref,
  shareText,
  STATUS_TEXT,
  tbl,
  testsScope,
  tightestSentence,
  unanswered,
  usd,
  usd0,
} from "./story.ts";

type Num = number | null;
const col = (a: Num[]) => a.map((v) => (isNum(v) ? v : null));

function scen(c: Ctx, key: Scenario["key"]): Scenario | null {
  return c.d.dcf?.scenarios.find((s) => s.key === key) ?? null;
}

/** The discount-rate row of the sensitivity grid at the base long-run rate: [low, high]. */
function modelBand(c: Ctx): [number, number] | null {
  const dcf = c.d.dcf;
  if (!dcf) return null;
  const j = dcf.sensitivity.terminals.indexOf(dcf.terminal);
  const vals = dcf.sensitivity.values.map((r) => r[j]).filter(isNum);
  return vals.length ? [Math.min(...vals), Math.max(...vals)] : null;
}

/** Football field for the model, with the movable price line. `hero` draws the one-row header version. */
export function modelRange(c: Ctx, width: number, hero = false): string {
  const bear = scen(c, "bear"), base = scen(c, "base"), bull = scen(c, "bull");
  if (!bear || !base || !bull) return NODATA;
  const band = modelBand(c);
  const dcf = c.d.dcf;
  const rows = hero
    ? [{
      label: "Bear to bull model range",
      low: bear.value,
      high: bull.value,
      mid: base.value,
      tone: "s1" as const,
    }]
    : [
      ...(band && dcf
        ? [{
          label: `Discount ${p(dcf.sensitivity.waccs[0])} to ${
            p(dcf.sensitivity.waccs[dcf.sensitivity.waccs.length - 1])
          }`,
          low: band[0],
          high: band[1],
          mid: base.value,
          tone: "s1" as const,
        }]
        : []),
      {
        label: "Bear to bull cases",
        low: bear.value,
        high: bull.value,
        mid: base.value,
        tone: "s2" as const,
      },
    ];
  const svg = range({
    title: hero
      ? c.priceOff ? "Model range" : "Model range and your price"
      : "Value range from the cash-flow model",
    rows,
    marker: c.price !== null ? { value: c.price, label: "Your price" } : null,
    noMarker: c.priceOff,
    unit: "usd_ps",
    width,
  });
  // The chart kit hides an empty marker with an inline style; the client shows it by clearing the display attribute.
  return svg.replace(' style="display:none"', ' display="none"');
}

// ---------------------------------------------------------------- 07 Price & value

const isAllBelow = (dcf: Dcf) => dcf.scenarios.every((s) => s.key === "bull" || s.value <= 0);

/** Why there is no model, from the data: a skipped year, a year without positive cash flow, or missing inputs. */
function noModelLead(c: Ctx): string {
  const { d } = c;
  const n = d.years.length;
  const ly = d.latest.fiscal_year;
  if (n >= 1 && !d.belowZero && !d.financial) {
    const need = [ly - 2, ly - 1, ly];
    const absent = need.filter((y) => !d.years.includes(y));
    if (n > 1 && absent.length) {
      return `The model needs three straight years of free cash flow, and ${listText(absent.map(fyT))} ${
        absent.length === 1 ? "is" : "are"
      } not on record.`;
    }
    const recent = need.map((y) => d.fcf[d.years.indexOf(y)] ?? null);
    if (recent.some((v) => isNum(v) && v <= 0)) {
      return "Without positive cash flow, a cash-flow model has nothing to grow.";
    }
  }
  const { why } = noModel(c);
  if (d.financial) return `A cash-flow model does not fit ${A_KIND[d.financial]}.`;
  return `${why.charAt(0).toUpperCase()}${why.slice(1)}.`;
}

export function value(c: Ctx): Chapter {
  const { d, L } = c;
  const dcf = d.dcf;
  const bear = scen(c, "bear"), base = scen(c, "base"), bull = scen(c, "bull");
  const eps = last(d.eps);
  const story: Para[] = [];
  let verdict: Para;
  // The growth the stored price assumes, or null when the price is outside what the model reaches.
  const implied = c.price !== null && c.pt.implied !== NA_TEXT ? c.pt.implied : null;
  const outside =
    "The price is outside what the model reaches with growth between −20% and 40% a year for five years.";
  if (dcf && bear && base && bull) {
    verdict = {
      lead: `The model puts the base value at ${usd0(base.value)} a share, in a range of ${
        usd0(bear.value)
      } to ${usd0(bull.value)}.`,
      body: c.price !== null
        ? implied
          ? `At the ${
            usd(c.price)
          } close on ${c.priceDate}, the price assumes free cash flow grows ${implied} for five years, then slows to ${
            p(dcf.terminal)
          } by year ten.`
          : `At the ${usd(c.price)} close on ${c.priceDate}: ${outside.charAt(0).toLowerCase()}${
            outside.slice(1)
          }`
        : c.priceOff
        ? `The values are in ${c.currency} per reported share. They are not compared with a share price.`
        : "Type a share price at the top, and the range, the ratios and the growth the price assumes follow it.",
    };
    const nc = dcf.netCash;
    story.push({
      lead: "The model starts from the cash the business makes.",
      body: `It takes free cash flow over the last three years, an average of ${
        m(dcf.baseFcf)
      }, and grows it ${p(base.growth)} a year for five years. Growth then slows in a straight line to ${
        p(dcf.terminal)
      } by year ten. Each year's cash is discounted at ${
        p(dcf.wacc)
      } a year, the yearly return an owner asks for, and net ${nc >= 0 ? "cash" : "debt"} of ${
        m(Math.abs(nc))
      } is ${nc >= 0 ? "added" : "taken off"}. Spread over ${shareText(dcf.shares)} shares, that gives ${
        usd(base.value)
      } a share (${ref("val-range")}).`,
    });
    const w = dcf.sensitivity.waccs,
      v = dcf.sensitivity.values,
      j = dcf.sensitivity.terminals.indexOf(dcf.terminal);
    const i0 = w.indexOf(dcf.wacc);
    const hi = i0 >= 0 && i0 + 1 < w.length ? v[i0 + 1][j] : null, lo = i0 > 0 ? v[i0 - 1][j] : null;
    story.push({
      lead: "The range is wide because small changes in the inputs add up.",
      body: `With growth 4 points lower, the bear case gives ${
        usd0(bear.value)
      }. With growth 4 points higher, the bull case gives ${
        usd0(bull.value)
      }. The discount rate matters as much, and the Forecasts chapter maps it.${
        isNum(hi) && isNum(lo)
          ? ` Half a point higher, at ${p(w[i0 + 1])}, moves the base value to ${
            usd0(hi)
          }. Half a point lower, at ${p(w[i0 - 1])}, moves it to ${usd0(lo)}.`
          : ""
      }`,
    });
  } else {
    verdict = {
      lead: d.financial
        ? `This Deep Dive puts no value on ${c.short}, because its model does not fit ${A_KIND[d.financial]}.`
        : d.belowZero
        ? "The model finds no value for the shares, because the debt comes first."
        : "The value model cannot run on these filings.",
      body: d.financial
        ? "That says nothing about whether the shares are worth their price."
        : d.belowZero
        ? `Net debt of ${
          m(-d.belowZero.netCash)
        } is taken off the cash the business is expected to make, and ${
          isAllBelow(d.belowZero) ? "nothing is left" : "in the bear case nothing is left"
        }. A share cannot be worth less than zero, so no range is shown. It means this model does not fit a company with this much debt, not that the shares have no value.`
        : "It needs three straight years of positive free cash flow, plus cash, debt and a share count for the latest year.",
    };
    story.push({
      lead: noModelLead(c),
      body: d.financial
        ? WHY_NOT_CASH[d.financial]
        : `The model values a company by the cash it makes. ${
          isNum(last(d.fcf))
            ? `Free cash flow was ${m(last(d.fcf))} in ${L}.`
            : "Free cash flow is not disclosed for the latest year."
        } The range chart (${ref("val-range")}) stays empty.`,
    });
  }
  if (d.financial) {
    if (c.price !== null && isNum(eps) && eps > 0) {
      story.push({
        lead: `At the ${usd(c.price)} close on ${c.priceDate}, the price is ${c.pt.pe} earnings per share.`,
        body: `Earnings per share were ${usd(eps)} in ${L} (${ref("val-ratios")}).`,
      });
    }
  } else if (c.price !== null) {
    story.push({
      lead: implied
        ? `At the ${usd(c.price)} close on ${c.priceDate}, the price asks for ${implied} of growth.`
        : `At the ${usd(c.price)} close on ${c.priceDate}, the model cannot match the price.`,
      body: `${
        implied
          ? "That is the growth for years 1 to 5, then a straight line to the long-run rate, that makes the model value equal the price"
          : outside.replace(/\.$/, "")
      } (${ref("val-ratios")}).${
        isNum(d.growth.fcfCagr5)
          ? ` Over the last five years free cash flow grew ${p(d.growth.fcfCagr5)} a year.`
          : ""
      }${isNum(eps) && eps > 0 ? ` The price is ${c.pt.pe} ${L} earnings per share of ${usd(eps)}.` : ""}`,
    });
  } else if (c.priceOff) {
    story.push({
      lead: "The values here are not compared with a share price.",
      body: `${priceOffNote(c)}${base ? ` The model values (${ref("val-range")}) stand on their own.` : ""}${
        isNum(eps) ? ` Earnings per share were ${usd(eps)} in ${L}.` : ""
      }`,
    });
  } else if (!canCompare(c)) {
    story.push({
      lead: "There is nothing to compare a share price with.",
      body: `That takes a value from the model or a profit per share, and ${L} has neither on this page (${
        ref("val-ratios")
      }).`,
    });
  } else {
    story.push({
      lead: "Compare it with a price you choose.",
      body: `Type the price you see at your broker into the box at the top. The ratios card (${
        ref("val-ratios")
      }) then shows the price to earnings, the gap to the base value and the growth the price assumes. Nothing you type is stored.`,
    });
  }

  const ratios = c.priceOff ? "" : ratioRows([
    isNum(eps)
      ? [
        `Price to earnings, ${L} EPS of ${usd(eps)}`,
        eps > 0 ? `<span data-dd="pe">${esc(c.pt.pe)}</span>` : "n/a",
      ]
      : ["Price to earnings", `No ${L} EPS on record`],
    ...(d.financial ? [] : [
      [
        "Gap to the base value",
        dcf ? `<span data-dd="gap" class="${c.pt.gapClass}">${esc(c.pt.gap)}</span>` : "n/a",
      ],
      [
        "Growth the price assumes, years 1 to 5",
        dcf ? `<span data-dd="implied">${esc(c.pt.implied)}</span>` : "n/a",
      ],
      ["Base value per share", esc(base ? usd(base.value) : "n/a")],
      ["Free cash flow, 3-year average", esc(dcf ? m(dcf.baseFcf) : "n/a")],
    ] as Array<[string, string]>),
  ]);
  const cards: Card[] = [
    {
      id: "val-range",
      title: base ? "Value range from the cash-flow model" : "Value range",
      sub: c.priceOff
        ? `${c.currency} per reported share. The short tick is the base value.`
        : "$ per share. The short tick is the base value; the tall line is your price once you type one.",
      span2: true,
      chart: true,
      html: pair((w) => modelRange(c, w)),
      src: "Thesis cash-flow model on SEC free cash flow",
      table: dcf && bear && bull && base
        ? tbl("Value range", ["Method", "Low", "Base", "High"], [
          ...(modelBand(c)
            ? [[
              "Cash-flow model, discount rate range",
              usd0(modelBand(c)![0]),
              usd0(base.value),
              usd0(modelBand(c)![1]),
            ]]
            : []),
          ["Bear to bull cases", usd0(bear.value), usd0(base.value), usd0(bull.value)],
        ])
        : undefined,
    },
    c.priceOff
      ? {
        id: "val-ratios",
        title: "What the price implies",
        sub: "Without a comparison with the share price",
        html: `${
          ratioRows([
            [`Earnings per share, ${L}`, esc(usd(eps))],
            ...(d.financial ? [] : [
              ["Base value per share", esc(base ? usd(base.value) : "n/a")],
              ["Free cash flow, 3-year average", esc(dcf ? m(dcf.baseFcf) : "n/a")],
            ] as Array<[string, string]>),
          ])
        }<p class="note">${esc(priceOffNote(c))}</p>`,
      }
      : {
        id: "val-ratios",
        title: "What the price implies",
        sub: canCompare(c) ? "Recomputed from the price box at the top" : "Nothing to compare a price with",
        html: !canCompare(c)
          ? ratios
          : `${ratios}<p class="note" data-dd-when="noprice"${
            c.price !== null ? " hidden" : ""
          }>Type a price at the top to compare.</p>`,
      },
  ];
  let upshot: string;
  if (base && bear && dcf && c.price !== null) {
    upshot = `${
      implied
        ? `At ${usd(c.price)}, free cash flow needs to grow ${implied} for five years before slowing.`
        : outside
    } In the bear case, growth of ${p(bear.growth)} a year, the model value is ${usd0(bear.value)}.`;
  } else if (base && bear && dcf) {
    upshot = `The base value of ${usd0(base.value)} rests on ${
      p(base.growth)
    } a year growth for five years and a ${p(dcf.wacc)} discount rate. In the bear case, ${
      p(bear.growth)
    } a year, it is ${usd0(bear.value)}.`;
  } else {
    upshot = noModel(c).back.replace(/^It/, "The model");
  }
  return {
    id: "value",
    chip: "Price & value",
    src: d.financial ? "SEC figures" : "Thesis valuation model on SEC figures",
    h2: "Is the price right?",
    verdict,
    story,
    // The other card is the range of the model.
    cards: d.financial ? cards.filter((card) => card.id === "val-ratios") : cards,
    upshot: d.financial
      ? "This Deep Dive says what the company earns. It does not say what the shares are worth."
      : upshot,
  };
}

// ---------------------------------------------------------------- 09 Forecasts

/** Sales on a scenario's path: latest sales grown at the model's yearly FCF growth (FCF margin held). */
function salesPath(c: Ctx, s: Scenario): number[] | null {
  const rev = last(c.d.revenue);
  const dcf = c.d.dcf;
  if (!isNum(rev) || rev <= 0 || !dcf || !(dcf.baseFcf > 0)) return null;
  return s.fcfPath.map((f) => rev * (f / dcf.baseFcf));
}

/** The sensitivity grid card (SPEC: "Fair value if the inputs move", chapter 09). */
function heatCard(c: Ctx): Card {
  const { d } = c;
  const dcf = d.dcf;
  const base = scen(c, "base");
  const heatSvg = dcf
    ? pair((width) =>
      heat({
        title: "Base value per share by discount rate and long-run growth",
        rowLabel: "Discount rate",
        colLabel: "Long-run growth",
        rows: dcf.sensitivity.waccs.map((x) => p(x)),
        cols: dcf.sensitivity.terminals.map((x) => p(x)),
        values: dcf.sensitivity.values,
        unit: "usd_ps",
        mid: c.price ?? base?.value,
        width,
      })
    )
    : NODATA;
  return {
    id: "fc-heat",
    title: "Fair value if the inputs move",
    sub: base
      ? `${moneyUnit()} per ${c.priceOff ? "reported " : ""}share at ${p(base.growth)} growth. Blue above ${
        c.price !== null ? "the filing-date price" : "the base value"
      }, clay below.`
      : `${moneyUnit()} per share`,
    span2: true,
    chart: true,
    html: heatSvg,
    src: "Across: long-run growth. Down: discount rate.",
    table: dcf
      ? tbl("Base value by discount rate and long-run growth", [
        "Discount rate",
        ...dcf.sensitivity.terminals.map((x) => `Growth ${p(x)}`),
      ], dcf.sensitivity.waccs.map((x, i) => [p(x), ...dcf.sensitivity.values[i].map((y) => usd0(y))]))
      : undefined,
  };
}

export function forecasts(c: Ctx): Chapter {
  const { d, L } = c;
  const dcf = d.dcf;
  const bear = scen(c, "bear"), base = scen(c, "base"), bull = scen(c, "bull");
  const ly = d.latest.fiscal_year;
  const rev = last(d.revenue);
  if (!dcf || !bear || !base || !bull) {
    return {
      id: "forecasts",
      chip: "Forecasts",
      src: "Thesis scenarios on SEC figures",
      h2: "What could happen next",
      verdict: {
        lead: d.belowZero
          ? "No model cases: the debt is too large for the cash-flow model."
          : "No model cases: the filings do not support the cash-flow model.",
        body: d.belowZero
          ? `The cases would start below zero: ${noModel(c).why}.`
          : `There are none because ${
            noModel(c).why
          }. These would be this report's model numbers, not a forecast from management.`,
      },
      story: [{
        lead: "The history is all there is for now.",
        body: `Sales are charted as reported (${ref("fc-fan")}).${
          isNum(d.growth.revenueCagrAll)
            ? ` They ${d.growth.revenueCagrAll >= 0 ? "grew" : "shrank"} ${
              p(Math.abs(d.growth.revenueCagrAll))
            } a year ${overYears(d)}.`
            : ""
        }`,
      }, {
        lead: "The value grid is empty for the same reason.",
        body:
          `How the value moves with the discount rate and the long-run growth rate needs a model to move (${
            ref("fc-heat")
          }).`,
      }],
      cards: [
        {
          id: "fc-fan",
          title: "Sales as reported",
          sub: "Without model cases",
          span2: true,
          chart: true,
          html: pair((w) =>
            lines({
              title: "Sales as reported",
              labels: d.labels,
              series: [{ name: "Reported", values: col(d.revenue), tone: "s1" }],
              unit: "usd",
              width: w,
              labelLast: true,
            })
          ),
          src: "Income statement",
        },
        heatCard(c),
      ],
      upshot: noModel(c).back.replace(/^It returns/, "The cases return"),
    };
  }
  const future = Array.from({ length: dcf.years }, (_, k) => `FY${ly + k + 1}`);
  const labels = [...d.labels, ...future];
  const n = d.labels.length;
  const hist = [...col(d.revenue), ...future.map(() => null)];
  const path = (s: Scenario): Array<number | null> => {
    const sp = salesPath(c, s);
    return [
      ...d.labels.map((_, i) => (i === n - 1 && isNum(rev) ? rev : null)),
      ...(sp ?? future.map(() => null)),
    ];
  };
  const fanSeries: Series[] = [
    { name: "Reported", values: hist, tone: "s1" },
    { name: "Bear case", values: path(bear), tone: "s5" },
    { name: "Base case", values: path(base), tone: "s4" },
    { name: "Bull case", values: path(bull), tone: "s3" },
  ];
  const fcfSeries: Series[] = [bear, base, bull].map((s, k) => ({
    name: s.label,
    values: s.fcfPath,
    tone: (["s5", "s4", "s3"] as const)[k],
  }));
  const sp5 = salesPath(c, base);
  const src = isNum(d.growth.fcfCagr5)
    ? "the last five years of free cash flow growth"
    : isNum(d.growth.revenueCagr5)
    ? "the last five years of sales growth, since five years of free cash flow are not on record"
    : `sales growth ${overYears(d)}`;
  const cases = ratioRows(
    [bear, base, bull].map((s) => [`${s.label}: ${p(s.growth)} a year for five years`, esc(usd(s.value))]),
  );
  const story: Para[] = [
    {
      lead: "The base case asks the past to repeat.",
      body: `Its ${p(base.growth)} a year comes from ${src}, kept between ${p(-5, 0)} and ${p(15, 0)}.${
        sp5 && isNum(rev)
          ? ` On that path sales would go from ${m(rev)} in ${L} to ${m(sp5[4])} in ${fyT(ly + 5)} (${
            ref("fc-fan")
          }).`
          : ""
      }${
        isNum(d.growth.revenueCagrAll)
          ? ` Sales ${d.growth.revenueCagrAll >= 0 ? "grew" : "shrank"} ${
            p(Math.abs(d.growth.revenueCagrAll))
          } a year ${overYears(d)}.`
          : ""
      }`,
    },
    {
      lead: "The three cases differ only in growth.",
      body: `The bear case grows free cash flow ${p(bear.growth)} a year and the bull case ${
        p(bull.growth)
      }, 4 points either side of the base (${ref("fc-cases")}). By ${
        fyT(ly + dcf.years)
      } that puts yearly free cash flow at ${
        listText([
          m(bear.fcfPath[dcf.years - 1]),
          m(base.fcfPath[dcf.years - 1]),
          m(bull.fcfPath[dcf.years - 1]),
        ])
      } (${ref("fc-fcf")}). Value per share is ${usd0(bear.value)} in the bear case, ${
        usd0(base.value)
      } in the base case and ${
        usd0(bull.value)
      } in the bull case. The discount rate and the long-run rate matter as much as growth (${
        ref("fc-heat")
      }).`,
    },
    {
      lead: "The cases are mechanical.",
      body: "They carry the past forward. They do not predict it, and they are not what the managers expect.",
    },
  ];
  const cards: Card[] = [
    {
      id: "fc-fan",
      title: "Sales: history and three model cases",
      sub:
        `Solid history to the latest year, then the model's cases. Sales grow at the same rate as free cash flow in each case, starting from ${L} sales.`,
      span2: true,
      chart: true,
      html: pair((w) =>
        lines({
          title: "Sales history and model cases",
          labels,
          series: fanSeries,
          unit: "usd",
          width: w,
          labelLast: true,
        })
      ),
      src: `Model growth: bear ${p(bear.growth)}, base ${p(base.growth)}, bull ${
        p(bull.growth)
      } a year for five years`,
      table: tbl(
        "Sales path in the three cases",
        ["Year", "Bear", "Base", "Bull"],
        future.map((
          y,
          k,
        ) => [
          y,
          m(salesPath(c, bear)?.[k] ?? null),
          m(sp5?.[k] ?? null),
          m(salesPath(c, bull)?.[k] ?? null),
        ]),
      ),
    },
    {
      id: "fc-fcf",
      title: `Base case: free cash flow reaches ${m(base.fcfPath[dcf.years - 1])} by ${fyT(ly + dcf.years)}`,
      sub: `Free cash flow in the three cases, starting from the 3-year average of ${
        m(dcf.baseFcf)
      }. A model, not a forecast from management.`,
      chart: true,
      html: lines({
        title: "Free cash flow in the three cases",
        labels: future,
        series: fcfSeries,
        unit: "usd",
        labelLast: true,
        zero: false,
      }),
      src: "Thesis cash-flow model",
      table: tbl(
        "Free cash flow path",
        ["Year", "Bear", "Base", "Bull"],
        future.map((y, k) => [y, m(bear.fcfPath[k]), m(base.fcfPath[k]), m(bull.fcfPath[k])]),
      ),
    },
    {
      id: "fc-cases",
      title: "The three cases",
      sub: `Growth for years 1 to 5, then a straight line to ${p(dcf.terminal)} by year 10. Value per share.`,
      html: cases,
      src: `Discount rate ${p(dcf.wacc)}`,
    },
    heatCard(c),
  ];
  return {
    id: "forecasts",
    chip: "Forecasts",
    src: "Thesis scenarios on SEC figures",
    h2: "What could happen next",
    verdict: {
      lead: `Base case: free cash flow grows ${p(base.growth)} a year for five years, then slows to ${
        p(dcf.terminal)
      } by year ten.`,
      body:
        "These are this report's model numbers, not a forecast from management or analysts. The model keeps the free cash flow margin steady, so sales grow at the same pace.",
    },
    story,
    cards,
    upshot: `The base value of ${usd0(base.value)} rests on ${p(base.growth)} a year growth and a ${
      p(dcf.wacc)
    } discount rate. If growth instead runs at the bear case's ${p(bear.growth)}, the model value is ${
      usd0(bear.value)
    }.`,
  };
}

// ---------------------------------------------------------------- 10 Risks

const STATUS_MARK = { ok: "●", watch: "▲", bad: "■", none: "○" };

export function checksHtml(c: Ctx): string {
  return `<div class="kill">${
    c.d.checks.map((k) => {
      const st = checkStatus(k);
      return `<div class="k"><span>${esc(k.label)}</span><span class="status ${st}">${STATUS_MARK[st]} ${
        c.d.financial && k.key === "fcf_conversion" ? "Not used" : STATUS_TEXT[st]
      }</span><small>${
        esc(
          k.current === null
            ? k.why
            : `In ${c.L}: ${checkNow(k)} against a line of ${checkLine(k)}. ${k.why}`,
        )
      }</small></div>`;
    }).join("")
  }</div>`;
}

const LC = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const LINE_NAME = { revenue_growth: "Sales growth", op_margin: "Operating margin" };

/** "The line for sales growth goes from 9.1% to 2.1%: with FY2025, free cash flow grew 6.1% a year ..." */
const firstUp = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function nextText(line: NextLine): string {
  const name = LINE_NAME[line.key].toLowerCase();
  const reason = line.why.charAt(0).toLowerCase() + line.why.slice(1);
  if (line.now === null) return `For the next year the line for ${name} is ${p(line.next)}: ${reason}`;
  return Math.abs(line.now - line.next) < 0.05
    ? `The line for ${name} stays at ${p(line.next)} for the next year.`
    : `The line for ${name} goes from ${p(line.now)} to ${p(line.next)} for the next year: ${reason}`;
}

export function risks(c: Ctx): Chapter {
  const { d, short: S, L } = c;
  const cn = checkCounts(d);
  const nc = last(d.netCash), fcf = last(d.fcf), debt = last(d.debt), cash = last(d.cash);
  const lead = cn.bad
    ? `${countOfFour(cn.bad, ["is tripped", "are tripped"])}.`
    : cn.none
    ? cn.none === 4
      ? "None of the four tests can be checked."
      : `${countOfFour(cn.pass)}. ${firstUp(listText(unanswered(d)))}.`
    : `All four tests pass on ${L} numbers, and debt is not one of them.`;
  let bs = "";
  if (isNum(nc) && nc >= 0) {
    bs = `${S} has ${m(nc)} more in ${cashName(c)} than it owes.`;
  } else if (isNum(nc) && isNum(fcf) && fcf > 0) {
    bs = `Net debt of ${m(-nc)} equals ${(-nc / fcf).toFixed(1)} years of ${L} free cash flow.`;
  } else if (isNum(nc) && isNum(fcf)) {
    bs = `Net debt is ${m(-nc)}, and free cash flow is not positive to pay it down.`;
  } else if (isNum(nc)) bs = `Net debt is ${m(-nc)}, and free cash flow is not on record for ${L}.`;
  const story: Para[] = [];
  if (d.financial) {
    story.push({
      lead: `What this Deep Dive leaves out for ${A_KIND[d.financial]}.`,
      body: `${leftOutForFinancials(d)} What it owes and how safe that is stands in its own reports.`,
    });
  } else {story.push({
      lead: isNum(nc) && nc >= 0
        ? "Debt is not where this story would break."
        : isNum(nc)
        ? "Debt is a real part of this story."
        : "The balance sheet is only partly on record.",
      body: `${
        isNum(debt) && isNum(cash)
          ? `${S} owed ${m(debt)} at the end of ${L}, against ${m(cash)} of ${cashName(c)}.`
          : "Cash or debt is not on record for the latest year."
      }${
        isNum(fcf) && isNum(debt) && fcf > 0
          ? fcf >= debt
            ? ` One year of free cash flow, ${m(fcf)}, would cover all of the debt.`
            : ` One year of free cash flow, ${m(fcf)}, would cover ${
              (fcf / debt * 100).toFixed(0)
            }% of the debt.`
          : ""
      }`,
    });}
  const short = (k: { label: string }) =>
    k.label.toLowerCase().replace(/^(sales growth|operating margin|free cash flow|share count).*$/, "$1");
  const parts = d.checks.map((k) =>
    k.current === null
      ? `the ${short(k)} test ${
        d.financial && k.key === "fcf_conversion" ? "is not used" : "cannot be checked"
      }`
      : `${short(k)} reads ${checkNow(k)}${k.key === "fcf_conversion" ? " of net profit" : ""} against ${
        checkLine(k)
      }`
  );
  story.push({
    lead: `${d.financial ? "Three" : "Four"} tests say when the story is breaking.`,
    body: `${testsScope(d)} ${
      d.financial ? "" : `They are the same four for every company (${ref("risk-tests")}). `
    }In ${L} ${listText(parts)}${d.financial ? ` (${ref("risk-tests")})` : ""}.`,
  });
  if (d.nextLines.length > 0) {
    story.push({
      lead: "Two of the lines are set anew every year, from the years before it.",
      body: `${
        d.nextLines.some((line) => line.now !== null)
          ? `${
            LC(L)
          } was judged on lines set from the years before it, so a weak year cannot lower its own line.`
          : `${LC(L)} has no line to be judged on.`
      } ${d.nextLines.map(nextText).join(" ")} ${
        d.financial
          ? "The line for the number of shares never moves"
          : "The lines for cash and for the number of shares never move"
      } (${ref("risk-next")}).`,
    });
  }
  const cards: Card[] = [
    {
      id: "risk-tests",
      title: "Warning lines",
      sub: d.financial
        ? `Three tests, and one that is not used for ${A_KIND[d.financial]}`
        : "The same four tests for every company",
      html: checksHtml(c),
      src: `Annual reports to ${L}`,
    },
    ...(d.nextLines.length > 0
      ? [{
        id: "risk-next",
        title: "The lines for next year",
        sub: `Set with ${L}. They judge the next yearly report, not this one.`,
        html: ratioRows(
          d.nextLines.map((line) => [LINE_NAME[line.key], esc(`above ${p(line.next)}`)]),
        ) + d.nextLines.map((line) =>
          `<p class="note">${esc(`${LINE_NAME[line.key]}: ${line.why}`)}</p>`
        ).join(""),
        src: `Annual reports to ${L}`,
      }]
      : []),
  ];
  return {
    id: "risks",
    chip: "Risks",
    src: "Four tests on the company's own figures",
    h2: "What could break the thesis",
    verdict: {
      lead,
      body: d.financial ? testsScope(d) : bs || "Cash and debt are not both on record for the latest year.",
    },
    story,
    cards,
    upshot: tightestSentence(c, true),
  };
}

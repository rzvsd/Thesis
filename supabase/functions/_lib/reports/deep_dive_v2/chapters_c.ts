// Deep Dive 2.0 chapters 11 to 13: Events, Bottom line, Sources. Pure TS (no Deno APIs).

import { GROWTH_MAX, GROWTH_MIN } from "./yardsticks.ts";
import { esc, fmt } from "./format.ts";
import { type FilingRef, isLeftOut } from "./fact_pack.ts";
import { asOfDate, madeOn } from "./adapter.ts";
import {
  addedText,
  behindText,
  bigQuestionInfo,
  type Card,
  type Chapter,
  checkClause,
  checkCounts,
  checkResult,
  type Ctx,
  dateText,
  fyT,
  grew,
  heavyDebt,
  heldText,
  isCarried,
  isNum,
  last,
  leftOutForFinancials,
  listText,
  m,
  moved,
  ofYears,
  p,
  pa,
  type Para,
  payoutText,
  prev,
  pts,
  ratioRows,
  ref,
  runway,
  SAME_PACE,
  testsScope,
  tightest,
  unanswered,
  usd,
  word,
} from "./story.ts";
import { quarterFigures, quarterName, quarterView } from "./chapters_quarter.ts";
import { A_KIND, NOT_FOR_FINANCIALS } from "../../sec/financial.ts";
import type { Check } from "./derive.ts";

// ---------------------------------------------------------------- 11 Events

const ITEMS: Record<string, string> = {
  "1.01": "Material agreement",
  "1.02": "Agreement ended",
  "1.03": "Bankruptcy",
  "1.05": "Cybersecurity incident",
  "2.01": "Acquisition or sale completed",
  "2.02": "Results",
  "2.03": "New debt",
  "2.04": "Debt terms triggered",
  "2.05": "Restructuring or disposal costs",
  "2.06": "Impairment",
  "3.01": "Listing notice",
  "3.02": "Unregistered share sale",
  "3.03": "Change to shareholder rights",
  "4.01": "Auditor change",
  "4.02": "Earlier results no longer reliable",
  "5.01": "Change in control",
  "5.02": "Director or officer change",
  "5.03": "Bylaw or fiscal year change",
  "5.07": "Shareholder votes",
  "7.01": "Regulation FD disclosure",
  "8.01": "Other events",
  "9.01": "Exhibits",
};

const FORMS: Record<string, string> = {
  "10-K": "Annual report",
  "10-K/A": "Annual report, amended",
  "10-Q": "Quarterly report",
  "10-Q/A": "Quarterly report, amended",
  "20-F": "Annual report (foreign filer)",
  "40-F": "Annual report (Canadian filer)",
  "6-K": "Foreign filer report",
  "DEF 14A": "Proxy statement",
};

function itemCodes(f: FilingRef): string[] {
  const raw = typeof f.items === "string" ? f.items : "";
  return raw.split(/[,\s]+/).map((s) => s.trim()).filter((s) => /^\d\.\d\d$/.test(s));
}

function eventTitle(f: FilingRef): string {
  if (/^8-K/.test(f.form)) {
    const main = itemCodes(f).filter((x) => x !== "9.01");
    return main.length ? listText(main.map((x) => ITEMS[x] ?? "Other events")) : "Current report";
  }
  return FORMS[f.form] ?? `${f.form} filing`;
}

function eventNote(f: FilingRef): string {
  const codes = itemCodes(f);
  if (codes.length) return "";
  return f.period_end ? `For the period to ${dateText(f.period_end)}.` : "";
}

export function events(c: Ctx): Chapter {
  const { f, short: S } = c;
  const asOfIso = asOfDate(f);
  const asOf = dateText(asOfIso);
  // Rule 2: only filings in the 12 months to the as-of date, newest first.
  const from = asOfIso && /^\d{4}-\d{2}-\d{2}/.test(asOfIso)
    ? `${Number(asOfIso.slice(0, 4)) - 1}${asOfIso.slice(4, 10)}`
    : null;
  const inYear = f.filings
    .filter((x) => !from || !asOfIso || (x.filing_date <= asOfIso.slice(0, 10) && x.filing_date > from))
    .sort((a, b) => b.filing_date.localeCompare(a.filing_date));
  const list = inYear.slice(0, 24);
  const eightK = inYear.filter((x) => /^8-K/.test(x.form));
  const results = eightK.filter((x) => itemCodes(x).includes("2.02")).length;
  const sixK = inYear.filter((x) => /^6-K/.test(x.form)).length;
  // A foreign company sends the SEC its news on a 6-K, which has no item codes.
  const foreign = eightK.length === 0 && (sixK > 0 || inYear.some((x) => /^(20-F|40-F)/.test(x.form)));
  const periodic = inYear.filter((x) => /^(10-K|10-Q|20-F|40-F)/.test(x.form)).length;
  const tl = list.length
    ? `<div class="tl">${
      list.map((x) => {
        return `<div class="e"><div class="d">${
          esc(dateText(x.filing_date) || "Date not disclosed")
        }</div><div class="t">${esc(eventTitle(x))} <span class="tag">${esc(x.form)}</span></div>${
          eventNote(x) ? `<div class="x">${esc(eventNote(x))}</div>` : ""
        }</div>`;
      }).join("")
    }</div>`
    : `<div class="nodata">Not disclosed</div>`;
  // The SEC's list of filings no longer reaches back to the year of an older Deep Dive.
  const noNews = f.missing.includes("company_news");
  const verdict: Para = {
    lead: `${inYear.length === 1 ? "One filing" : `${inYear.length} filings`} in the 12 months to ${
      asOf || "the filing date"
    }${inYear.length > list.length ? `, the latest ${list.length} shown` : ""}.`,
    body: `${
      periodic === 1
        ? "One periodic report"
        : `${word(periodic).replace(/^./, (x) => x.toUpperCase())} periodic reports`
    }${
      noNews
        ? `. Company news (${
          foreign ? "6-K" : "8-K"
        }) can be missing: the SEC's list no longer reaches back that far`
        : foreign
        ? ` and ${sixK === 1 ? "one other report (6-K)" : `${word(sixK)} other reports (6-K)`}`
        : ` and ${
          eightK.length === 1 ? "one current report (8-K)" : `${word(eightK.length)} current reports (8-K)`
        }${
          results ? `, ${results === 1 ? "one of them" : `${word(results)} of them`} a results release` : ""
        }`
    }.`,
  };
  const counts: string[] = [];
  const byForm = new Map<string, number>();
  for (const x of inYear) byForm.set(x.form, (byForm.get(x.form) ?? 0) + 1);
  for (const [form, n] of byForm) counts.push(`${word(n)} ${form}${n > 1 ? "s" : ""}`);
  const special = [...new Set(eightK.flatMap(itemCodes).filter((x) => x !== "2.02" && x !== "9.01"))];
  const story: Para[] = [{
    lead: "The year in filings, newest first.",
    body: `${S} filed ${listText(counts)} (${ref("ev-list")}).${
      special.length
        ? ` Other news in the year was about: ${
          listText([...new Set(special.map((x) => (ITEMS[x] ?? "other").toLowerCase()))])
        }.`
        : noNews || foreign
        ? ""
        : " No 8-K in the year reported a deal, a new debt issue or a change of officers."
    } The list ends at the filing date, like the rest of the report.`,
  }];
  {
    const tenQ = inYear.filter((x) => /^10-Q/.test(x.form)).map((x) => x.filing_date).sort();
    const tenK = inYear.filter((x) => /^(10-K|20-F|40-F)/.test(x.form)).map((x) => x.filing_date).sort();
    const other = eightK.filter((x) => !itemCodes(x).includes("2.02")).length;
    const bits: string[] = [];
    if (tenK.length && tenQ.length) {
      const k = tenK[tenK.length - 1], q = tenQ.filter((x) => x < k).pop();
      if (q) {
        const days = Math.round((Date.parse(k) - Date.parse(q)) / 86400000);
        if (Number.isFinite(days)) {
          bits.push(`The annual report came ${days} days after the last quarterly report before it.`);
        }
      }
    }
    bits.push(
      noNews
        ? "Company news from that time can be read at the SEC, under the company's name."
        : foreign
        ? "A company from outside the United States sends its news to the SEC on Form 6-K, which has no codes that say what it is about."
        : eightK.length === 0
        ? "There was no 8-K in the year."
        : other === 0
        ? "Every 8-K in the year was a results release or its exhibits."
        : `${
          other === 1 ? "One 8-K" : `${word(other).replace(/^./, (x) => x.toUpperCase())} 8-Ks`
        } in the year ${other === 1 ? "was" : "were"} about something other than results.`,
    );
    story.push({ lead: "The rhythm of the year.", body: bits.join(" ") });
  }
  return {
    id: "events",
    chip: "Events",
    src: "The SEC's list of filings",
    h2: "What happened, in order",
    verdict,
    story,
    cards: [{
      id: "ev-list",
      title: "Filings in the year, newest first",
      sub: "What the company sent to the SEC, with the name of the form",
      html: tl,
      src: "SEC EDGAR",
    }],
    upshot: `${
      f.newerReport
        ? `A new Deep Dive can be made once the numbers of the report of ${
          dateText(f.newerReport)
        } are at the SEC.`
        : "The next yearly or quarterly report starts a new Deep Dive."
    } This one stays as it is, frozen at its filing date.`,
  };
}

// ---------------------------------------------------------------- 12 Bottom line

/** "rose 6.4%" / "fell 12.0%" / "stayed flat". */
const mv = (v: number): string => `${moved(v)}${Math.abs(v) >= 0.05 ? ` ${pa(v)}` : ""}`;

/** The first figure that a comparison needs and does not have, as the reason for it: "the reports give no earnings per
 *  share for fiscal 2025". */
function missingFigure(
  { d, L }: Ctx,
  asked: Array<{ name: string; field: string; values: Array<number | null>; change: number | null }>,
): string {
  if (d.years.length === 0) return "the reports give no yearly numbers";
  const before = fyT(d.latest.fiscal_year - 1);
  if (!d.prior) {
    return d.years.includes(d.latest.fiscal_year - 1)
      ? `the company moved the end of its year, so ${before} and ${L} cannot be compared`
      : `the yearly numbers of ${before} are not on record`;
  }
  const isGone = (x: { values: Array<number | null> }) => !isNum(last(x.values)) || !isNum(prev(d, x.values));
  // No percent can be worked out from zero or from a loss, and that is not a missing figure.
  const isFromZero = (x: { values: Array<number | null> }) => (prev(d, x.values) ?? 1) <= 0;
  const open = asked.filter((x) => !isNum(x.change));
  const one = open.find(isGone) ?? open.find((x) => !isFromZero(x)) ?? open[0];
  if (!one) return "there are too few years to compare";
  const gone = [
    ...(isNum(last(one.values)) ? [] : [{ row: d.latest, year: L }]),
    ...(isNum(prev(d, one.values)) ? [] : [{ row: d.prior, year: before }]),
  ];
  if (gone.length === 0 && isFromZero(one)) {
    return `the company had no ${one.name} in ${before} to compare with`;
  }
  if (gone.length === 0) return `the company counts its ${one.name} in another way since ${before}`;
  const leftOut = gone.find((x) => isLeftOut(x.row, one.field));
  return leftOut
    ? `our number for ${one.name} in ${leftOut.year} differs from the printed report, so we left it out`
    : `the reports give no ${one.name} for ${listText(gone.map((x) => x.year).reverse())}`;
}

/** The answer to the big question, from the same data the question was built from. */
function answer(c: Ctx, kind: ReturnType<typeof bigQuestionInfo>["kind"]): {
  yes: boolean | null;
  lead: string;
  detail: string;
} {
  const { d, short: S, L } = c;
  const g = d.growth;
  const r = g.revenueYoY;
  // "rose 6.4%", or the two amounts where a percent says nothing.
  const went = (a: Array<number | null>, show: (v: number | null) => string) => {
    const now = last(a), before = prev(d, a), v = grew(before, now);
    return v === null ? `went from ${show(before)} to ${show(now)}` : mv(v);
  };
  type Asked = Parameters<typeof missingFigure>[1];
  const unknown = (...asked: Asked) => ({
    yes: null,
    lead: `Not yet known: ${missingFigure(c, asked)}.`,
    detail: "",
  });
  const sales: Asked[number] = { name: "sales", field: "revenue", values: d.revenue, change: r };
  const profit: Asked[number] = {
    name: "net profit",
    field: "net_income",
    values: d.netIncome,
    change: g.netIncomeYoY,
  };
  // A loss the year before gives no percent, and the two amounts still answer the question.
  const outOfLoss = (a: Array<number | null>) => {
    const now = last(a), before = prev(d, a);
    return isNum(now) && isNum(before) && before <= 0 ? now > before : null;
  };
  const fromLoss = (
    yes: boolean,
    name: string,
    a: Array<number | null>,
    show: (v: number | null) => string,
  ) => ({
    yes,
    lead: `${yes ? "Yes" : "Not"} in ${L}: ${name} went from ${show(prev(d, a))} to ${show(last(a))}${
      isNum(r) ? `, while sales ${mv(r)}` : ""
    }.`,
    detail: "",
  });
  if (kind === "loss") {
    const ni = last(d.netIncome) as number, fcf = last(d.fcf);
    const detail = isNum(fcf) && fcf >= 0
      ? `Free cash flow was ${m(fcf)}, so the cash is not running down.`
      : runway(c);
    // The page opens with a newer quarter: "not yet" next to its profit would read as a mistake (Intel, Q3 2026).
    const q = quarterView(c.f), made = q ? quarterFigures(q.now).profit : null;
    if (q && isNum(made) && made > 0) {
      return {
        yes: null,
        lead: `A full year has to show it: ${S} made ${m(made)} in ${quarterName(q.now)}, after ${
          ni < 0 ? `a loss of ${m(-ni)}` : "no profit"
        } in ${L}.`,
        detail: heldText(c).trim(),
      };
    }
    return {
      yes: false,
      lead: ni < 0 ? `Not yet: ${S} lost ${m(-ni)} in ${L}.` : `Not yet: ${S} broke even in ${L}.`,
      detail: [
        d.rareLoss
          ? `It made a profit in ${ofYears(d.rareLoss)} years before.${heldText(c)}`
          : heldText(c).trim(),
        detail,
      ].filter(Boolean).join(" "),
    };
  }
  if (kind === "carried") {
    return {
      yes: null,
      lead: `One year does not tell: net profit ${
        went(d.netIncome, m)
      }, and one-time amounts made much of the rise.`,
      detail: behindText(c, "profit").trim(),
    };
  }
  if (kind === "shrink") {
    if (!isNum(r)) return unknown(sales);
    const omc = d.marginChange1y.op;
    const detail = isNum(omc)
      ? `Operating margin ${moved(omc, "rose", "fell", "held level")}${
        Math.abs(omc) >= 0.05 ? ` by ${pts(omc)}` : ""
      }.`
      : "";
    return r < 0
      ? { yes: false, lead: `Not in ${L}: sales fell ${pa(r)}.`, detail }
      : { yes: true, lead: `Yes in ${L}: sales grew ${pa(r)}.`, detail };
  }
  if (kind === "eps_vs_sales") {
    const e = g.epsYoY;
    const turned = outOfLoss(d.eps);
    // "Faster than sales" needs the sales too; "no" does not.
    if (!isNum(e) && turned !== null && (isNum(r) || !turned)) {
      return fromLoss(turned, "earnings per share", d.eps, usd);
    }
    if (!isNum(e) || !isNum(r)) {
      return unknown(
        { name: "earnings per share", field: "eps_diluted", values: d.eps, change: e },
        sales,
      );
    }
    return e > r
      ? {
        yes: true,
        lead: `Yes in ${L}: earnings per share ${went(d.eps, usd)}, faster than sales, which ${mv(r)}.`,
        detail: "",
      }
      : {
        yes: false,
        lead: `Not in ${L}: earnings per share ${went(d.eps, usd)} while sales ${mv(r)}.`,
        detail: "",
      };
  }
  if (kind === "dilution") {
    const n = g.netIncomeYoY, sh = d.sharesChange1y;
    const turned = outOfLoss(d.netIncome);
    if (!isNum(n) && turned !== null) return fromLoss(turned, "net profit", d.netIncome, m);
    if (!isNum(n) || !isNum(sh)) {
      return unknown(profit, {
        name: "number of shares",
        field: d.latest.shares_diluted === undefined ? "shares_outstanding" : "shares_diluted",
        values: d.shares,
        change: sh,
      });
    }
    return n > sh
      ? {
        yes: true,
        lead: `Yes in ${L}: net profit ${went(d.netIncome, m)}, more than the ${p(sh)} rise in shares.`,
        detail: "",
      }
      : {
        yes: false,
        lead: `Not in ${L}: net profit ${went(d.netIncome, m)}, against a ${p(sh)} rise in shares.`,
        detail: "",
      };
  }
  if (kind === "pace") {
    const pace = g.usual5?.value ?? null;
    const omc = d.marginChange1y.op;
    if (!isNum(r) || !isNum(pace)) return unknown(sales);
    const marginText = isNum(omc)
      ? ` Operating margin ${moved(omc, "rose", "fell", "held level")}${
        Math.abs(omc) >= 0.05 ? ` by ${pts(omc)}` : ""
      }.`
      : "";
    const usual = `${p(pace)} in a usual year of the last ${word(g.usual5!.years)}`;
    if (Math.abs(r - pace) > SAME_PACE) {
      return {
        yes: null,
        lead: `One year does not tell: sales ${mv(r)} in ${L}, against ${usual}.`,
        detail: marginText.trim(),
      };
    }
    if (!isNum(omc) || omc > -3) {
      return { yes: true, lead: `Yes in ${L}: sales ${mv(r)}, against ${usual}.`, detail: marginText.trim() };
    }
    return {
      yes: false,
      lead: `Not in ${L}: sales kept pace, but operating margin fell ${pts(omc)}.`,
      detail: "",
    };
  }
  const n = g.netIncomeYoY;
  const turned = outOfLoss(d.netIncome);
  if (isNum(r) && !isNum(n) && turned !== null) {
    return fromLoss(turned && r > 0, "net profit", d.netIncome, m);
  }
  // The first sales after a year without any: no percent, but the two amounts say it, if they are counted the same way.
  const salesUp = isNum(r) ? r > 0 : outOfLoss(d.alike.revenue);
  const profitUp = isNum(n) ? n > 0 : turned;
  if (salesUp !== null && profitUp !== null && !isNum(r)) {
    return {
      yes: salesUp && profitUp,
      lead: `${salesUp && profitUp ? "Yes" : "Not"} in ${L}: sales ${went(d.revenue, m)} and net profit ${
        went(d.netIncome, m)
      }.`,
      detail: "",
    };
  }
  if (!isNum(r) || !isNum(n)) return unknown(profit, sales);
  return r > 0 && n > 0
    ? { yes: true, lead: `Yes in ${L}: sales ${mv(r)} and net profit ${went(d.netIncome, m)}.`, detail: "" }
    : { yes: false, lead: `Not in ${L}: sales ${mv(r)} and net profit ${went(d.netIncome, m)}.`, detail: "" };
}

/** "Of the four tests in the Risks chapter, three pass and one gives a warning." */
function testsSentence(c: Ctx): string {
  const cn = checkCounts(c.d);
  if (cn.pass === 4) {
    return `All four tests in the Risks chapter pass on ${c.L} numbers. ${testsScope(c.d)}`;
  }
  if (cn.none === 4) {
    return "None of the four tests in the Risks chapter can be checked from these filings.";
  }
  const parts = [
    cn.pass ? `${word(cn.pass)} ${cn.pass === 1 ? "passes" : "pass"}` : "",
    cn.bad ? `${word(cn.bad)} ${cn.bad === 1 ? "gives" : "give"} a warning` : "",
    ...unanswered(c.d).map((part) =>
      c.d.financial || part.includes("not used") ? part : `${part} from these filings`
    ),
  ].filter(Boolean);
  return `Of the four tests in the Risks chapter, ${listText(parts)}.`;
}

/** "a lower tax rate", "higher sales". */
const withArticle = (label: string): string => (/(margin|rate)$/.test(label) ? `a ${label}` : label);

/** How a check reads when it has failed: "Sales growth falls below 4.7%". */
function failText(k: Check): string {
  return k.label.replace(/stays above/, "falls below").replace(
    /rises less than 1% a year/,
    "rises 1% or more a year",
  )
    .replace(/stays near its past level/, "falls well below its past level");
}

export function bottom(c: Ctx): Chapter {
  const { d, short: S, L } = c;
  const cn = checkCounts(d);
  const q = bigQuestionInfo(c);
  const first = answer(c, q.kind);
  // Growth that was bought is no "yes" (Home Depot, 2025). A profit that one-time amounts carried has its own question.
  const isOpen = first.yes === true && isCarried(c, "sales");
  const a = isOpen
    ? {
      yes: null,
      lead: first.lead.replace(/^Yes in [^:]+: /, "One year does not tell: "),
      detail: [first.detail, addedText(c).trim()].filter(Boolean).join(" "),
    }
    : first;
  const t = tightest(d);
  // The test on cash is not asked of a bank.
  const asked = d.checks.filter((k) => !k.notFor);
  const story: Para[] = [];
  const bits: string[] = [];
  if (a.detail) bits.push(a.detail);
  const br = d.epsBridge;
  if (br) {
    const big = br.steps.filter((x) => Math.abs(x.value) >= 0.005)
      .sort((x, y) => Math.abs(y.value) - Math.abs(x.value))[0];
    bits.push(
      `Earnings per share went from ${usd(br.from)} to ${usd(br.to)}${
        big
          ? `, and the largest part of the change came from ${withArticle(big.label.toLowerCase())}, at ${
            fmt(big.value, "usd_ps", { sign: true })
          }`
          : ""
      }.`,
    );
  } else if (isNum(last(d.eps)) && isNum(prev(d, d.eps))) {
    bits.push(`Earnings per share went from ${usd(prev(d, d.eps))} to ${usd(last(d.eps))}.`);
  }
  // For a loss the answer itself names the charge.
  if (bits.length > 0 && !["loss", "carried"].includes(q.kind)) bits.push(behindText(c, "profit").trim());
  if (
    isNum(d.growth.revenueYoY) && (a.yes === null || !["eps_vs_sales", "shrink", "pace"].includes(q.kind))
  ) {
    bits.push(`Sales ${d.growth.revenueYoY >= 0 ? "grew" : "shrank"} ${pa(d.growth.revenueYoY)} in ${L}.`);
  }
  if (isNum(d.sharesChange1y)) {
    bits.push(
      Math.abs(d.sharesChange1y) < 0.05
        ? "The share count was unchanged."
        : `The share count ${d.sharesChange1y < 0 ? "fell" : "rose"} ${pa(d.sharesChange1y)}.`,
    );
  }
  story.push({
    lead: a.yes === true
      ? "The first answer is yes, and the latest year shows how."
      : a.yes === false
      ? `The first answer is no, on ${L} numbers.`
      : isOpen || q.kind === "carried" || (q.kind === "loss" && a.lead.startsWith("A full year")) ||
          (q.kind === "pace" && isNum(d.growth.revenueYoY))
      ? "The next yearly report will tell more."
      : "The first answer needs a figure that is not there.",
    body: bits.join(" ") || "The filings on record are too thin to say more.",
  });
  const cr = d.cashReturn5, nc = last(d.netCash), ncp = prev(d, d.netCash), fcf = last(d.fcf);
  const cost: string[] = [];
  if (isNum(fcf) && fcf <= 0) {
    cost.push(`Free cash flow was ${m(fcf)} in ${L}, so the business used cash rather than made it.`);
  } else if (isNum(cr.ratio) && isNum(cr.fcf)) {
    cost.push(
      `Over five years ${S} made ${m(cr.fcf)} of free cash flow and paid owners ${
        payoutText({ ratio: cr.ratio, without: cr.without })
      }.`,
    );
  }
  if (isNum(nc) && isNum(ncp)) {
    cost.push(
      `${nc >= 0 ? "Net cash" : "Net debt"} ended ${L} at ${m(Math.abs(nc))}, against ${
        ncp >= 0 ? "net cash" : "net debt"
      } of ${m(Math.abs(ncp))} a year earlier.`,
    );
  }
  story.push({
    lead: d.financial ? "Second, what is left out here." : "Second, the cost of keeping it going.",
    body: cost.join(" ") || leftOutForFinancials(d) ||
      "Cash returns and the balance sheet are not fully on record, so the cost cannot be measured.",
  });
  story.push({
    lead: `If the story fails, it will show first in ${word(asked.length)} places.`,
    body:
      `Each test below has a line set from the years before, or one that never moves, and its ${L} reading (${
        ref("wrong")
      }).`,
  });
  const wrong = `<div class="wrong">${
    asked.map((k, i) =>
      `<div><i>${i + 1}</i><span><b>${esc(failText(k))}.</b> ${
        esc(k.current === null ? k.why : `In ${L}: ${checkResult(k).replace(/^./, (x) => x.toLowerCase())}.`)
      }</span></div>`
    ).join("")
  }</div>`;
  const warned = d.checks.filter((k) => k.passes === false);
  const passing = d.checks.filter((k) => k.passes === true);
  const pick = [t, ...passing.filter((k) => k !== t)].filter((k): k is Check => !!k && k.passes === true)
    .slice(0, 2);
  let upshot: string;
  if (warned.length) {
    upshot = `The answer changes only when ${
      warned.length === 1 ? "this warning goes" : "these warnings go"
    } away: ${warned.map(checkClause).join("; ")}.`;
  } else if (pick.length) {
    upshot = `Watch ${pick.length === 1 ? "this" : "these"} next: ${pick.map(checkClause).join("; ")}.`;
  } else upshot = "The answer cannot be checked: the figures for the four tests are not on record.";
  return {
    id: "bottom",
    chip: "Bottom line",
    src: "Draws on every chapter above",
    h2: "The bottom line",
    verdict: {
      lead: a.lead,
      body: `${testsSentence(c)}${
        cn.pass + cn.bad ? ` The tests are repeated below with their ${L} readings.` : ""
      }${cn.pass === 4 && heavyDebt(c) ? ` ${heavyDebt(c)}` : ""}`,
    },
    intro: `<div class="bigq"><span class="k">The big question</span><p>${esc(q.text)}</p></div>`,
    story,
    cards: [{
      id: "wrong",
      title: "What would prove this story wrong",
      sub: `The ${word(asked.length)} warning lines, with the ${L} reading`,
      span2: true,
      html: wrong,
    }],
    upshot,
  };
}

// ---------------------------------------------------------------- 13 Sources

/** Only what is missing in this Deep Dive and there in others. What Thesis never shows is not listed. */
const MISSING_NAMES: Record<string, string> = {
  company_news: "Company news (8-K) from the year before this older period",
  history_before_currency_change:
    "Years reported only in the company's earlier currency (left out, so no series mixes two currencies)",
};

const FIELD_NAMES: Array<[string, string]> = [
  ["revenue", "sales"],
  ["gross_profit", "gross profit"],
  ["operating_income", "operating income"],
  ["pretax_income", "pretax income"],
  ["income_tax", "income tax"],
  ["net_income", "net income"],
  ["eps_diluted", "diluted EPS"],
  ["operating_cash_flow", "operating cash flow"],
  ["capex", "capital spending"],
  ["free_cash_flow", "free cash flow"],
  ["buybacks", "buybacks"],
  ["dividends", "dividends"],
  ["cash", "cash"],
  ["short_term_investments", "short-term investments"],
  ["debt_total", "debt"],
  ["shares_outstanding", "shares outstanding"],
  ["shares_diluted", "diluted shares"],
];

export function sources(c: Ctx): Chapter {
  const { f, d, L } = c;
  const latest = d.latest as unknown as Record<string, unknown>;
  const filled = FIELD_NAMES.filter(([k]) => isNum(latest[k]));
  const isAsked = (k: string) => !d.financial || !(NOT_FOR_FINANCIALS as readonly string[]).includes(k);
  const asked = FIELD_NAMES.filter(([k]) => isAsked(k));
  const empty = asked.filter(([k]) => !isNum(latest[k]));
  const gaps = empty.filter(([k]) => !isLeftOut(d.latest, k)).map(([, n]) => n);
  const out = empty.filter(([k]) => isLeftOut(d.latest, k)).map(([, n]) => n);
  // The company's own page of a general source, so a reader can trace the figures.
  const urlOf = (name: string, otherwise: string) =>
    f.sources.find((x) => x.name.startsWith(name))?.url || otherwise;
  const rows: string[][] = [
    // The two general files have their own lines below. Field names such as net_income are written as words.
    ...f.sources.filter((x) => !x.name.startsWith("SEC EDGAR ")).map((x) => [
      x.name.replaceAll("_", " "),
      x.url || "The company's filings",
      "The figures",
    ]),
    [
      "The company's figures at the SEC",
      urlOf("SEC EDGAR company facts", "https://data.sec.gov/api/xbrl/companyfacts/"),
      d.years.length === 1 ? "One fiscal year" : `${d.years.length} fiscal years`,
    ],
    [
      "The SEC's list of filings",
      urlOf("SEC EDGAR submissions", "https://www.sec.gov/cgi-bin/browse-edgar"),
      f.filings.length === 1 ? "The latest filing" : `${f.filings.length} filings`,
    ],
    ...(f.monthPrices.length || f.reportPrices.length || f.actionPrices?.days.length
      ? [[
        "Share prices in the SEC's files",
        "https://www.sec.gov/data-research/sec-markets-data/fails-deliver-data",
        f.monthPrices.length
          ? f.reportPrices.length ? "One price a month, and those at the reports" : "One price a month"
          : f.reportPrices.length
          ? "The price at the report"
          : "Closing prices before the report",
      ]]
      : []),
  ];
  const seen = new Set<string>();
  const srcRows = rows.filter((r) => (seen.has(r[0]) ? false : (seen.add(r[0]), true)));
  const head = ["Source", "Where", "What is used"];
  const srcTable = `<div class="tbl stack srcs"><table><thead><tr>${
    head.map((h) => `<th scope="col">${esc(h)}</th>`).join("")
  }</tr></thead><tbody>${
    srcRows.map((r) =>
      `<tr>${r.map((v, j) => `<td${j ? ` data-l="${esc(head[j])}"` : ""}>${esc(v)}</td>`).join("")}</tr>`
    ).join("")
  }</tbody></table></div>`;
  const missing = [...new Set(f.missing)].flatMap((k) => MISSING_NAMES[k] ?? []);
  const coverage = `<p class="note">${
    esc(`${filled.length} of the ${asked.length} yearly figures are on record for ${L}.`)
  }${gaps.length ? ` ${esc(`Not reported for ${L}: ${listText(gaps)}.`)}` : ""}${
    out.length
      ? ` ${esc(`Left out for ${L}, because a number differs from the report: ${listText(out)}.`)}`
      : ""
  }</p>${missing.length ? `<ul class="note">${missing.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${
    ratioRows([
      [
        "The company's report came out",
        esc(
          dateText(f.latestFiling?.filingDate ?? f.annual[f.annual.length - 1]?.filing_date) ||
            "Not disclosed",
        ),
      ],
      ["Figures read", esc(dateText(f.retrievedAt) || "Not disclosed")],
      ["Deep Dive made", esc(dateText(madeOn(f)) || "Not disclosed")],
    ])
  }`;
  const method = d.financial
    ? `<p class="note">${esc(leftOutForFinancials(d))}</p><p class="note">${
      esc(
        `The scores for ${
          A_KIND[d.financial]
        }: profitability from operating margin (0% scores 0, 35% scores 10) and growth from sales growth a year over the years on record (${
          p(-5, 0)
        } scores 0, 15% scores 10). Higher is better. The warning lines for sales growth and the operating margin are set from the years before the one they judge.`,
      )
    }</p>`
    : `<p class="note">${
      esc(
        `Scorecard bands are absolute, not ranks: profitability from operating margin (0% scores 0, 35% scores 10), growth from sales growth a year over the years on record (${
          p(-5, 0)
        } scores 0, 15% scores 10), cash against debt from net cash against the free cash flow of a usual year, the middle one of the last three (net debt of four such years scores 0, net cash scores 10). Higher is better. Each score measures one thing only: cash against debt does not say whether the business makes money.`,
      )
    }</p><p class="note">${
      esc(
        `Warning lines: a year is judged on lines set from the years before it. For sales growth the line sits 4 points below the growth of a usual year, the middle one of up to nine before it (kept between ${
          p(GROWTH_MIN, 0)
        } and ${
          p(GROWTH_MAX, 0)
        }), for the operating margin 3 points below a usual year, the middle one of up to five before, and neither goes below zero. The lines for cash behind the profit (80%) and the number of shares (1%) never move.`,
      )
    }</p>`;
  const cards: Card[] = [
    {
      id: "src-table",
      title: "Where the data comes from",
      sub: "The sources of the figures in this Deep Dive",
      span2: true,
      html: srcTable,
    },
    {
      id: "src-coverage",
      title: "Dates and gaps",
      sub: "What a company does not report is never estimated",
      html: coverage,
    },
    {
      id: "src-method",
      title: "How the scores and the tests work",
      sub: c.d.financial ? `The rules for ${A_KIND[c.d.financial]}` : "The same rules for every company",
      html: method,
    },
  ];
  return {
    id: "sources",
    chip: "Sources",
    src: "Every number keeps its source and date",
    h2: "Sources and coverage",
    verdict: {
      lead:
        "Every number in this report comes from SEC filings or is calculated from them by the rules below.",
      body: "",
    },
    story: [],
    cards,
    upshot: null,
  };
}

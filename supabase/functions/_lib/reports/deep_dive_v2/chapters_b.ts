// Deep Dive 2.0 chapters 07 and 10: Price, Risks. Pure TS (no Deno APIs).
// The price part reads only price_at_filing and the reader's typed price (client.ts).

import { esc } from "./format.ts";
import { netCashTurned, netText } from "./chapters_quarter.ts";
import { markedCheck } from "./number_check.ts";
import { A_BUILDER, WHY_NOT_FREE_CASH } from "./judge.ts";
import { A_KIND } from "../../sec/financial.ts";
import type { NextLine } from "./derive.ts";
import {
  canCompare,
  type Card,
  cashName,
  type Chapter,
  checkCounts,
  checkLimit,
  checkStatus,
  countOfFour,
  type Ctx,
  debtYears,
  isNum,
  last,
  leftOutForFinancials,
  listText,
  m,
  p,
  type Para,
  ratioRows,
  ref,
  statusText,
  testsScope,
  tightestSentence,
  unanswered,
  upper,
  usd,
  WHY_LENT,
  word,
} from "./story.ts";

// ---------------------------------------------------------------- 07 The price

/** What a price can be set against: the profit per share, and nothing else (DECISIONS D37). Null without one. */
export function value(c: Ctx): Chapter | null {
  const { L } = c;
  const eps = last(c.d.eps);
  if (c.priceOff || !canCompare(c) || !isNum(eps)) return null;
  const at = c.price === null ? null : `At the ${usd(c.price)} close on ${c.priceDate}`;
  const story: Para[] = [
    at
      ? {
        lead: `${at}, the price is ${c.pt.pe} earnings per share.`,
        body: `Earnings per share were ${usd(eps)} in ${L} (${ref("val-ratios")}).`,
      }
      : {
        lead: "Compare it with a price you choose.",
        body: `Type the price you see at your broker into the box at the top. The card below (${
          ref("val-ratios")
        }) then shows the price to earnings. Nothing you type is stored.`,
      },
    {
      lead: "One unusual year changes this number.",
      body:
        "A large one-time gain makes the profit look high and the price to earnings low, and a one-time cost does the opposite. So look at the profit of the years before too.",
    },
  ];
  return {
    id: "value",
    chip: "Price",
    src: "SEC figures",
    h2: "The price and the profit",
    verdict: {
      lead: "The price to earnings sets the share price against the profit per share.",
      body: "It is how many years of this profit the price equals.",
    },
    story,
    cards: [{
      id: "val-ratios",
      title: "The price against the profit",
      sub: "Recomputed from the price box at the top",
      html: `${
        ratioRows([[
          `Price to earnings, ${L} EPS of ${usd(eps)}`,
          `<span data-dd="pe">${esc(c.pt.pe)}</span>`,
        ]])
      }<p class="note" data-dd-when="noprice"${
        c.price !== null ? " hidden" : ""
      }>Type a price at the top to compare.</p>`,
    }],
    upshot: `One share earned ${usd(eps)} in ${L}.`,
  };
}

// ---------------------------------------------------------------- 10 Risks

const STATUS_MARK = { ok: "●", watch: "▲", bad: "■", none: "○" };

/** The four tests: what happened, and the limit; `brief` leaves the reason, and a test without its numbers, to the
 *  Risks chapter. */
export function checksHtml(c: Ctx, brief = false): string {
  return `<div class="kill">${
    c.d.checks.filter((k) => !brief || k.current !== null).map((k) => {
      const st = checkStatus(k);
      return `<div class="k"><span>${esc(markedCheck(c, k))}</span><span class="status ${st}">${
        STATUS_MARK[st]
      } ${k.notFor ? "Not used" : statusText(k)}</span><small>${
        esc(
          k.current === null
            ? k.why
            : `${checkLimit(k).replace(/^./, (x) => x.toUpperCase())}.${brief ? "" : ` ${k.why}`}`,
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
  const asked = d.checks.filter((k) => !k.notFor).length;
  const nc = last(d.netCash), fcf = last(d.fcf), debt = last(d.debt), cash = last(d.cash);
  const lead = cn.bad
    ? `${countOfFour(cn.bad, ["gives a warning", "give a warning"])}.`
    : cn.none
    ? cn.none === 4
      ? d.checks.some((k) => k.held)
        ? `${firstUp(listText(unanswered(d)))}.`
        : "None of the four tests can be checked."
      : `${countOfFour(cn.pass)}. ${firstUp(listText(unanswered(d)))}.`
    : `All four tests pass on ${L} numbers, and debt is not one of them.`;
  // A quarter after the year can tell the opposite: then both are said, and the newest one leads.
  const turned = netCashTurned(c);
  const debtNow = turned ? turned.net : nc;
  let bs = "";
  if (turned && isNum(nc)) {
    bs = `At the end of ${L} ${S} had ${netText(nc)}, and at the end of ${turned.name} ${
      netText(turned.net)
    }.`;
  } else if (isNum(nc) && nc >= 0) {
    bs = `${S} has ${m(nc)} more in ${cashName(c)} than it owes.`;
  } else if (isNum(nc) && d.builder) {
    bs = `Net debt is ${m(-nc)}. ${WHY_NOT_FREE_CASH[d.builder]}`;
  } else if (isNum(nc) && d.lends) {
    bs = `Net debt is ${m(-nc)}. ${WHY_LENT}`;
  } else if (isNum(nc) && debtYears(d) !== null) {
    bs = `Net debt of ${m(-nc)} equals ${
      debtYears(d)! > 50 ? "more than 50" : debtYears(d)!.toFixed(1)
    } usual years of free cash flow.`;
  } else if (isNum(nc) && isNum(fcf)) {
    bs = `Net debt is ${
      m(-nc)
    }, and in a usual year of the last three no free cash flow was left to pay it down.`;
  } else if (isNum(nc)) bs = `Net debt is ${m(-nc)}.`;
  const story: Para[] = [];
  if (d.financial) {
    story.push({
      lead: `What this Deep Dive leaves out for ${A_KIND[d.financial]}.`,
      body: `${leftOutForFinancials(d)} What it owes and how safe that is stands in its own reports.`,
    });
  } else {story.push({
      // The body starts with the year's end, which tells the opposite: the heading names both (WEX read "It owes
      // more than it has at hand" above $4.9B of debt against $5.2B of cash).
      lead: turned
        ? turned.net >= 0
          ? "It owed more than it had at hand, and now has more cash than debt."
          : "It had more cash than debt, and now owes more than it has at hand."
        : isNum(debtNow) && debtNow >= 0
        ? "It has more cash than debt."
        : isNum(debtNow)
        ? "It owes more than it has at hand."
        : isNum(cash)
        ? "What it has at hand."
        : "What this Deep Dive does not follow.",
      body: `${
        debt === 0 && isNum(cash)
          ? `${S} had no loans or bonds at the end of ${L}, and ${m(cash)} of ${cashName(c)}.`
          : isNum(debt) && isNum(cash)
          ? `${S} owed ${m(debt)} at the end of ${L}, against ${m(cash)} of ${cashName(c)}.`
          : isNum(cash)
          ? `${S} had ${m(cash)} of ${cashName(c)} at the end of ${L}.`
          : `This Deep Dive does not follow the cash and the debt of ${S}.`
      }${
        d.lends && isNum(debtNow) && debtNow < 0
          ? ""
          : !d.builder && isNum(fcf) && isNum(debt) && debt > 0 && fcf > 0
          ? fcf >= debt
            ? ` One year of free cash flow, ${m(fcf)}, would cover all of the debt.`
            : ` One year of free cash flow, ${m(fcf)}, would cover ${
              (fcf / debt * 100).toFixed(0)
            }% of the debt.`
          : ""
      }${turned ? ` At the end of ${turned.name} it had ${netText(turned.net)}.` : ""}`,
    });}
  story.push({
    lead: `${upper(word(asked))} tests with a fixed line each.`,
    body: d.financial || d.builder
      ? `${d.builder ? `${testsScope(d)} ` : ""}They stand in ${ref("risk-tests")}.`
      : `${testsScope(d)} They are the same four for every company (${ref("risk-tests")}).`,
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
      sub: d.financial || d.builder
        ? `${upper(word(asked))} tests, and ${word(4 - asked)} not used for ${
          d.builder ? A_BUILDER[d.builder] : A_KIND[d.financial!]
        }`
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
      body: d.financial
        ? testsScope(d)
        : bs || (isNum(cash)
          ? `${S} had ${m(cash)} of ${cashName(c)} at the end of ${L}.`
          : `This Deep Dive does not follow the cash and the debt of ${S}.`),
    },
    story,
    cards,
    upshot: tightestSentence(c, true),
  };
}

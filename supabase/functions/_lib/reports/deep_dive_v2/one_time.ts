// The one-time events that a company's own reports name, beside the reported figures (DECISIONS D39, D40). The words of a
// report stand here as the report has them; which event counts is decided in judge.ts.
import type { NamedEvent } from "./judge.ts";
import { quarterName, quarterView } from "./chapters_quarter.ts";
import { esc, fmt } from "./format.ts";
import { type Card, type Ctx, fyT, isNum, m, tbl, wholeAmounts } from "./story.ts";

const signed = (v: number | null) => fmt(v, "usd");

const quoteHtml = (one: NamedEvent): string =>
  `<p class="said"><b>${wholeAmounts(esc(`${fyT(one.fiscal_year)}: ${one.what}, ${m(one.amount)}`))}</b><br>${
    esc(`"${one.quote}"`)
  }</p>`;

/** What the report says about a number of this page and the page itself does not, in the report's own words (D40). */
export function besideCard(c: Ctx): Card | null {
  const { beside } = c.f, q = quarterView(c.f);
  if (beside.length === 0) return null;
  const when = { year: c.L, quarter: q ? quarterName(q.now) : "the quarter" };
  return {
    id: "beside",
    title: "What the report says about this",
    sub: "In the company's own words. Read them beside the numbers.",
    span2: true,
    html: beside.map((one) =>
      `<p class="said"><b>${esc(`On ${when[one.from]}`)}</b><br>${wholeAmounts(esc(`"${one.quote}"`))}</p>`
    ).join(""),
    src: "Found in the company's reports by a program.",
  };
}

/** Null when nobody read the reports, or they name nothing large. */
export function eventsCard({ d }: Ctx): Card | null {
  const { cash, margin } = d.events;
  if (cash.length + margin.length === 0) return null;
  const years = d.years.map((year, i) => ({ year, i })).filter(({ year, i }) =>
    isNum(d.fcf[i]) && cash.some((one) => one.fiscal_year === year)
  ).reverse();
  return {
    id: "fin-events",
    title: "One-time amounts the reports name",
    sub: "In the company's own words. The reported figures are not changed.",
    span2: true,
    html: [
      ...(cash.length
        ? ["<h4>In the cash from the business</h4>", ...[...cash].reverse().map(quoteHtml)]
        : []),
      ...(margin.length ? ["<h4>In the operating margin</h4>", ...[...margin].reverse().map(quoteHtml)] : []),
    ].join(""),
    src: "Read in the yearly reports by a program. Each sentence was found again in the report.",
    table: years.length
      ? tbl(
        "Free cash flow with and without them",
        ["Year", "As reported", "Without them"],
        years.map(({ i }) => [d.labels[i], signed(d.fcf[i]), signed(d.fcfWithout[i])]),
      )
      : undefined,
  };
}

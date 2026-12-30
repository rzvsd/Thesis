// The one-time events that a company's own reports name, beside the reported figures (DECISIONS D39, D40). The words of a
// report stand here as the report has them; which event counts is decided in judge.ts.
import type { NamedEvent } from "./judge.ts";
import { esc } from "./format.ts";
import { type Card, type Ctx, fyT, m, wholeAmounts } from "./story.ts";

const quoteHtml = (one: NamedEvent): string =>
  `<p class="said"><b>${wholeAmounts(esc(`${fyT(one.fiscal_year)}: ${one.what}, ${m(one.amount)}`))}</b><br>${
    esc(`"${one.quote}"`)
  }</p>`;

/** Null when nobody read the reports, or they name nothing large. */
export function eventsCard({ d }: Ctx): Card | null {
  const { cash, margin } = d.events;
  if (cash.length + margin.length === 0) return null;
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
  };
}

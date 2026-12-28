// What the page says about the number check (DECISIONS D22): a small "!" after a number we could not confirm, and a
// legend at the end of the page. A report made before the check says nothing of it.

import type { CheckedFigure, PackCheck } from "../../figure_check/types.ts";
import type { ReportFacts } from "./adapter.ts";
import { esc, NOT_DISCLOSED } from "./format.ts";
import type { Check } from "./derive.ts";
import { checkResult, type Ctx, listText, longDateText, m, p, shareText, usd } from "./story.ts";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const PERIOD = /^\d{4}-(FY|Q[1-4])$/;
const SEC_PAGE = /^https:\/\/www\.sec\.gov\/Archives\/[A-Za-z0-9/._-]+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ["same", "worked_out", "different", "not_found", "missing"];

/** The check of a stored pack, only with parts the page can draw. Null when there is none. */
export function readCheck(raw: unknown): PackCheck | null {
  if (!isRec(raw) || !Array.isArray(raw.figures) || !isRec(raw.counts)) return null;
  const counts = raw.counts;
  const count = (key: string) => (typeof counts[key] === "number" ? counts[key] as number : 0);
  const figures = raw.figures.filter((f) =>
    isRec(f) && PERIOD.test(text(f.period)) && /^[a-z_]+$/.test(text(f.field)) &&
    STATUSES.includes(text(f.status))
  ) as CheckedFigure[];
  return {
    version: 1,
    checked_at: text(raw.checked_at),
    done: raw.done === true,
    ...(text(raw.why) ? { why: text(raw.why) } : {}),
    reports: (Array.isArray(raw.reports) ? raw.reports : []).filter(isRec).map((r) => ({
      accession: text(r.accession),
      form: text(r.form),
      filed: text(r.filed),
      period_end: text(r.period_end),
      url: text(r.url),
    })).filter((r) => SEC_PAGE.test(r.url) && DAY.test(r.period_end)),
    figures,
    counts: {
      shown: count("shown"),
      checked: count("checked"),
      worked_out: count("worked_out"),
      left_out: count("left_out"),
    },
  };
}

const NAMES: Record<string, string> = {
  revenue: "sales",
  operating_income: "operating profit",
  pretax_income: "profit before tax",
  net_income: "profit",
  eps_diluted: "profit per share",
  shares_diluted: "average number of shares",
  operating_cash_flow: "cash from operations",
  capex: "spending on equipment and buildings",
  buybacks: "shares bought back",
  stock_comp: "pay in shares",
  debt_total: "debt",
  total_assets: "everything the company owns",
  shares_outstanding: "number of shares",
  short_term_investments: "short-term investments",
  inventory: "unsold goods",
  receivables: "unpaid bills",
};
const nameOf = (field: string) => NAMES[field] ?? field.replace(/_/g, " ");
const NOT_MONEY = new Set(["shares_diluted", "shares_outstanding"]);
const amount = (field: string, v: number) =>
  field === "eps_diluted" ? usd(v) : NOT_MONEY.has(field) ? shareText(v) : m(v);

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const formName = (form: string) =>
  /^10-Q/.test(form) ? "quarterly report" : /^(10-K|20-F|40-F)/.test(form) ? "yearly report" : "report";
/** "2025", "Q2 2026": the company's own years. */
const when = (period: string) =>
  period.endsWith("FY") ? period.slice(0, 4) : `${period.slice(5)} ${period.slice(0, 4)}`;

/** Stands for the mark until the page is ready: the text of cards and tables is escaped on the way. */
const OPEN = "\uE000";
const MARK =
  `<span class="open-mark" role="img" aria-label="not confirmed" title="We could not confirm this number in the company's printed report">!</span>`;
export const drawMarks = (html: string): string => html.replaceAll(OPEN, MARK);
export const hasMarks = (html: string): boolean => html.includes(OPEN);

/** `shown` with a mark when it rests on a number that the check could not find. When nothing was checked there are no
 *  marks: the legend says so for the whole page. */
export function marked(f: ReportFacts, period: string, shown: string, ...fields: string[]): string {
  if (!f.check?.done || shown === NOT_DISCLOSED || shown === "n/a") return shown;
  const isOpen = f.check.figures.some((one) =>
    one.period === period && one.status === "not_found" && fields.includes(one.field)
  );
  return isOpen ? shown + OPEN : shown;
}

/** The same for year `i` of the page. */
export const markedYear = (c: Ctx, i: number, shown: string, ...fields: string[]): string =>
  marked(c.f, `${c.d.years[i]}-FY`, shown, ...fields);

export const CASH_FIELDS = ["cash", "short_term_investments"];
/** The count that the page shows for year `i`. */
export function shareField(c: Ctx, i: number): string {
  const row = c.f.annual.find((one) => one.fiscal_year === c.d.years[i]);
  return row?.shares_outstanding === undefined ? "shares_diluted" : "shares_outstanding";
}

/** What a test found ("Share count fell 2.2%"), with the mark when a figure of the newest year behind it is open. */
export const markedCheck = (c: Ctx, k: Check): string => {
  const at = c.d.years.length - 1;
  const fields = {
    revenue_growth: ["revenue"],
    op_margin: ["revenue", "operating_income"],
    fcf_conversion: ["free_cash_flow", "net_income"],
    share_count: [shareField(c, at)],
  }[k.key];
  return markedYear(c, at, checkResult(k), ...fields);
};

const MARGIN_OF: Record<string, string> = {
  "Gross": "gross_profit",
  "Operating": "operating_income",
  "Net": "net_income",
};
/** The columns of a table of margins: each rests on the sales and on the profit in its name ("Gross margin"). */
export const marginColumns = (c: Ctx, series: Array<{ name: string; values: Array<number | null> }>) =>
  series.map(({ name, values }) => (i: number) =>
    markedYear(c, i, p(values[i]), "revenue", MARGIN_OF[name.split(" ")[0]])
  );

const WHY_NOT: Record<string, string> = {
  sec_refused: "The SEC did not let us open the report.",
  out_of_time: "Opening the report took too long.",
  no_pages: "The SEC has no pages of this report that a program can read.",
};
// More than this many numbers in one sentence nobody reads.
const MOST = 4;

function leftOut(figures: CheckedFigure[]): string {
  const one = ({ field, period, ours, printed }: CheckedFigure) =>
    `${nameOf(field)} ${when(period)}${
      typeof ours === "number" && typeof printed === "number"
        ? ` (${amount(field, ours)} in our data, ${amount(field, printed)} in the report)`
        : ""
    }`;
  const more = figures.length - MOST;
  const list = figures.slice(0, MOST).map(one).concat(more > 0 ? [plural(more, "other number")] : []);
  const why = figures.some((x) => x.why)
    ? "the report or our own sums do not agree"
    : "the report prints another amount";
  return `Left out, because ${why}: ${listText(list)}.`;
}

/** At the end of the page: what the mark means, how many numbers were checked, and against which reports. */
export function numberCheckLegend(f: ReportFacts, isMarked: boolean): string {
  const { check } = f;
  if (!check) return "";
  const { shown, checked, worked_out: sums } = check.counts;
  const lines: string[] = [];
  if (check.done) {
    if (isMarked) {
      lines.push(`${MARK} = we could not confirm this number in the company's printed report.`);
    }
    const links = check.reports.map((r) =>
      `<a href="${esc(r.url)}" rel="noopener">${
        esc(`${formName(r.form)} to ${longDateText(r.period_end)}`)
      }</a>`
    );
    lines.push(
      `<b>${checked} of ${plural(shown, "number")} checked against the printed report</b>${
        links.length ? `: ${links.join(", ")}` : ""
      }.${
        sums > 0
          ? ` ${sums} of them ${
            sums === 1 ? "is" : "are"
          } worked out from printed amounts, such as a fourth quarter: the year minus nine months.`
          : ""
      }`,
    );
  } else {
    lines.push(
      `<b>The numbers in this Deep Dive were not checked against the company's printed report.</b> ${
        esc(
          `${
            WHY_NOT[check.why ?? ""] ?? "We could not open the report."
          } They come from the data file that the SEC keeps of the company's reports, which is right most of the time, but not always.`,
        )
      }`,
    );
  }
  const different = check.figures.filter((one) => one.status === "different");
  if (different.length) lines.push(esc(leftOut(different)));
  return `<section class="checked" aria-label="How the numbers were checked">${
    lines.map((line) => `<p>${line}</p>`).join("")
  }</section>`;
}

// Reads the statement pages the SEC renders for a filing (R2.htm, R4.htm ...) and finds a figure on them the way a
// person does: by the words printed beside it and by the statement it stands on. The tag of the row is only kept to
// say which one the company used; it is never used to find the row, or the check would repeat our own choice.

export type Statement = "income" | "balance" | "cash";

export interface Column {
  end: string;
  months: number | null; // null: a day, not a period
}

export interface Row {
  label: string;
  // The tag of the line, "us-gaap:Revenues". Empty: not given.
  tag: string;
  // One per column. null: nothing printed there.
  values: (number | null)[];
  // The smallest printed step of each value: 0.01 for "4.90", 1 for "215,938".
  steps: number[];
  // The line is about a part of the company (a segment, a product), not the whole.
  part: boolean;
}

export interface Page {
  title: string;
  // What one printed unit of money stands for: 1,000,000 on a page "in Millions".
  unit: number;
  shareUnit: number;
  columns: Column[];
  rows: Row[];
  // Lines with another number of cells than the page has columns, and the first of them.
  skipped: number;
  example: string;
}

const MONTHS = "JanFebMarAprMayJunJulAugSepOctNovDec";
const UNITS: Record<string, number> = {
  Thousands: 1e3,
  Millions: 1e6,
  Billions: 1e9,
};

const unitIn = (words: string) => UNITS[/ in (Thousands|Millions|Billions)/i.exec(words)?.[1] ?? ""] ?? 1;

function text(html: string): string {
  return html.replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(
      /&#x([0-9a-f]+);/gi,
      (_, n) => String.fromCodePoint(parseInt(n, 16)),
    )
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/\s+/g, " ").trim();
}

export function dayOf(printed: string): string | null {
  const m = /([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (\d{4})/.exec(printed);
  const month = m ? MONTHS.indexOf(m[1]) / 3 + 1 : 0;
  return m && month >= 1 ? `${m[3]}-${String(month).padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

// "$ (1,234)" is -1234. null: not a number.
export function numberOf(printed: string): number | null {
  if (printed.startsWith("[")) return null; // a footnote mark
  const plain = printed.replace(/[^\d.,()\-]/g, "").replace(/,/g, "");
  const m = /^(\(|-)?(\d+(?:\.\d+)?|\.\d+)\)?$/.exec(plain);
  return m ? (m[1] ? -1 : 1) * Number(m[2]) : null;
}

const span = (attributes: string) => Number(/colspan="(\d+)"/.exec(attributes)?.[1] ?? 1);

export function parsePage(html: string): Page | null {
  const table = /<table[^>]*class="report"[\s\S]*?<\/table>/.exec(html)?.[0];
  if (!table) return null;
  const trs = [...table.matchAll(/<tr([^>]*)>([\s\S]*?)<\/tr>/g)];
  const title = text(
    /<th[^>]*class="tl"[^>]*>([\s\S]*?)<\/th>/.exec(table)?.[1] ?? "",
  );

  // The first header line can say how long the periods are, the last one gives the days.
  const months: (number | null)[] = [];
  const columns: Column[] = [];
  for (const [, , tr] of trs) {
    if (!/<th/.test(tr)) continue;
    const heads = [...tr.matchAll(/<th([^>]*)>([\s\S]*?)<\/th>/g)].filter((h) => !/class="tl"/.test(h[1]));
    let at = 0;
    for (const [, attributes, inner] of heads) {
      const words = text(inner);
      const length = /(\d+) Months? Ended/.exec(words);
      const day = dayOf(words);
      if (length) {
        for (let i = 0; i < span(attributes); i++) {
          months.push(Number(length[1]));
        }
      }
      if (day) columns.push({ end: day, months: months[at] ?? null });
      at += span(attributes);
    }
  }

  const rows: Row[] = [];
  let part = false;
  let skipped = 0;
  let example = "";
  for (const [, attributes, tr] of trs) {
    const cells = [...tr.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)];
    if (cells.length === 0) continue;
    const label = text(cells[0][2]);
    if (/class="rh"/.test(attributes) || /\[Member\]$/.test(label)) {
      part = true;
      continue;
    }
    // Footnote marks and a lone currency sign stand in cells of their own on some pages.
    const values = cells.slice(1)
      .filter((c) =>
        !/class="(fn|th)"/.test(c[1]) &&
        !/^(\[[\w, ]+\],?\s*)+$|^[^\d\s\w]$/.test(text(c[2]))
      );
    // Another number of cells than columns: we cannot say which is which, so the line counts as not read.
    if (values.length !== columns.length) {
      if (!skipped++) example = tr.replace(/\s+/g, " ").slice(0, 900);
      continue;
    }
    rows.push({
      label,
      tag: (/defref_([\w-]+?)_(\w+)/.exec(cells[0][2])?.slice(1, 3) ?? []).join(
        ":",
      ),
      values: values.map((c) => numberOf(text(c[2]))),
      steps: values.map((c) => 10 ** -(/\.(\d+)/.exec(text(c[2]))?.[1].length ?? 0)),
      part,
    });
  }
  return {
    title,
    unit: unitIn(title.replace(/shares in \w+/i, "")),
    shareUnit: unitIn(/shares in \w+/i.exec(title)?.[0] ?? ""),
    columns,
    rows,
    skipped,
    example,
  };
}

// Which statement a page is, from its name. null: none of the three.
export function statementOf(title: string): Statement | null {
  if (/parenthetical|details|narrative|policies|tables/i.test(title)) {
    return null;
  }
  if (/cash flow/i.test(title)) return "cash";
  if (/balance sheet|financial (condition|position)/i.test(title)) {
    return "balance";
  }
  if (/changes in|stockholders|shareholders|shareowners/i.test(title)) {
    return null;
  }
  if (
    /comprehensive/i.test(title) &&
    !/(operations|income|earnings|loss) and (other )?comprehensive/i.test(title)
  ) {
    return null;
  }
  return /income|operations|earnings|profit (or|and) loss/i.test(title) ? "income" : null;
}

interface Rule {
  on: Statement[];
  // In order: the first that finds a line wins, and of its lines the first with a number.
  labels: RegExp[];
  not?: RegExp;
  // The report prints a payment as a negative number.
  paid?: boolean;
  shares?: boolean;
  perShare?: boolean;
}

const MINORITY = /noncontrolling|non-controlling|minority/i;

export const RULES: Record<string, Rule> = {
  revenue: {
    on: ["income"],
    labels: [
      /^total (net )?(operating )?(revenues?|sales)\b(?!.*(cost|expense))/i,
      /^(total )?(net )?(sales and revenues?|revenues? and other income)/i,
      /^(consolidated )?(net )?(operating )?(revenues?|sales|turnover)( \(.*\))?(, net.*)?$/i,
      /^(net )?(operating )?(revenues?|sales)\b/i,
    ],
    not: /cost|marketing|other revenue|expense(?! net| \)|\))/i,
  },
  gross_profit: {
    on: ["income"],
    labels: [/^(total )?gross (profit|margin|loss)/i],
    not: /%|percent/i,
  },
  operating_income: {
    on: ["income"],
    labels: [
      /^(total )?(consolidated )?operating (income|profit|earnings|loss|\(loss\))/i,
      /^(income|profit|earnings|loss|\(loss\))( ?\(loss\)| ?\/ ?\(loss\)| income)? from operations/i,
    ],
    not: /before|per share/i,
  },
  pretax_income: {
    on: ["income"],
    labels: [
      /(before|excluding) (the )?(provision |benefit |\(benefit\) |for |from |\(.*?\) ?)*(income )?tax/i,
    ],
  },
  income_tax: {
    on: ["income"],
    labels: [
      /^(total )?(provision|benefit|\(?provision\)?|\(?benefit\)?).*(income )?tax/i,
      /^(total )?(income )?tax(es)?\b(?!.*(before|payable))/i,
      /income tax (expense|provision|benefit)/i,
    ],
    not: /before|other than|exempt/i,
  },
  net_income: {
    on: ["income"],
    labels: [
      /(net )?(income|earnings|profit|loss).*(attributable|attributed) to (?!.*(noncontrolling|non-controlling|minority|preferred))/i,
      /^(consolidated )?net (income|earnings|profit|loss|\(loss\))/i,
      /^profit (for the (year|period)|after tax)/i,
    ],
    not: /per (common |ordinary )?share|before|per ads|basic|diluted|equity method|percent|%/i,
  },
  eps_diluted: {
    on: ["income"],
    labels: [
      /diluted.*per (share|ads|ordinary)|per (share|ads|ordinary).*dilut/i,
      /^(-|–|—)? ?diluted/i,
    ],
    not: /shares\)|weighted|average|outstanding|continuing|discontinued|applicable to|attributable to/i,
    perShare: true,
  },
  shares_diluted: {
    on: ["income"],
    labels: [
      /diluted.*\(in shares\)/i,
      /(weighted|average|outstanding).*dilut|dilut.*(weighted|average|outstanding)/i,
    ],
    not: /per share|effect/i,
    shares: true,
  },
  operating_cash_flow: {
    on: ["cash"],
    labels: [
      /(cash|flows?).*(operating activities|operations)/i,
    ],
    not: /adjust|discontinued|reconcil|changes|other operating|^cash flows from/i,
  },
  capex: {
    on: ["cash"],
    labels: [
      /^(cash )?(payments|purchases?|additions|acquisitions?|expenditures|investments?|capital expenditures)\b.*(property|plant|equipment|fixed assets|productive assets)/i,
      /capital (expenditures?|spending|investment)/i,
    ],
    not: /accru|liabilit|non-?cash|unpaid|included in|proceeds|equipment on operating leases|not yet paid/i,
    paid: true,
  },
  buybacks: {
    on: ["cash"],
    labels: [
      /(repurchases?|purchases?|buybacks?|reacquired).*(common stock|ordinary shares|treasury|shares|stock)/i,
      /treasury stock/i,
    ],
    not: /tax|withh|proceeds|issu|preferred|excise|accru|plan\b|treasury bills|trust/i,
    paid: true,
  },
  dividends: {
    on: ["cash"],
    labels: [/dividends?/i],
    not:
      /received|noncontrolling|non-controlling|accru|declared|not yet|equity (method|\(income)|net of dividends|reinvest|income|from (affil|subsid)|preferred/i,
    paid: true,
  },
  stock_comp: {
    on: ["cash"],
    labels: [
      /(stock|share|equity).{0,3}based (compensation|payment|award)/i,
      /(stock|share) compensation/i,
    ],
    not: /tax|excess|treasury|issued/i,
  },
  cash: {
    on: ["balance"],
    labels: [
      /^(total )?cash and (cash )?equivalents(?!.*restricted)/i,
      /^cash\b/i,
    ],
    not: /segregated|collateral/i,
  },
  short_term_investments: {
    on: ["balance"],
    labels: [
      /^(short-term|current|temporary) (investments|marketable|financial)/i,
      /^marketable (debt |equity )?securities/i,
    ],
    not: /non-?current|long-term/i,
  },
  equity: {
    on: ["balance"],
    labels: [
      /^total .*(stockholders|shareholders|shareowners|owners|parent).*(equity|deficit|deficiency)(?!.*liabilities)/i,
      /^(stockholders|shareholders).*(equity|deficit)/i,
      /^equity attributable/i,
      /^total (common )?(equity|deficit)/i,
    ],
    not: /liabilities|before|and (noncontrolling|equity)|attributable to non/i,
  },
  total_assets: { on: ["balance"], labels: [/^total assets/i, /^assets$/i] },
};

export interface Found {
  value: number;
  label: string;
  tag: string;
  // What half of the last printed digit is measured in.
  digit: number;
  // How many printed lines were added up.
  lines: number;
  leases: boolean;
}

// The column for a period: the day can be off by a few days (a report dates a 52-week year to the month's end).
function columnFor(page: Page, end: string, months: number | null): number {
  return page.columns.findIndex((c) =>
    Math.abs(Date.parse(c.end) - Date.parse(end)) <= 6 * 86_400_000 &&
    (c.months === null || months === null || Math.abs(c.months - months) <= 1)
  );
}

export function findFigure(
  pages: Page[],
  figure: string,
  end: string,
  months: number,
): Found | null {
  const rule = RULES[figure];
  if (!rule) return null;
  for (const on of rule.on) {
    for (const page of pages.filter((p) => statementOf(p.title) === on)) {
      const at = columnFor(page, end, on === "balance" ? null : months);
      if (at < 0) continue;
      const rows = page.rows.filter((r) => !r.part && r.values[at] !== null && !rule.not?.test(r.label));
      for (const label of rule.labels) {
        // Profit after the part that belongs to others, when the report prints it, is the company's own.
        const row = rows.find((r) =>
          label.test(r.label) &&
          !(figure === "net_income" && MINORITY.test(r.label))
        );
        if (!row) continue;
        const unit = rule.shares ? page.shareUnit : rule.perShare ? 1 : page.unit;
        const value = row.values[at]! * unit;
        return {
          value: rule.paid ? Math.abs(value) : value,
          label: row.label,
          tag: row.tag,
          digit: row.steps[at] * unit,
          lines: 1,
          leases: false,
        };
      }
      // "Diluted" twice: first the profit per share, then the number of shares.
      const twice = rows.filter((r) => /^diluted$/i.test(r.label));
      if (rule.shares && twice.length > 1) {
        const row = twice[twice.length - 1];
        return {
          value: row.values[at]! * page.shareUnit,
          label: row.label,
          tag: row.tag,
          digit: row.steps[at] * page.shareUnit,
          lines: 1,
          leases: false,
        };
      }
    }
  }
  return null;
}

const DEBT =
  /\b(debt|borrowings?|commercial paper|loans payable|loans and notes payable|notes and loans payable|notes payable|senior notes|convertible (senior )?notes|term loans?|bonds|mortgages)\b/i;
const NOT_DEBT =
  /accounts|receivable|securities|deferred|total (current )?liabilities|issuance|allowance|held|parenthetical/i;

// All debt lines of the balance sheet together. A printed total of them is used by itself.
export function findDebt(pages: Page[], end: string): Found | null {
  for (const page of pages.filter((p) => statementOf(p.title) === "balance")) {
    const at = columnFor(page, end, null);
    if (at < 0) continue;
    const below = page.rows.findIndex((r) => /^total assets/i.test(r.label));
    const lines = page.rows.slice(below + 1)
      .filter((r) =>
        !r.part && r.values[at] !== null && DEBT.test(r.label) &&
        !NOT_DEBT.test(r.label)
      );
    if (lines.length === 0) continue;
    const totals = lines.filter((r) => /^total/i.test(r.label));
    const used = totals.length > 0 ? totals : lines;
    return {
      value: used.reduce((sum, r) => sum + r.values[at]!, 0) * page.unit,
      label: used.map((r) => r.label).join(" + "),
      tag: used.map((r) => r.tag).join(" + "),
      digit: Math.max(...used.map((r) => r.steps[at])) * page.unit,
      lines: used.length,
      leases: used.some((r) => /lease/i.test(r.label) || /Lease/.test(r.tag)),
    };
  }
  return null;
}

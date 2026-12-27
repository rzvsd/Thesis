// Reads the statement pages the SEC renders for a filing (R2.htm, R4.htm ...), as printed. Used by the Deep Dive run
// (Node), by the server and by jobs/accuracy (Deno): one copy, no imports.

export type Statement = "income" | "balance" | "cash" | "cover";

export interface Column {
  end: string;
  months: number | null; // null: a day, not a period
  // "USD", when the page prints more than one currency.
  currency: string | null;
  // About a part of the company: a subsidiary, a class of shares.
  part: boolean;
}

export interface Row {
  label: string;
  // The last line above without any number: "Net income attributable to:" over "Shareholders of the parent".
  under: string;
  // The tag of the line, "us-gaap:Revenues". Only told to people, never used to find a line: that would repeat the
  // choice this check is about.
  tag: string;
  // One per column. null: nothing printed there.
  values: (number | null)[];
  // The smallest printed step of each value: 0.01 for "4.90", 1 for "215,938".
  steps: number[];
  // The line is about a part of the company (a segment, a product), not the whole.
  part: boolean;
  // Another number of cells than the page has columns: we cannot say which is which.
  unread: boolean;
}

export interface Page {
  name: string;
  title: string;
  // What one printed unit of money stands for: 1,000,000 on a page "in Millions". 0: more than one, not readable.
  unit: number;
  shareUnit: number;
  currency: string | null;
  columns: Column[];
  rows: Row[];
  skipped: number;
  example: string;
}

const MONTHS = "JanFebMarAprMayJunJulAugSepOctNovDec";
const UNITS: Record<string, number> = { thousands: 1e3, millions: 1e6, billions: 1e9 };
const SHARES_IN = /share(?:s| data) in (thousands|millions|billions)/i;

function moneyUnit(title: string): number {
  const words = title.replace(new RegExp(SHARES_IN, "gi"), "");
  const units = new Set(
    [...words.matchAll(/ in (thousands|millions|billions)/gi)].map((m) => m[1]!.toLowerCase()),
  );
  return units.size > 1 ? 0 : UNITS[[...units][0] ?? ""] ?? 1;
}

function text(html: string): string {
  return html.replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/\s+/g, " ").trim();
}

export function dayOf(printed: string): string | null {
  const m = /([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (\d{4})/.exec(printed);
  const month = m ? MONTHS.indexOf(m[1]!) / 3 + 1 : 0;
  return m && month >= 1 ? `${m[3]}-${String(month).padStart(2, "0")}-${m[2]!.padStart(2, "0")}` : null;
}

// "$ (1,234)" is -1234. null: not a number.
export function numberOf(printed: string): number | null {
  if (printed.startsWith("[")) return null; // a footnote mark
  const plain = printed.replace(/[^\d.,()\-]/g, "").replace(/,/g, "");
  const m = /^(\(|-)?(\d+(?:\.\d+)?|\.\d+)\)?$/.exec(plain);
  return m ? (m[1] ? -1 : 1) * Number(m[2]) : null;
}

const span = (attributes: string) => Number(/colspan="(\d+)"/.exec(attributes)?.[1] ?? 1);
// "USD ($)", "CHF (SFr)"; not "NET (LOSS)".
const currencyIn = (words: string) => /\b([A-Z]{3}) \((?![A-Z]{3,}\))[^\s)]{1,4}\)/.exec(words)?.[1] ?? null;

export function parsePage(html: string, name = ""): Page | null {
  const table = /<table[^>]*class="report"[\s\S]*?<\/table>/.exec(html)?.[0];
  if (!table) return null;
  const trs = [...table.matchAll(/<tr([^>]*)>([\s\S]*?)<\/tr>/g)];
  const title = text(/<th[^>]*class="tl"[^>]*>([\s\S]*?)<\/th>/.exec(table)?.[1] ?? "");

  // The first header line can say how long the periods are, the last one gives the days.
  const months: (number | null)[] = [];
  const columns: Column[] = [];
  for (const [, , tr] of trs) {
    if (!/<th/.test(tr!)) continue;
    const heads = [...tr!.matchAll(/<th([^>]*)>([\s\S]*?)<\/th>/g)].filter((h) => !/class="tl"/.test(h[1]!));
    let at = 0;
    for (const [, attributes, inner] of heads) {
      const words = text(inner!);
      const length = /(\d+) Months? Ended/.exec(words);
      const day = dayOf(words);
      if (length) {
        for (let i = 0; i < span(attributes!); i++) months.push(Number(length[1]));
      }
      if (day) {
        columns.push({
          end: day,
          months: months[at] ?? null,
          currency: currencyIn(words),
          part: /\[Member\]/i.test(words),
        });
      }
      at += span(attributes!);
    }
  }

  const rows: Row[] = [];
  let part = false;
  let isPercent = false;
  let under = "";
  let skipped = 0;
  let example = "";
  for (const [, attributes, tr] of trs) {
    const cells = [...tr!.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)];
    if (cells.length === 0) continue;
    const label = text(cells[0]![2]!);
    // An empty line over the whole width: the footnotes stand below it.
    if (!label && /colspan/.test(cells[0]![1]!)) break;
    if (/class="rh"/.test(attributes!) || /\[Member\]$/.test(label)) {
      part = true;
      continue;
    }
    // Footnote marks and a lone currency sign stand in cells of their own on some pages.
    const cellTexts = cells.slice(1)
      .filter((c) => !/class="(fn|th)"/.test(c[1]!))
      .map((c) => text(c[2]!))
      .filter((words) => !/^(\[[\w, ]+\],?\s*)+$|^[^\d\s\w]$/.test(words));
    const unread = cellTexts.length !== columns.length;
    if (unread && !skipped++) example = tr!.replace(/\s+/g, " ").slice(0, 900);
    const printed = unread ? columns.map(() => "") : cellTexts;
    const values = printed.map(numberOf);
    rows.push({
      label,
      under,
      tag: (/defref_([\w-]+?)_(\w+)/.exec(cells[0]![2]!)?.slice(1, 3) ?? []).join(":"),
      values,
      steps: printed.map((words) => 10 ** -((/\.(\d+)/.exec(words)?.[1] ?? "").length)),
      part: part || isPercent,
      unread,
    });
    if (!unread && values.every((value) => value === null)) {
      under = label;
      // Lowe's prints its whole statement a second time, as parts of a hundred.
      if (/\(percentages?\)|^percent(age)? of/i.test(label)) isPercent = true;
    }
  }
  return {
    name: name || title,
    title,
    unit: moneyUnit(title),
    shareUnit: UNITS[SHARES_IN.exec(title)?.[1]?.toLowerCase() ?? ""] ?? 1,
    currency: currencyIn(title),
    columns,
    rows,
    skipped,
    example,
  };
}

export interface Listed {
  name: string;
  file: string;
  number: number;
  // The SEC says it is one of the statements, not a note. null: it does not say.
  isStatement: boolean | null;
}

// FilingSummary.xml names every page of the filing. Pages from before 2011 have no HTML and cannot be read.
export function pageList(summary: string): Listed[] {
  return [...summary.matchAll(/<Report[ >]([\s\S]*?)<\/Report>/g)].flatMap(([, report]) => {
    const name = text(/<ShortName>([\s\S]*?)<\/ShortName>/.exec(report!)?.[1] ?? "");
    const long = text(/<LongName>([\s\S]*?)<\/LongName>/.exec(report!)?.[1] ?? "");
    const file = /<HtmlFileName>(R\d+\.htm)<\/HtmlFileName>/.exec(report!)?.[1];
    if (!file) return [];
    const kind = /^\S+ - (\w+) - /.exec(long)?.[1];
    return [{
      name,
      file,
      number: Number(file.slice(1, -4)),
      isStatement: kind ? kind === "Statement" : null,
    }];
  });
}

// Which statement a page is, from its name. null: none of the three.
export function statementOf(name: string): Statement | null {
  if (/^cover|document and entity|entity information/i.test(name)) return "cover";
  if (
    /parenthetical|details|narrative|policies|tables|components of|schedule|parent company|per (common )?share/i
      .test(name)
  ) {
    return null;
  }
  if (/cash ?flow/i.test(name)) return "cash";
  if (/balance sheet|(financial|statements? of) (condition|position)|assets and liabilities/i.test(name)) {
    return "balance";
  }
  if (
    /changes in|(stock|share)(holders|owners)|(statements?|consolidated) of equity|partners. capital/i.test(
      name,
    )
  ) {
    return null;
  }
  if (/income tax|nature of|interest income|other income|discontinued operations|segment/i.test(name)) {
    return null;
  }
  // "Statement of comprehensive income" alone starts below net income, "... and comprehensive income" does not.
  if (
    /comprehensive/i.test(name) &&
    !/(operations|income|earnings|loss|\(loss\)|profit).*\b(and|,).*comprehensive/i.test(name)
  ) {
    return null;
  }
  return /income|operations|earnings|profit (or|and) loss|of profit/i.test(name) ? "income" : null;
}

// The pages of a report worth reading: the first of each statement. A company with subsidiaries that report beside it
// prints theirs after its own. "Comprehensive income" counts as the income statement when there is no other.
export function statementsIn(list: Listed[]): Array<Listed & { on: Statement }> {
  const first = list.filter((page) => page.number <= 16 && page.isStatement !== false);
  const out: Array<Listed & { on: Statement }> = [];
  const cover = list.find((page) => page.number <= 3 && statementOf(page.name) === "cover");
  if (cover) out.push({ ...cover, on: "cover" });
  for (const on of ["income", "balance", "cash"] as const) {
    const page = first.find((one) => statementOf(one.name) === on) ??
      (on === "income"
        ? first.find((one) =>
          /comprehensive (income|loss|earnings)/i.test(one.name) && !/parenthetical/i.test(one.name)
        )
        : undefined);
    if (page) out.push({ ...page, on });
  }
  return out;
}

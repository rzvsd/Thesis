// Pages in the shape the SEC renders them (R2.htm ...), cut to the lines a test needs. The amounts are from the
// companies' own reports.
import { type Page, parsePage } from "./page.ts";
import type { Pages } from "./find.ts";

const MONTHS = "Jan. Feb. Mar. Apr. May Jun. Jul. Aug. Sep. Oct. Nov. Dec.".split(" ");
const dayText = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(8)}, ${day.slice(0, 4)}`;

// "2025-12-31/12" is twelve months, "2025-12-31" is a day. A line is "label | value | value"; "> Name" starts the lines
// of a part of the company, and a line without values is a heading.
export function pageHtml(title: string, columns: string, lines: string): string {
  const heads = columns.trim().split(/\s+/).map((one) => one.split("/"));
  const months = heads.filter(([, length]) => length)
    .map(([, length]) => `<th class="th" colspan="1">${length} Months Ended</th>`);
  const days = heads.map(([day, , currency]) =>
    `<th class="th"><div>${dayText(day!)}</div>${currency ? `<div>${currency} ($)</div>` : ""}</th>`
  );
  const rows = lines.trim().split("\n").map((line) => {
    const [label, ...values] = line.split("|").map((part) => part.trim());
    if (label!.startsWith(">")) {
      return `<tr class="rh"><td class="pl"><strong>${label!.slice(1).trim()} [Member]</strong></td></tr>`;
    }
    const cells = heads.map((_, k) =>
      values[k] ? `<td class="nump">${values[k]}<span></span></td>` : `<td class="text">&#160;</td>`
    );
    return `<tr class="re"><td class="pl"><a onclick="Show.showAR( this, 'defref_us-gaap_Tag', window );">${label}</a></td>${
      cells.join("")
    }</tr>`;
  });
  return `<table class="report"><tr><th class="tl" colspan="1" rowspan="2"><strong>${title}</strong></th>${
    months.join("")
  }</tr><tr>${days.join("")}</tr>${rows.join("")}</table>`;
}

export const page = (title: string, columns: string, lines: string): Page =>
  parsePage(pageHtml(title, columns, lines))!;

export const income = (
  columns: string,
  lines: string,
  title = "Statements of Income - USD ($) $ in Millions",
): Pages => ({
  income: page(title, columns, lines),
});
export const balance = (columns: string, lines: string): Pages => ({
  balance: page("Balance Sheets - USD ($) $ in Millions", columns, lines),
});
export const cash = (
  columns: string,
  lines: string,
  title = "Cash Flows - USD ($) $ in Millions",
): Pages => ({
  cash: page(title, columns, lines),
});

// A filing as the SEC serves it: the list of its pages and the pages.
export function filing(
  cik: string,
  accession: string,
  pages: Array<{ name: string; html: string }>,
): Record<string, string> {
  const base = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replaceAll("-", "")}`;
  const list = pages.map(({ name }, k) =>
    `<Report instance="a.htm"><LongName>000${
      k + 1
    } - Statement - ${name}</LongName><ShortName>${name}</ShortName>` +
    `<HtmlFileName>R${k + 1}.htm</HtmlFileName></Report>`
  );
  return {
    [`${base}/FilingSummary.xml`]: `<FilingSummary><MyReports>${list.join("")}</MyReports></FilingSummary>`,
    ...Object.fromEntries(pages.map(({ html }, k) => [`${base}/R${k + 1}.htm`, html])),
  };
}

export const reading =
  (files: Record<string, string>, asked: string[] = []) => (url: string): Promise<string> => {
    asked.push(url);
    return files[url] !== undefined
      ? Promise.resolve(files[url]!)
      : Promise.reject(Object.assign(new Error("not there"), { status: 404 }));
  };

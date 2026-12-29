// Reads the SEC's files slowly and keeps a copy outside the repo.
//   https://data.sec.gov/...             company facts and the list of filings
//   https://www.sec.gov/Archives/...     the filed reports; opens only for callers that name themselves with a contact
//                                        address (SEC_USER_AGENT). Never put a made-up address there.
import type { Pages } from "../../supabase/functions/_lib/figure_check/find.ts";
import {
  type Page,
  pageList,
  parsePage,
  statementsIn,
} from "../../supabase/functions/_lib/figure_check/page.ts";
import { loadReport } from "../../supabase/functions/_lib/figure_check/reports.ts";
import type { CompanyFactsJson } from "../../supabase/functions/_lib/sec/fact_pack/companyfacts.ts";
import {
  filerOf,
  joinFacts,
  joinSubmissions,
  numberBefore,
} from "../../supabase/functions/_lib/sec/fact_pack/successors.ts";

const CACHE = Deno.env.get("ACCURACY_CACHE") ?? "/tmp/thesis-accuracy";
export const AGENT = Deno.env.get("SEC_USER_AGENT")?.trim() ||
  "financial-statement-check/1.0";
// The SEC allows ten requests a second.
const GAP_MS = 130;
let next = 0;

class SecError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function read(url: string): Promise<string> {
  const path = `${CACHE}/${new URL(url).pathname.slice(1).replaceAll("/", "_")}`;
  try {
    return await Deno.readTextFile(path);
  } catch {
    // Not kept yet.
  }
  for (let left = 3;; left--) {
    const start = Math.max(Date.now(), next);
    next = start + GAP_MS;
    await new Promise((done) => setTimeout(done, start - Date.now()));
    const res = await fetch(url, {
      headers: { "user-agent": AGENT },
      signal: AbortSignal.timeout(90_000),
    }).catch((err) => {
      if (left === 0) throw err;
      return null;
    });
    if (res?.ok) {
      const body = await res.text();
      await Deno.mkdir(CACHE, { recursive: true });
      await Deno.writeTextFile(path, body);
      return body;
    }
    await res?.body?.cancel();
    if (res && ((res.status !== 429 && res.status < 500) || left === 0)) {
      const why = res.status === 403 && url.includes("www.sec.gov")
        ? " (set SEC_USER_AGENT: name and contact address)"
        : "";
      throw new SecError(
        res.status,
        `SEC answered ${res.status}${why}: ${url}`,
      );
    }
    await new Promise((done) => setTimeout(done, 5_000));
  }
}

export interface Filing {
  accession: string;
  form: string;
  reportDate: string;
}

const cik10 = (cik: number) => String(cik).padStart(10, "0");

const json = async (url: string) => JSON.parse(await read(url));
const factsFile = (cik10: string): Promise<CompanyFactsJson> =>
  json(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik10}.json`);
const listOfFilings = (
  cik10: string,
): Promise<{ filings: { recent: Record<string, string[]> } }> =>
  json(`https://data.sec.gov/submissions/CIK${cik10}.json`);

export async function facts(cik: number): Promise<CompanyFactsJson> {
  const before = numberBefore(cik10(cik));
  if (!before) return await factsFile(cik10(cik));
  // A new number can have no file of its own yet.
  const newer = await factsFile(cik10(cik)).catch((err) => {
    if (err instanceof SecError && err.status === 404) return null;
    throw err;
  });
  return joinFacts(newer, await factsFile(before))!;
}

// The newest yearly report, and the newest quarterly one when it is newer.
export async function newestReports(
  cik: number,
): Promise<{ year?: Filing; quarter?: Filing }> {
  const before = numberBefore(cik10(cik));
  const newer = await listOfFilings(cik10(cik));
  const { filings: { recent: r } } = before
    ? joinSubmissions(newer, await listOfFilings(before), cik10(cik))
    : newer;
  const all: Filing[] = r.form.map((form: string, i: number) => ({
    form,
    accession: r.accessionNumber[i],
    reportDate: r.reportDate[i],
  }));
  const year = all.find((f) => /^(10-K|20-F|40-F)$/.test(f.form));
  const quarter = all.find((f) => f.form === "10-Q");
  return {
    year,
    quarter: quarter && (!year || quarter.reportDate > year.reportDate) ? quarter : undefined,
  };
}

// The newest yearly reports, with the name of their main document. No corrections (10-K/A): they are only a part.
export async function yearlyReports(
  cik: number,
  most = 2,
  forms = /^(10-K|20-F|40-F)$/,
): Promise<Array<Filing & { document: string }>> {
  const before = numberBefore(cik10(cik));
  const newer = await listOfFilings(cik10(cik));
  const { filings: { recent: r } } = before
    ? joinSubmissions(newer, await listOfFilings(before), cik10(cik))
    : newer;
  return r.form.map((form: string, i: number) => ({
    form,
    accession: r.accessionNumber[i],
    reportDate: r.reportDate[i],
    document: r.primaryDocument[i],
  })).filter((one) => forms.test(one.form)).slice(0, most);
}

export async function statementPages(
  cik: number,
  report: Filing,
): Promise<Pages> {
  const { pages } = await loadReport(read, cik10(cik), {
    accession: report.accession,
    form: report.form,
    filed: "",
    period_end: report.reportDate,
  });
  return pages;
}

export function pageLines(page: Page | undefined, most = 200): string[] {
  if (!page) return ["  no such page"];
  const lines = [
    `  "${page.title}" ${
      page.columns.map((c) => `${c.end}/${c.months ?? "day"}${c.currency ?? ""}`).join(" ")
    }`,
  ];
  for (const row of page.rows.slice(0, most)) {
    lines.push(
      `  ${row.part ? "(part) " : ""}${row.label.slice(0, 160)}: ${
        row.unread ? "not read" : row.values.join(" ")
      }`,
    );
  }
  if (page.skipped) {
    lines.push(`  lines not read: ${page.skipped}, such as ${page.example}`);
  }
  return lines;
}

// What the tool makes of a report, to see why it does not find a line.
export async function pagesAsRead(
  cik: number,
  accession: string,
): Promise<string[]> {
  const filer = Number(filerOf(cik10(cik), accession));
  const base = `https://www.sec.gov/Archives/edgar/data/${filer}/${accession.replaceAll("-", "")}`;
  const list = pageList(await read(`${base}/FilingSummary.xml`));
  const used = new Map(statementsIn(list).map((page) => [page.file, page.on]));
  const lines: string[] = [];
  for (const { name, number, file } of list) {
    if (number > 15) continue;
    lines.push(`R${number} "${name}": ${used.get(file) ?? "not used"}`);
    if (used.has(file)) {
      lines.push(
        ...pageLines(
          parsePage(await read(`${base}/${file}`), name) ?? undefined,
        ),
      );
    }
  }
  return lines;
}

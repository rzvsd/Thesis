// Reads the SEC's files slowly and keeps a copy outside the repo.
//   https://data.sec.gov/...             company facts and the list of filings
//   https://www.sec.gov/Archives/...     the filed reports; opens only for callers that name themselves with a contact
//                                        address (SEC_USER_AGENT). Never put a made-up address there.
import { type Page, parsePage, statementOf } from "./statements.ts";

const CACHE = Deno.env.get("ACCURACY_CACHE") ?? "/tmp/thesis-accuracy";
const AGENT = Deno.env.get("SEC_USER_AGENT")?.trim() ||
  "financial-statement-check/1.0";
const WAIT_MS = 300;

export async function read(url: string): Promise<string> {
  const path = `${CACHE}/${new URL(url).pathname.slice(1).replaceAll("/", "_")}`;
  try {
    return await Deno.readTextFile(path);
  } catch {
    // Not kept yet.
  }
  await new Promise((done) => setTimeout(done, WAIT_MS));
  const res = await fetch(url, {
    headers: { "user-agent": AGENT },
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) {
    await res.body?.cancel();
    const why = res.status === 403 && url.includes("www.sec.gov")
      ? " (set SEC_USER_AGENT: name and contact address)"
      : "";
    throw new Error(`SEC answered ${res.status}${why}: ${url}`);
  }
  const body = await res.text();
  await Deno.mkdir(CACHE, { recursive: true });
  await Deno.writeTextFile(path, body);
  return body;
}

export interface Filing {
  accession: string;
  form: string;
  reportDate: string;
}

const cik10 = (cik: number) => String(cik).padStart(10, "0");

export const facts = async (cik: number) =>
  JSON.parse(
    await read(
      `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik10(cik)}.json`,
    ),
  );

// The newest yearly report, and the newest quarterly one when it is newer.
export async function newestReports(
  cik: number,
): Promise<{ year?: Filing; quarter?: Filing }> {
  const { filings: { recent: r } } = JSON.parse(
    await read(`https://data.sec.gov/submissions/CIK${cik10(cik)}.json`),
  );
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

interface Listed {
  name: string;
  number: number;
  read: () => Promise<string>;
}

// FilingSummary.xml names every page of the filing.
async function pagesOf(cik: number, accession: string): Promise<Listed[]> {
  const base = `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll("-", "")}`;
  const summary = await read(`${base}/FilingSummary.xml`);
  return [...summary.matchAll(/<Report[ >]([\s\S]*?)<\/Report>/g)].flatMap(([, report]) => {
    const name = /<ShortName>([\s\S]*?)<\/ShortName>/.exec(report)?.[1] ?? "";
    const file = /<HtmlFileName>(R\d+\.htm)<\/HtmlFileName>/.exec(report)?.[1];
    return file ? [{ name, number: Number(file.slice(1, -4)), read: () => read(`${base}/${file}`) }] : [];
  });
}

// The pages with the three statements.
export async function statementPages(cik: number, accession: string): Promise<Page[]> {
  const pages: Page[] = [];
  for (const { name, number, read } of await pagesOf(cik, accession)) {
    if (!statementOf(name) || number > 15) continue;
    const page = parsePage(await read());
    if (page) pages.push(page);
  }
  return pages;
}

// What the tool makes of the first pages of a report, to see why it does not find a line.
export async function pagesAsRead(cik: number, accession: string): Promise<string[]> {
  const lines: string[] = [];
  for (const { name, number, read } of await pagesOf(cik, accession)) {
    if (number > 15) continue;
    const statement = statementOf(name);
    lines.push(`R${number} "${name}": ${statement ?? "not a statement"}`);
    if (!statement) continue;
    const page = parsePage(await read());
    lines.push(`  "${page?.title}" ${page?.columns.map((c) => `${c.end}/${c.months ?? "day"}`).join(" ")}`);
    for (const row of page?.rows ?? []) {
      lines.push(`  ${row.part ? "(part) " : ""}${row.label}: ${row.values.join(" ")}`);
    }
    if (page?.skipped) lines.push(`  lines not read: ${page.skipped}, such as ${page.example}`);
  }
  return lines;
}

// The company figures behind a Scenario Stress run, from the shared SEC copy (_lib/sec). A run may read a few companies
// itself; the rest is said to be waiting, and the next run finds it.
import { cik10 } from "../sec/client.ts";
import { filerOf } from "../sec/fact_pack/successors.ts";
import { type CompanyDeps, readCompany } from "../sec/company.ts";
import type { CompanySecRow } from "../sec/store.ts";
import type { StressFacts } from "../sec/stress_facts.ts";

export interface StressCompany {
  facts: StressFacts;
  // The yearly report the figures come from.
  reportUrl: string;
}
// "none": there are no figures (a fund, a company that files nothing yet). "waiting": they could not be read just now.
export type StressLookup = StressCompany | "none" | "waiting";
export type StressReader = (tickers: string[]) => Promise<Map<string, StressLookup>>;

// Yearly figures: a copy a few days old says the same.
const MAX_AGE_MS = 3 * 86_400_000;
// The numbers file is megabytes, and one call may use about two seconds of processor time (as in sweep.ts).
const MAX_READS = 8;
const AT_ONCE = 4;
// Older than this, the company has stopped reporting.
const TOO_OLD_MS = 2 * 366 * 86_400_000;

export function secStressReader(d: CompanyDeps): StressReader {
  return async (tickers) => {
    const now = d.now().getTime();
    const rows = new Map<string, CompanySecRow | undefined>();
    await Promise.all(tickers.map(async (t) => rows.set(t, await d.store.get(t))));
    const complete = (row?: CompanySecRow) =>
      !!row?.numbersFetchedAt && (!row.keyNumbers || row.stress !== undefined);
    const fresh = (row?: CompanySecRow) =>
      complete(row) && now - Date.parse(row!.filingsFetchedAt) < MAX_AGE_MS;

    // A name the SEC does not know is never kept, so it must not take the place of one that can be read.
    const notAtTheSec = new Set<string>();
    await Promise.all(
      tickers.filter((t) => !rows.get(t)).map(async (ticker) => {
        if (!cik10((await d.store.company(ticker))?.cik)) notAtTheSec.add(ticker);
      }),
    );

    // Those without any figures first: an older copy is still a copy.
    const due = tickers.filter((t) => !fresh(rows.get(t)) && !notAtTheSec.has(t))
      .sort((a, b) => Number(complete(rows.get(a))) - Number(complete(rows.get(b)))).slice(0, MAX_READS);
    for (let i = 0; i < due.length; i += AT_ONCE) {
      await Promise.all(
        due.slice(i, i + AT_ONCE).map(async (ticker) => {
          const read = await readCompany(d, ticker, 0);
          if (read.kind === "unknown" || (!read.row && !read.stale)) notAtTheSec.add(ticker);
          else rows.set(ticker, read.row ?? rows.get(ticker));
        }),
      );
    }

    return new Map(tickers.map((ticker): [string, StressLookup] => {
      const row = rows.get(ticker);
      if (row?.stress) {
        return now - Date.parse(row.stress.year_end) > TOO_OLD_MS
          ? [ticker, "none"]
          : [ticker, { facts: row.stress, reportUrl: reportUrl(row, row.stress.accession) }];
      }
      return [ticker, notAtTheSec.has(ticker) || complete(row) ? "none" : "waiting"];
    }));
  };
}

function reportUrl(row: CompanySecRow, accession: string): string {
  const listed = row.filings.find((f) => f.accession === accession);
  if (listed) return listed.url;
  const folder = accession.replaceAll("-", "");
  return `https://www.sec.gov/Archives/edgar/data/${
    Number(filerOf(row.cik, accession))
  }/${folder}/${accession}-index.htm`;
}

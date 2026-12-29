// Prints the balance sheets a Deep Dive opens, whole, one report on a line (after "BALANCE "): to try the rules that
// read them on many real companies without asking the SEC again.
import type { Page } from "../../../supabase/functions/_lib/figure_check/page.ts";
import { pageList, parsePage, statementsIn } from "../../../supabase/functions/_lib/figure_check/page.ts";
import { reportsFor } from "../../../supabase/functions/_lib/figure_check/reports.ts";
import type { CheckablePack } from "../../../supabase/functions/_lib/figure_check/types.ts";
import { filerOf } from "../../../supabase/functions/_lib/sec/fact_pack/successors.ts";
import type { Built } from "../deep_dives.ts";
import type { Listed } from "../list.ts";
import { read } from "../sec.ts";

export const PAGE_LINE = "BALANCE ";

type Line = [label: string, under: string, tag: string, state: "" | "part" | "unread", ...(number | null)[]];
export interface KeptPage {
  ticker: string;
  accession: string;
  form: string;
  filed: string;
  unit: number;
  columns: Array<[end: string, currency: string | null, part: boolean]>;
  lines: Line[];
}

export function keep(page: Page): Pick<KeptPage, "unit" | "columns" | "lines"> {
  return {
    unit: page.unit,
    columns: page.columns.map((one) => [one.end, one.currency, one.part]),
    lines: page.rows.map((row) => [
      row.label.slice(0, 140),
      row.under.slice(0, 60),
      row.tag,
      row.unread ? "unread" : row.part ? "part" : "",
      ...row.values,
    ]),
  };
}

/** The page as it was read, for the rules. */
export function unkeep(kept: Pick<KeptPage, "unit" | "columns" | "lines">): Page {
  return {
    name: "balance",
    title: "",
    unit: kept.unit,
    shareUnit: 1,
    currency: null,
    columns: kept.columns.map(([end, currency, part]) => ({ end, currency, part, months: null })),
    rows: kept.lines.map(([label, under, tag, state, ...values]) => ({
      label,
      under,
      tag,
      values,
      steps: values.map(() => 1),
      part: state === "part",
      unread: state === "unread",
    })),
    skipped: 0,
    example: "",
  };
}

export async function balancePages(
  one: Listed,
  build: (one: Listed) => Promise<Built>,
): Promise<string[]> {
  const pack = (await build(one))?.pack as CheckablePack | undefined;
  if (!pack) return [];
  const lines: string[] = [];
  for (const { accession, form, filed } of reportsFor(pack)) {
    const base = `https://www.sec.gov/Archives/edgar/data/${Number(filerOf(pack.cik, accession))}/${
      accession.replaceAll("-", "")
    }`;
    try {
      const file = statementsIn(pageList(await read(`${base}/FilingSummary.xml`)))
        .find((page) => page.on === "balance")?.file;
      const page = file && parsePage(await read(`${base}/${file}`));
      if (!page) throw new Error("no balance sheet found");
      const kept: KeptPage = { ticker: one.ticker, accession, form, filed, ...keep(page) };
      lines.push(PAGE_LINE + JSON.stringify(kept));
    } catch (err) {
      lines.push(`${one.ticker} ${accession}: ${err instanceof Error ? err.message : err}`);
    }
  }
  return lines;
}

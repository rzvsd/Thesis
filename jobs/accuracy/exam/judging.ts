// Takes the whole new engine through a company: the pack as it is delivered, the one-time events of up to three reports, and
// the last reader who tries to prove the finished conclusions wrong. Started by reading.ts with the word "judge".
import { filingHtmlToText } from "../../../apps/dexter-worker/src/section-sources/filing-html.ts";
import { checkPack, withoutDifferent } from "../../../supabase/functions/_lib/figure_check/check.ts";
import { STRICTNESS, verdict } from "../../../supabase/functions/_lib/figure_check/rule.ts";
import type { Ask } from "../../../supabase/functions/_lib/reading/events.ts";
import { floorOf, readPack } from "../../../supabase/functions/_lib/reading/pack.ts";
import { reviewConclusions } from "../../../supabase/functions/_lib/reading/review.ts";
import { conclusionsOf } from "../../../supabase/functions/_lib/reports/deep_dive_v2/conclusions.ts";
import type { FactPack } from "../../../supabase/functions/_lib/reports/deep_dive_v2/fact_pack.ts";
import { buildContext } from "../../../supabase/functions/_lib/reports/deep_dive_v2/render.ts";
import { filerOf } from "../../../supabase/functions/_lib/sec/fact_pack/successors.ts";
import type { Listed } from "../list.ts";
import { buildPack } from "../packs.ts";
import { read, yearlyReports } from "../sec.ts";

export async function judge({ ticker, cik }: Listed, ask: Ask): Promise<string[]> {
  const built = await buildPack({ ticker, cik } as Listed);
  if (!built?.pack.annual.length) return [`== ${ticker}: no yearly figures`];
  const check = await checkPack(built.pack, { read, restated: built.restated });
  const pack = withoutDifferent(built.pack, check) as unknown as FactPack;
  const said = verdict(withoutDifferent(built.pack, check), { strictness: STRICTNESS, priced: true });
  const documents = new Map((await yearlyReports(cik, 12)).map((one) => [one.accession, one.document]));
  const texts = new Map<string, string>();
  const reading = await readPack({ ticker, annual: pack.annual }, {
    ask,
    textOf: async (accession) => {
      const document = documents.get(accession);
      if (!document) return undefined;
      const filer = Number(filerOf(String(cik).padStart(10, "0"), accession));
      const url = `https://www.sec.gov/Archives/edgar/data/${filer}/${
        accession.replaceAll("-", "")
      }/${document}`;
      const text = filingHtmlToText(await read(url));
      texts.set(accession, text);
      return { text, url };
    },
  });
  const newest = pack.annual.at(-1)!, text = texts.get(newest.accession ?? "");
  if (!reading || !text) return [`== ${ticker}: NOT READ`];
  const c = buildContext({
    ticker,
    schema_version: "2.1",
    generated_at: new Date().toISOString(),
    fact_pack: { ...pack, reading },
  });
  const review = await reviewConclusions(
    ticker,
    conclusionsOf(c),
    text,
    floorOf(pack.annual.slice(-3)),
    ask,
  );
  return [
    `== ${ticker}: ${said.ok ? "" : `REFUSED ${said.message} `}${reading.reports.length} reports read, ` +
    `${reading.events.length} events, ${review ? `${review.objections.length} objections` : "NOT REVIEWED"}`,
    `  READING ${ticker} ${JSON.stringify(reading)}`,
    ...(review?.objections ?? []).map((one) => `  WRONG   ${one.conclusion} | "${one.quote}" | ${one.why}`),
    ...(review?.dropped ?? []).map((one) =>
      `  dropped (${one.reason}) ${one.conclusion.slice(0, 160)} | "${one.quote.slice(0, 200)}" | ${one.why}`
    ),
  ];
}

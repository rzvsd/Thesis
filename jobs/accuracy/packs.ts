// The numbers of a Deep Dive, made by the runner's own code. Kept apart: this needs the worker's packages for its types,
// so no test may import it.
import { buildFactPack } from "../../apps/dexter-worker/src/fact-pack/build.ts";
import type { Restated } from "../../supabase/functions/_lib/figure_check/check.ts";
import type { Built } from "./deep_dives.ts";
import type { Listed } from "./list.ts";
import { read } from "./sec.ts";

export async function buildPack(
  { ticker, cik }: Listed,
  period?: string,
): Promise<Built> {
  const client = {
    requestCount: 0,
    getJson: async (url: string) =>
      url.endsWith("company_tickers.json")
        ? { 0: { cik_str: cik, ticker, title: ticker } }
        : JSON.parse(await read(url)),
    getText: read,
  };
  let restated: Restated[] = [];
  const pack = await buildFactPack(ticker, {
    // deno-lint-ignore no-explicit-any -- only these two calls of the runner's client are used
    client: client as any,
    period,
    onRestated: (list) => restated = list,
  });
  return pack && { pack, restated };
}

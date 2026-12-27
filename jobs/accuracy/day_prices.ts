// For how many reports do the SEC's "fails to deliver" files hold a closing price of the day the report came out?
// A row holds the closing price of the trading day before its own day.
import { AGENT } from "./sec.ts";
import type { Listed } from "./list.ts";

const LIST_URL = "https://www.sec.gov/data-research/sec-markets-data/fails-deliver-data";
const FILE = /href="([^"]*?\/cnsfails(\d{6})([ab])[^"/]*\.zip)"/gi;
export const WINDOW = 21;

export interface Near {
  // How many trading days the nearest price is away from the report's day; undefined: more than five.
  away?: number;
  // How many of the 21 trading days up to the report have a price.
  days: number;
}

// `days`: every trading day, oldest first. `priced`: the days with a price.
export function nearReport(filed: string, days: string[], priced: Set<string>): Near | undefined {
  const at = days.findLastIndex((day) => day <= filed);
  if (at < WINDOW || at > days.length - 6) return undefined;
  const has = (i: number) => priced.has(days[i]);
  let away: number | undefined;
  for (let n = 0; n <= 5 && away === undefined; n++) if (has(at - n) || has(at + n)) away = n;
  return { away, days: days.slice(at - WINDOW + 1, at + 1).filter((day) => priced.has(day)).length };
}

// The first file in a zip.
export async function unzipFirst(zip: Uint8Array): Promise<string> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = zip.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip file");
  const entry = view.getUint32(end + 16, true);
  const size = view.getUint32(entry + 20, true);
  const local = view.getUint32(entry + 42, true);
  const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
  const body = zip.slice(from, from + size);
  if (view.getUint16(entry + 10, true) === 0) return new TextDecoder("latin1").decode(body);
  const stream = new Blob([body]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new TextDecoder("latin1").decode(await new Response(stream).arrayBuffer());
}

let next = 0;
async function get(url: string): Promise<Response> {
  const start = Math.max(Date.now(), next);
  next = start + 150;
  await new Promise((done) => setTimeout(done, start - Date.now()));
  const res = await fetch(url, { headers: { "user-agent": AGENT }, signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`SEC answered ${res.status}: ${url}`);
  return res;
}

const share = (n: number, all: number) => `${n} of ${all} (${Math.round(100 * n / Math.max(all, 1))}%)`;

export async function checkDayPrices(companies: Listed[], files = 74): Promise<void> {
  const page = await (await get(LIST_URL)).text();
  const links = new Map(
    [...page.matchAll(FILE)].map(([, href, month, half]) => [month + half, new URL(href, LIST_URL).href]),
  );
  const wanted = [...links].sort(([a], [b]) => a < b ? -1 : 1).slice(-files);
  const symbols = new Map(companies.map((one) => [one.ticker.replace(/[-.]/g, ""), new Set<string>()]));
  const rowDays = new Set<string>();
  for (const [name, url] of wanted) {
    const text = await unzipFirst(new Uint8Array(await (await get(url)).arrayBuffer()));
    let rows = 0;
    for (const line of text.split("\n")) {
      const cells = line.split("|");
      if (!/^\d{8}$/.test(cells[0]) || !(Number(cells.at(-1)) > 0.01)) continue;
      rows++;
      rowDays.add(cells[0]);
      symbols.get(cells[2])?.add(cells[0]);
    }
    if (rows === 0) console.log(`${name}: no rows`);
  }
  const iso = (day: string) => `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}`;
  const days = [...rowDays].sort();
  console.log(`Files ${wanted[0][0]} to ${wanted.at(-1)![0]}, days ${iso(days[0])} to ${iso(days.at(-1)!)}`);
  const before = new Map(days.map((day, i) => [day, i ? iso(days[i - 1]) : ""]));
  const trading = days.map(iso);
  const groups = new Map<string, Near[]>();
  const size = 50;
  for (const [i, one] of companies.entries()) {
    const priced = new Set([...symbols.get(one.ticker.replace(/[-.]/g, ""))!].map((day) => before.get(day)!));
    try {
      const url = `https://data.sec.gov/submissions/CIK${String(one.cik).padStart(10, "0")}.json`;
      const { filings: { recent: r } } = await (await get(url)).json();
      const found: Near[] = [];
      r.form.forEach((form: string, k: number) => {
        if (!/^(10-K|10-Q|20-F|40-F)$/.test(form)) return;
        const near = nearReport(r.filingDate[k], trading, priced);
        if (near) found.push(near);
      });
      const group = `companies ${Math.floor(i / size) * size + 1} to ${Math.floor(i / size) * size + size}`;
      groups.set(group, [...groups.get(group) ?? [], ...found]);
      console.log(
        `${one.ticker}: ${found.map((n) => `${n.away ?? "-"}/${n.days}`).join(" ")}`,
      );
    } catch (err) {
      console.log(`${one.ticker}: ${err instanceof Error ? err.message : err}`);
    }
  }
  console.log("\nIn the list above: trading days between report and price / days with a price out of 21.");
  for (const [name, all] of [...groups, ["all", [...groups.values()].flat()] as const]) {
    const sorted = all.map((n) => n.days).sort((a, b) => a - b);
    console.log(
      `${name}: same day ${share(all.filter((n) => n.away === 0).length, all.length)}, one day ${
        share(all.filter((n) => n.away !== undefined && n.away <= 1).length, all.length)
      }, five days ${share(all.filter((n) => n.away !== undefined).length, all.length)}; days of 21, middle ${
        sorted[Math.floor(sorted.length / 2)]
      }, lowest tenth ${sorted[Math.floor(sorted.length / 10)]}`,
    );
  }
}

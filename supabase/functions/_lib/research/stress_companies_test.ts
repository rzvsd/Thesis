import { assertEquals } from "jsr:@std/assert@1.0.13";
import { SecError } from "../sec/client.ts";
import type { CompanySecRow } from "../sec/store.ts";
import { secStressReader } from "./stress_companies.ts";

const NOW = "2026-12-25T12:00:00.000Z";

function setup(over: { down?: boolean; now?: string; cik?: string; accession?: string } = {}) {
  const rows = new Map<string, CompanySecRow>();
  const calls: string[] = [];
  const year = {
    start: "2025-01-01",
    end: "2025-12-31",
    val: 5,
    accn: over.accession ?? "0000000001-26-000001",
    form: "10-K",
  };
  const state = { down: over.down ?? false };
  const read = secStressReader({
    now: () => new Date(over.now ?? NOW),
    store: {
      get: (t) => Promise.resolve(rows.get(t)),
      company: (t) =>
        Promise.resolve(
          t === "GONE"
            ? undefined
            : { name: t, exchange: "NYSE", cik: t.startsWith("NOCIK") ? undefined : over.cik ?? "1" },
        ),
      save: (row) => Promise.resolve(void rows.set(row.ticker, row)),
    },
    sec: {
      submissions: () => {
        calls.push("filings");
        return state.down ? Promise.reject(new SecError(503)) : Promise.resolve({ sic: "3674" });
      },
      companyFacts: () => {
        calls.push("facts");
        return Promise.resolve({
          facts: { "us-gaap": { Revenues: { units: { USD: [{ ...year, filed: "2026-02-01" }] } } } },
        });
      },
    },
  });
  return { read, rows, calls, state };
}

Deno.test("stress reader: reads a company once, then uses the copy; the figures name their report", async () => {
  const t = setup();
  const first = (await t.read(["AAA"])).get("AAA");
  assertEquals(typeof first === "object" && [first.facts.sic, first.facts.sales, first.reportUrl], [
    3674,
    5,
    "https://www.sec.gov/Archives/edgar/data/1/000000000126000001/0000000001-26-000001-index.htm",
  ]);
  assertEquals(await t.read(["AAA"]), new Map([["AAA", first!]]));
  assertEquals(t.calls, ["filings", "facts"]);
  // A copy from before the stress figures were kept is read again.
  delete t.rows.get("AAA")!.stress;
  assertEquals(typeof (await t.read(["AAA"])).get("AAA"), "object");
});

Deno.test("stress reader: a report from before a new number at the SEC opens in its own folder (Exxon, 2026)", async () => {
  const t = setup({ cik: "2115436", accession: "0000034088-26-000045" });
  const read = (await t.read(["XOM"])).get("XOM");
  assertEquals(
    typeof read === "object" && read.reportUrl,
    "https://www.sec.gov/Archives/edgar/data/34088/000003408826000045/0000034088-26-000045-index.htm",
  );
});

Deno.test("stress reader: eight companies a run, the others wait and come next", async () => {
  const t = setup();
  const names = Array.from({ length: 10 }, (_, i) => `A${i}`);
  const waiting = async () => [...(await t.read(names)).values()].filter((v) => v === "waiting").length;
  assertEquals([await waiting(), await waiting()], [2, 0]);
  // Names the SEC does not know do not keep the others waiting.
  const unknown = Array.from({ length: 9 }, (_, i) => `NOCIK${i}`);
  assertEquals(typeof (await setup().read([...unknown, "AAA"])).get("AAA"), "object");
});

Deno.test("stress reader: no figures is not the same as not read", async () => {
  const t = setup();
  assertEquals([...(await t.read(["GONE", "NOCIK"])).values()], ["none", "none"]);
  t.state.down = true;
  assertEquals((await t.read(["AAA"])).get("AAA"), "waiting");
  // A company that stopped reporting years ago has no score.
  assertEquals((await setup({ now: "2029-01-01T00:00:00Z" }).read(["AAA"])).get("AAA"), "none");
});

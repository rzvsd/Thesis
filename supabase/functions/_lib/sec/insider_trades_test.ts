import { assertEquals, assertRejects } from "jsr:@std/assert@1.0.13";
import { SecError } from "./client.ts";
import type { InsiderRow } from "./insider_store.ts";
import { form4, submissionsOf } from "./insider_testdata.ts";
import {
  fetchReport,
  type InsiderDeps,
  type InsiderReport,
  insiderTradesOn,
  readInsiders,
  REPORTS_PER_CALL,
  summarize,
  yearBefore,
} from "./insider_trades.ts";

const NOW = "2026-12-26T12:00:00Z";
const report = (n: number, trades: InsiderReport["trades"]): InsiderReport => ({
  accession: `a${n}`,
  filed: "2026-12-01",
  url: `https://www.sec.gov/${n}/form4.xml`,
  trades,
});
const trade = (over: Partial<InsiderReport["trades"][0]> = {}): InsiderReport["trades"][0] => ({
  side: "sold",
  on: "2026-11-30",
  job: "Board member",
  shares: 10,
  price: 100,
  planned: false,
  ...over,
});

function fake(filings: number, cik = "42") {
  const rows = new Map<string, InsiderRow>();
  const state = {
    now: NOW,
    listed: filings,
    fail: undefined as number | undefined,
    listFail: false,
    lists: 0,
    reads: 0,
  };
  const deps: InsiderDeps = {
    store: {
      get: (key) => Promise.resolve(rows.get(key)),
      save: (row) => Promise.resolve(void rows.set(row.cik, structuredClone(row))),
    },
    company: (ticker) => Promise.resolve(ticker === "ZED" ? { name: "Zed", cik } : undefined),
    submissions: () => {
      state.lists += 1;
      if (state.listFail) return Promise.reject(new SecError(503));
      return Promise.resolve(submissionsOf(
        Array.from({ length: state.listed }, (_, i) => [
          "4",
          `0000000001-26-${String(i).padStart(6, "0")}`,
          "2026-12-01",
          "form4.xml",
        ]),
      ));
    },
    report: () => {
      state.reads += 1;
      if (state.fail !== undefined && state.reads > state.fail) return Promise.reject(new SecError(403));
      return Promise.resolve(form4({ title: "CEO", trades: [["S", "2026-11-30", "10", "100"]] }));
    },
    now: () => new Date(state.now),
    pause: () => Promise.resolve(),
  };
  return { deps, rows, state };
}

Deno.test("insiders: one line per job and side, purchases first, days counted per report", () => {
  const out = summarize(
    [
      report(1, [trade({ planned: true }), trade({ shares: 5, planned: true }), trade({ on: "2026-11-29" })]),
      report(2, [trade({ job: "Chief executive (CEO)", shares: 100, price: 101 })]),
      report(3, [trade({ side: "bought", shares: 1 })]),
    ],
    "2025-12-26",
    "2026-12-26",
  );
  assertEquals(out.bought_times, 1);
  assertEquals(out.sold_times, 3);
  assertEquals(
    out.groups.map((g) => [g.side, g.job, g.times, g.planned_times, g.shares, g.value, g.last_on]),
    [
      ["bought", "Board member", 1, 0, 1, 100, "2026-11-30"],
      ["sold", "Chief executive (CEO)", 1, 0, 100, 10100, "2026-11-30"],
      ["sold", "Board member", 2, 1, 25, 2500, "2026-11-30"],
    ],
  );
  assertEquals(out.groups[1].url, "https://www.sec.gov/2/xslF345X05/form4.xml");
});

Deno.test("insiders: a trade older than a year or dated in the future is left out, an odd price gives no amount", () => {
  const out = summarize(
    [
      report(1, [trade({ on: "2025-01-01" }), trade({ on: "2062-11-30" })]),
      report(2, [trade(), trade(), trade({ job: "Head of legal", price: 100_000 })]),
    ],
    "2025-12-26",
    "2026-12-26",
  );
  assertEquals(out.groups.map((g) => [g.job, g.value]), [["Board member", 2000], ["Head of legal", null]]);
});

Deno.test("insiders: reads a few reports a call, then keeps the copy for six hours, then only what is new", async () => {
  const { deps, rows, state } = fake(REPORTS_PER_CALL + 3);
  const first = await readInsiders(deps, "ZED");
  assertEquals([first?.reading, first?.sold_times], [true, REPORTS_PER_CALL]);
  const second = await readInsiders(deps, "ZED");
  assertEquals([second?.reading, second?.sold_times], [false, REPORTS_PER_CALL + 3]);
  assertEquals(rows.get("0000000042")?.complete, true);
  await readInsiders(deps, "ZED");
  assertEquals([state.lists, state.reads], [2, REPORTS_PER_CALL + 3]);
  state.now = "2026-12-26T19:00:00Z";
  state.listed += 1;
  assertEquals((await readInsiders(deps, "ZED"))?.sold_times, REPORTS_PER_CALL + 4);
  assertEquals([state.lists, state.reads], [3, REPORTS_PER_CALL + 4]);
});

Deno.test("insiders: when the SEC refuses, what was read stays and the app is not told to ask again", async () => {
  const { deps, state } = fake(10);
  state.fail = 6;
  const out = await readInsiders(deps, "ZED");
  assertEquals([out?.reading, out?.sec_unavailable, out?.sold_times], [false, true, 6]);
  state.fail = undefined;
  assertEquals((await readInsiders(deps, "ZED"))?.sold_times, 10);
  state.now = "2026-12-27T12:00:00Z";
  state.listFail = true;
  const older = await readInsiders(deps, "ZED");
  assertEquals([older?.sec_unavailable, older?.sold_times], [true, 10]);
});

Deno.test("insiders: an unknown company, and one that is not at the SEC", async () => {
  assertEquals(await readInsiders(fake(1).deps, "NOPE"), undefined);
  const { deps, state } = fake(1, "");
  assertEquals((await readInsiders(deps, "ZED"))?.groups, []);
  assertEquals(state.lists, 0);
});

Deno.test("insiders: a report that is gone is an answer, a refusal is not", async () => {
  const answer = (status: number) => () => Promise.resolve(new Response("x", { status }));
  assertEquals(await fetchReport("https://www.sec.gov/x", answer(200)), "x");
  assertEquals(await fetchReport("https://www.sec.gov/x", answer(404)), null);
  await assertRejects(() => fetchReport("https://www.sec.gov/x", answer(403)), SecError);
  await assertRejects(
    () => fetchReport("https://www.sec.gov/x", () => Promise.reject(new Error("cut"))),
    SecError,
  );
});

Deno.test("insiders: off without a contact address for the SEC, or with the switch", () => {
  const before = { agent: Deno.env.get("SEC_USER_AGENT"), off: Deno.env.get("BOSS_TRADES") };
  try {
    Deno.env.delete("BOSS_TRADES");
    Deno.env.delete("SEC_USER_AGENT");
    assertEquals(insiderTradesOn(), false);
    Deno.env.set("SEC_USER_AGENT", "Zed app help@example.com");
    assertEquals(insiderTradesOn(), true);
    Deno.env.set("BOSS_TRADES", " Off ");
    assertEquals(insiderTradesOn(), false);
  } finally {
    for (const [name, value] of [["SEC_USER_AGENT", before.agent], ["BOSS_TRADES", before.off]] as const) {
      if (value === undefined) Deno.env.delete(name);
      else Deno.env.set(name, value);
    }
  }
});

Deno.test("insiders: the year before a leap day", () => {
  assertEquals(yearBefore(new Date("2028-02-29T10:00:00Z")), "2027-03-01");
});

import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { fallingCompany } from "../autopsy/testing.ts";
import type { CompanyFiling } from "../sec/filings.ts";
import { nextResults, resultsDatesFrom } from "../sec/results_dates.ts";
import { calendarQuarters, CONTRACTS, factsFile, reportsOf } from "../sec/sales_testdata.ts";
import type { CompanySecRow } from "../sec/store.ts";
import { instantIn, sharedEvents } from "./calendar.ts";
import { CALENDAR, CALENDAR_UNTIL } from "./calendar_data.ts";
import { filingWords, plainName } from "./company_words.ts";
import { buildToday, PART_SIZE, type TodayDeps } from "./today.ts";

const NOW = new Date("2026-12-22T20:00:00Z");

const submissions = (rows: Array<[form: string, items: string, at: string]>) => ({
  name: "MICROSOFT CORP",
  filings: {
    recent: {
      accessionNumber: rows.map((_, i) => `0000000001-26-${String(i).padStart(6, "0")}`),
      form: rows.map((r) => r[0]),
      items: rows.map((r) => r[1]),
      acceptanceDateTime: rows.map((r) => r[2]),
      reportDate: rows.map(() => ""),
      primaryDocument: rows.map(() => "d.htm"),
    },
  },
});

Deno.test("results dates: the announcement before each report, not early sales figures", () => {
  const dates = resultsDatesFrom(submissions([
    ["8-K", "2.02,9.01", "2026-10-21T20:05:00.000Z"],
    ["10-Q", "", "2026-10-22T20:05:00.000Z"],
    ["8-K", "2.02", "2026-10-02T13:00:00.000Z"],
    ["8-K", "5.02", "2026-08-01T13:00:00.000Z"],
    ["10-Q", "", "2026-07-23T20:05:00.000Z"],
    ["10-K", "", "2026-02-20T20:05:00.000Z"],
    ["8-K", "2.02", "2026-01-14T12:00:00.000Z"],
  ]));
  assertEquals(dates.map((d) => d.slice(0, 10)), ["2026-10-21", "2026-07-23", "2026-01-14"]);
  // Results out, report still to come.
  const bank = resultsDatesFrom(submissions([
    ["8-K", "2.02", "2027-01-14T12:00:00.000Z"],
    ["10-Q", "", "2026-10-30T20:05:00.000Z"],
    ["8-K", "2.02", "2026-10-13T11:00:00.000Z"],
  ]));
  assertEquals(bank.map((d) => d.slice(0, 10)), ["2027-01-14", "2026-10-13"]);
  assertEquals(resultsDatesFrom({}), []);
});

Deno.test("next results: a year after the same quarter, on the same weekday, marked expected", () => {
  const msft = [
    "2026-10-28T20:05:00Z",
    "2026-07-29T20:05:00Z",
    "2026-04-29T20:05:00Z",
    "2026-01-28T21:05:00Z",
  ];
  assertEquals(nextResults("MSFT", msft, NOW), { date: "2027-01-27", confirmed: false });
  assertEquals(nextResults("NEWCO", ["2026-11-10T21:00:00Z"], NOW), { date: "2027-02-09", confirmed: false });
  assertEquals(nextResults("JPM", ["2026-10-13T11:00:00Z", "2026-01-14T12:00:00Z"], NOW), {
    date: "2027-01-14",
    confirmed: true,
  });
  // The expected day has passed without results: no date rather than a wrong one.
  assertEquals(nextResults("MSFT", msft, new Date("2027-01-30T12:00:00Z")), null);
  assertEquals(nextResults("SAP", [], NOW), null);
});

Deno.test("calendar: sorted out by day, unique, inside its own limit; times follow the clocks", () => {
  assertEquals(new Set(CALENDAR.map((r) => r.id)).size, CALENDAR.length);
  const dates = CALENDAR.map((r) => r.date);
  assertEquals(dates, [...dates].sort());
  for (const r of CALENDAR) {
    assert(r.date <= CALENDAR_UNTIL && (!r.end || r.end > r.date), r.id);
    const weekday = new Date(`${r.date}T12:00:00Z`).getUTCDay();
    assert(weekday > 0 && weekday < 6, `${r.id} is on a weekend`);
  }
  assertEquals(instantIn("America/New_York", "2027-01-13", "08:30"), "2027-01-13T13:30:00.000Z");
  assertEquals(instantIn("America/New_York", "2027-06-10", "08:30"), "2027-06-10T12:30:00.000Z");
  assertEquals(instantIn("Europe/Berlin", "2027-02-04", "14:15"), "2027-02-04T13:15:00.000Z");
  const shown = sharedEvents(NOW).map((e) => e.id);
  assert(shown.includes("fed-notes:2026-12-30") && shown.includes("davos:2027-01-18"));
  assert(!shown.includes("cpi:2027-03-10"));
  // A week that began before the window still shows.
  assert(sharedEvents(new Date("2027-01-28T12:00:00Z")).some((e) => e.id === "davos:2027-01-18"));
});

Deno.test("calendar: every date has a weight, the ones worth naming a tag; the Fed decides on its second day", () => {
  for (const r of CALENDAR) assert(r.weight > 0 && r.weight <= 1, r.id);
  const events = [...sharedEvents(NOW), ...sharedEvents(new Date("2027-02-25T12:00:00Z"))];
  const of = (id: string) => events.find((e) => e.id === id)!;
  const seen = (id: string) => [of(id).weight, of(id).tag];
  assertEquals(seen("fed:2027-01-26"), [1, "Fed"]);
  assertEquals(seen("davos:2027-01-18"), [0.9, "Davos"]);
  assertEquals(seen("ces:2027-01-06"), [0.75, "CES"]);
  assertEquals(seen("mwc:2027-03-01"), [0.75, "MWC"]);
  assertEquals(seen("jobs:2027-01-08"), [0.7, "Jobs"]);
  assertEquals(seen("cpi:2027-01-13"), [0.66, "Inflation"]);
  assertEquals(seen("pce:2026-12-23"), [0.62, "Inflation"]);
  assertEquals(seen("fed-notes:2026-12-30"), [0.6, "Fed notes"]);
  assertEquals(seen("ecb:2027-02-04"), [0.6, "ECB"]);
  assertEquals(seen("gdp:2027-01-28"), [0.55, null]);
  assertEquals(seen("openings:2027-01-05"), [0.4, null]);
  assertEquals(seen("ppi:2027-01-14"), [0.4, null]);
  assertEquals(seen("closed:2026-12-25"), [0.16, null]);
  assertEquals(seen("early-close:2026-12-24"), [0.16, null]);

  const day = (
    { start, end, at }: { start: string; end: string | null; at: string | null },
  ) => [start, end, at];
  assertEquals(day(of("fed:2027-01-26")), ["2027-01-27", null, "2027-01-27T19:00:00.000Z"]);
  // Summer time.
  assertEquals(day(of("fed:2027-03-16")), ["2027-03-17", null, "2027-03-17T18:00:00.000Z"]);
  assertEquals(day(of("davos:2027-01-18")), ["2027-01-18", "2027-01-22", null]);
  // On the list until its last day has left the window.
  const shown = (now: string) => sharedEvents(new Date(now)).some((e) => e.id === "fed:2027-01-26");
  assertEquals([shown("2027-02-03T12:00:00Z"), shown("2027-02-04T12:00:00Z")], [true, false]);
});

Deno.test("plain words: names and filings", () => {
  const names: Array<[string, string, string]> = [
    ["NVDA", "NVIDIA CORP", "Nvidia"],
    ["AAPL", "Apple Inc.", "Apple"],
    ["JPM", "JPMORGAN CHASE & CO", "JPMorgan"],
    ["BAC", "BANK OF AMERICA CORP /DE/", "Bank of America"],
    ["T", "AT&T INC.", "AT&T"],
    ["MMM", "3M CO", "3M"],
    ["KO", "COCA COLA CO", "Coca Cola"],
    ["V", "VISA INC.", "Visa"],
  ];
  for (const [ticker, sec, plain] of names) assertEquals(plainName(ticker, sec), plain);
  const did = (form: string, title: string) => filingWords({ form, title } as CompanyFiling).did;
  assertEquals(did("8-K", "Company news (8-K): results of operations"), "published its latest results");
  assertEquals(did("8-K", "Company news (8-K): other events"), "published an announcement");
  assertEquals(
    did("8-K", "Company news (8-K): a director or officer change and other events"),
    "told investors about a change among its directors or top managers",
  );
  assertEquals(did("10-Q", "Quarterly report (10-Q)"), "published its full quarterly report");
});

function setup(tickers: string[]) {
  const rows = new Map<string, CompanySecRow>();
  let reads = 0;
  const deps: TodayDeps = {
    now: () => NOW,
    maxAgeMs: 6 * 3600_000,
    followed: () => Promise.resolve(tickers),
    heldDives: () => Promise.resolve([]),
    sec: {
      submissions: () => {
        reads += 1;
        return Promise.resolve(submissions([
          ["8-K", "5.02", "2026-12-22T14:00:00.000Z"],
          ["8-K", "2.02", "2026-10-28T20:05:00.000Z"],
          ["10-Q", "", "2026-10-28T20:10:00.000Z"],
          ["8-K", "2.02", "2026-01-28T21:05:00.000Z"],
          ["10-Q", "", "2026-01-28T21:10:00.000Z"],
        ]));
      },
      companyFacts: () => Promise.resolve(null),
    },
    store: {
      get: (t) => Promise.resolve(rows.get(t)),
      company: (t) => Promise.resolve({ name: `${t} registry`, exchange: "NYSE", cik: "1" }),
      save: (row) => {
        rows.set(row.ticker, row);
        return Promise.resolve();
      },
    },
  };
  return { deps, reads: () => reads };
}

Deno.test("today: news and results of followed companies next to the shared dates", async () => {
  const out = await buildToday(setup(["MSFT"]).deps, "u1");
  assertEquals(out.next_part, null);
  assertEquals(out.companies[0].name, "Microsoft");
  assertEquals(out.companies[0].news.map((n) => n.did), [
    "told investors about a change among its directors or top managers",
  ]);
  assertEquals(out.companies[0].next_results, { date: "2027-01-27", confirmed: false });
  const results = out.events.find((e) => e.id === "results:MSFT")!;
  assertEquals([results.kind, results.start, results.confirmed], ["company", "2027-01-27", false]);
  assertEquals([results.weight, results.tag], [0.95, "Microsoft"]);
  assert(out.events.some((e) => e.id === "fed-notes:2026-12-30"));
});

Deno.test("today: a long list is read in parts, new and out of date companies alike", async () => {
  const t = setup(["A", "B", "C", "D", "E", "F"]);
  const first = await buildToday(t.deps, "u1");
  assertEquals([first.next_part, first.companies.filter((c) => c.pending).length, t.reads()], [
    1,
    2,
    PART_SIZE,
  ]);
  const second = await buildToday(t.deps, "u1", 1);
  assertEquals([second.next_part, second.companies.some((c) => c.pending), t.reads()], [null, false, 6]);
  // All fresh: nothing is read and nothing is left.
  assertEquals([(await buildToday(t.deps, "u1")).next_part, t.reads()], [null, 6]);
  // All out of date: shown as they are, and the later part is still asked for.
  t.deps.maxAgeMs = 0;
  const old = await buildToday(t.deps, "u1");
  assertEquals([old.next_part, old.companies.some((c) => c.pending), t.reads()], [1, false, 10]);
});

Deno.test("today: companies the SEC does not know never keep the others waiting", async () => {
  const t = setup(["N1", "N2", "N3", "N4", "MSFT"]);
  const known = t.deps.store.company;
  t.deps.store.company = async (ticker) => {
    const found = await known(ticker);
    return ticker.startsWith("N") && found ? { ...found, cik: undefined } : found;
  };
  assertEquals((await buildToday(t.deps, "u1")).next_part, 1);
  const second = await buildToday(t.deps, "u1", 1);
  assertEquals([second.next_part, second.companies[4].next_results?.date], [null, "2027-01-27"]);
});

Deno.test("today: a report that is newer than their Deep Dive, and nothing once they have that one too", async () => {
  const t = setup(["SMPL", "KO"]);
  const get = t.deps.store.get;
  const falling = { ...fallingCompany(), resultsDates: [], filingsFetchedAt: NOW.toISOString() };
  t.deps.store.get = async (ticker) =>
    ticker === "SMPL"
      ? { ticker, cik: "1", companyName: "Sample", keyNumbers: null, ...falling } as never
      : await get(ticker);
  const of = async (...periods: string[]) => {
    const dives = periods.map((period) => ({
      ticker: "SMPL",
      period,
      report_id: period,
      got_at: "",
      paid: true,
    }));
    const out = await buildToday({ ...t.deps, heldDives: () => Promise.resolve(dives) }, "u1");
    return out.companies.map((c) => c.newer_report);
  };
  assertEquals(await of("2025-FY"), [{ period: "2026-Q3", changes: 1 }, null]);
  assertEquals(await of("2025-FY", "2026-Q3"), [null, null]);
  assertEquals(await of("2019-FY"), [{ period: "2026-Q3", changes: null }, null]);
  assertEquals(await of(), [null, null]);
});

Deno.test("today: with nothing followed there are still dates", async () => {
  const none = await buildToday(setup([]).deps, "u1");
  assertEquals([none.companies.length, none.next_part, none.events.length > 0], [0, null, true]);
});

Deno.test("today: the SEC being down leaves the page standing", async () => {
  const t = setup(["MSFT"]);
  const { SecError } = await import("../sec/client.ts");
  t.deps.sec.submissions = () => Promise.reject(new SecError(503));
  const out = await buildToday(t.deps, "u1");
  assertEquals([out.companies[0].pending, out.companies[0].next_results, out.next_part], [false, null, null]);
});

Deno.test("today: sales by quarter next to the key numbers, which stay as they were", async () => {
  const t = setup(["MSFT"]);
  t.deps.sec.companyFacts = () =>
    Promise.resolve(factsFile({ Revenues: reportsOf(calendarQuarters(2025, [1, 2, 3, 4, 2])) }));
  const [company] = (await buildToday(t.deps, "u1")).companies;
  assertEquals([company.sales?.last.sales, company.sales?.last.growth, company.sales?.next?.end], [
    2,
    100,
    "2026-06-30",
  ]);
  assertEquals(company.sales?.growth, [null, null, null, null, null, null, null, 100]);
  assertEquals(Object.keys(company.key_numbers!), ["currency", "years", "quarter"]);
  // A bank that tags only its fees: no sales, and its years do not call the fees its sales either.
  t.deps.sec.companyFacts = () =>
    Promise.resolve(factsFile({
      [CONTRACTS]: reportsOf(calendarQuarters(2025, [1, 1, 1, 1, 1])),
      InterestIncomeExpenseNet: reportsOf(calendarQuarters(2025, [9, 9, 9, 9, 9])),
      NetIncomeLoss: reportsOf(calendarQuarters(2025, [2, 2, 2, 2, 2])),
    }));
  const [bank] = (await buildToday({ ...t.deps, ...setup(["JPM"]).deps, sec: t.deps.sec }, "u1")).companies;
  const { years, quarter } = bank.key_numbers!;
  assertEquals([bank.sales, years.map((y) => [y.revenue, y.net_income])], [null, [[null, 8]]]);
  assertEquals([quarter?.revenue, quarter?.net_income], [null, 2]);
  // No numbers at the SEC.
  assertEquals((await buildToday(setup(["MSFT"]).deps, "u1")).companies[0].sales, null);
});

Deno.test("today: the link to the last results, as long as that filing is kept", async () => {
  const t = setup(["MSFT"]);
  const [company] = (await buildToday(t.deps, "u1")).companies;
  assertEquals([company.last_results, company.results_url], [
    "2026-10-28T20:05:00.000Z",
    "https://www.sec.gov/Archives/edgar/data/1/000000000126000001/d.htm",
  ]);
  const row = (await t.deps.store.get("MSFT"))!;
  await t.deps.store.save({
    ...row,
    filings: row.filings.filter((f) => f.accepted_at !== company.last_results),
  });
  assertEquals((await buildToday(t.deps, "u1")).companies[0].results_url, null);

  // Announced and reported in the same second; and a company that only files its report.
  const at = "2026-10-28T20:05:00.000Z";
  for (
    const [rows, expected] of [
      [[["10-Q", "", at], ["8-K", "5.02", at], ["8-K", "2.02", at]], 2],
      [[["10-Q", "", at]], 0],
    ] as Array<[Array<[string, string, string]>, number]>
  ) {
    const other = setup(["MSFT"]);
    other.deps.sec.submissions = () => Promise.resolve(submissions(rows));
    const url = (await buildToday(other.deps, "u1")).companies[0].results_url;
    assert(url?.includes(`26${String(expected).padStart(6, "0")}/`), String(url));
  }
});

Deno.test("today: stale only when the SEC could not be read, and still so in the answer for a later part", async () => {
  const t = setup(["A", "B", "C", "D", "E"]);
  const { SecError } = await import("../sec/client.ts");
  const stale = async (part = 0) =>
    (await buildToday(t.deps, "u1", part)).companies.filter((c) => c.stale).map((c) => c.ticker);
  const read = t.deps.sec.submissions;
  const down = () => Promise.reject(new SecError(503));
  assertEquals([await stale(), await stale(1), await stale()], [[], [], []]);
  // Not due: nothing is read, so nothing failed.
  t.deps.sec.submissions = down;
  assertEquals([await stale(), await stale(1)], [[], []]);
  // Due: the first four fail, the fifth is read. The app keeps the second answer.
  t.deps.now = () => new Date(NOW.getTime() + 7 * 3600_000);
  assertEquals(await stale(), ["A", "B", "C", "D"]);
  t.deps.sec.submissions = read;
  assertEquals(await stale(1), ["A", "B", "C", "D"]);
  // A company that is not at the SEC is never stale.
  const known = t.deps.store.company;
  const foreign = setup(["N1", "N2", "N3", "N4", "MSFT"]);
  foreign.deps.store.company = async (ticker) => ({ ...(await known(ticker))!, cik: undefined });
  for (const part of [0, 1]) {
    assertEquals((await buildToday(foreign.deps, "u1", part)).companies.some((c) => c.stale), false);
  }
});

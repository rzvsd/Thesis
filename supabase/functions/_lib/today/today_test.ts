import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import type { CompanyFiling } from "../sec/filings.ts";
import { nextResults, resultsDatesFrom } from "../sec/results_dates.ts";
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
    "told investors about a director or officer change",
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
    "told investors about a director or officer change",
  ]);
  assertEquals(out.companies[0].next_results, { date: "2027-01-27", confirmed: false });
  const results = out.events.find((e) => e.id === "results:MSFT")!;
  assertEquals([results.kind, results.start, results.confirmed], ["company", "2027-01-27", false]);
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

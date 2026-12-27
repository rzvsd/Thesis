import { check, memoryChecks } from "../checks/testing.ts";
import { assertNewWords } from "../testing/old_words.ts";
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { cik10, type SecClient, secClient, SecError } from "./client.ts";
import {
  type CompanyDeps,
  FIGURES_FIXED_AT,
  newestReportFiledAt,
  numbersBehind,
  readCompany,
} from "./company.ts";
import { keyNumbersFrom } from "./key_numbers.ts";
import { filingsFrom, filingTitle, isAlertWorthy } from "./filings.ts";
import { type CompanySecRow, numbersFromJson, numbersToJson } from "./store.ts";
import { salesQuartersFrom } from "./sales_quarters.ts";
import { companyPeriods } from "./periods.ts";
import { calendarQuarters, factsFile, reportsOf } from "./sales_testdata.ts";
import { type FollowStore, sweepFilings } from "./sweep.ts";
import { makeDeps } from "../evaluators/deps.ts";
import { MemoryEvaluatorStore } from "../evaluators/store_memory.ts";
import type { PushSender } from "../evaluators/push_port.ts";

const HOUR = 3600_000;
const K = "0000320193-26-000010";
const EIGHT = "0000320193-26-000011";

function submissions(rows: Array<[accession: string, form: string, items: string, at: string]>) {
  return {
    name: "Apple Inc.",
    filings: {
      recent: {
        accessionNumber: rows.map((r) => r[0]),
        form: rows.map((r) => r[1]),
        items: rows.map((r) => r[2]),
        acceptanceDateTime: rows.map((r) => r[3]),
        reportDate: rows.map(() => "2026-09-26"),
        primaryDocument: rows.map(() => "doc.htm"),
      },
    },
  };
}

const facts = (val: number) => ({
  facts: {
    "us-gaap": {
      Revenues: {
        units: {
          USD: [{
            start: "2025-09-28",
            end: "2026-09-26",
            val,
            accn: K,
            form: "10-K",
            filed: "2026-11-03",
            fy: 2026,
          }],
        },
      },
    },
  },
});

function setup() {
  let now = Date.parse("2026-12-22T12:00:00Z");
  const rows = new Map<string, CompanySecRow>();
  const calls: string[] = [];
  const state = {
    submissions: submissions([[EIGHT, "8-K", "2.02,9.01", "2026-12-22T08:00:00.000Z"], [
      K,
      "10-K",
      "",
      "2026-11-03T08:00:00.000Z",
    ], ["0000320193-26-000012", "4", "", "2026-12-22T09:00:00.000Z"]]) as unknown,
    facts: facts(100) as unknown,
    down: false,
    factsDown: false,
  };
  const sec: SecClient = {
    submissions: () => {
      calls.push("submissions");
      return state.down ? Promise.reject(new SecError(503)) : Promise.resolve(state.submissions);
    },
    companyFacts: () => {
      calls.push("facts");
      return state.factsDown ? Promise.reject(new SecError(503)) : Promise.resolve(state.facts);
    },
  };
  const deps: CompanyDeps = {
    sec,
    now: () => new Date(now),
    store: {
      get: (t) => Promise.resolve(rows.get(t)),
      company: (t) =>
        Promise.resolve(
          t === "AAPL" || t === "MSFT"
            ? { name: `${t} registry name`, exchange: "NASDAQ", cik: "320193" }
            : t === "NOCIK"
            ? { name: "No SEC number", exchange: "NYSE" }
            : undefined,
        ),
      save: (row) => {
        rows.set(row.ticker, row);
        return Promise.resolve();
      },
    },
  };
  return { deps, rows, calls, state, advance: (ms: number) => void (now += ms) };
}

Deno.test("filings: plain titles, links to sec.gov, forms that are not news are left out", () => {
  const list = filingsFrom(setup().state.submissions, "0000320193");
  assertEquals(list.map((f) => f.title), [
    "Company news (8-K): results of operations",
    "Yearly report (10-K)",
  ]);
  assertEquals(list[0].url, "https://www.sec.gov/Archives/edgar/data/320193/000032019326000011/doc.htm");
  assertEquals(filingTitle("8-K", "9.01"), "Company news (8-K)");
  assertEquals(filingTitle("4", ""), undefined);
  assertEquals(filingsFrom({ filings: {} }, "0000320193"), []);
});

Deno.test("newest report: the yearly or quarterly one, not company news; nothing is stored", async () => {
  const t = setup();
  assertEquals(await newestReportFiledAt(t.deps, "MSFT"), "2026-11-03T08:00:00.000Z");
  assertEquals([t.calls, t.rows.size], [["submissions"], 0]);
  assertEquals(await newestReportFiledAt(t.deps, "NOCIK"), undefined);

  // The SEC is down: what the stored copy says, or nothing.
  t.state.down = true;
  assertEquals(await newestReportFiledAt(t.deps, "MSFT"), undefined);
  t.state.down = false;
  await readCompany(t.deps, "MSFT", HOUR);
  t.advance(2 * HOUR);
  t.state.down = true;
  assertEquals(await newestReportFiledAt(t.deps, "MSFT"), "2026-11-03T08:00:00.000Z");

  // An SEC that does not answer is not waited for.
  t.deps.sec.submissions = () => new Promise(() => {});
  assertEquals(await newestReportFiledAt(t.deps, "MSFT", HOUR, 5), "2026-11-03T08:00:00.000Z");
});

Deno.test("company: read once, then from the copy; numbers only again after a new report", async () => {
  const t = setup();
  const first = await readCompany(t.deps, "AAPL", 6 * HOUR);
  assertEquals(first.kind === "found" && first.row?.keyNumbers?.years[0].revenue, 100);
  assertEquals(t.calls, ["submissions", "facts"]);

  t.advance(HOUR);
  await readCompany(t.deps, "AAPL", 6 * HOUR);
  assertEquals(t.calls.length, 2);

  t.advance(6 * HOUR);
  await readCompany(t.deps, "AAPL", 6 * HOUR);
  assertEquals(t.calls, ["submissions", "facts", "submissions"]);

  t.advance(6 * HOUR);
  t.state.submissions = submissions([["0000320193-26-000020", "10-Q", "", "2026-12-22T20:00:00.000Z"]]);
  await readCompany(t.deps, "AAPL", 6 * HOUR);
  assertEquals(t.calls.length, 5);

  // Read on the day of the report: one more look a day later, then no more.
  t.advance(24 * HOUR);
  await readCompany(t.deps, "AAPL", 6 * HOUR);
  t.advance(24 * HOUR);
  await readCompany(t.deps, "AAPL", 6 * HOUR);
  assertEquals(t.calls.slice(5), ["submissions", "facts", "submissions"]);
});

Deno.test("company: a copy from before the sales by quarter is read once more, also when there are none", async () => {
  const t = setup();
  const read = async () => {
    t.calls.length = 0;
    const res = await readCompany(t.deps, "AAPL", 6 * HOUR);
    return res.kind === "found" ? res.row?.quarters : undefined;
  };
  // One year and no quarters: an empty list, and that is remembered.
  assertEquals(await read(), []);
  t.advance(48 * HOUR);
  assertEquals([await read(), t.calls], [[], ["submissions"]]);

  const { quarters: _, ...old } = t.rows.get("AAPL")!;
  t.rows.set("AAPL", old);
  t.state.facts = factsFile({ Revenues: reportsOf(calendarQuarters(2025, [1, 2, 3, 4])) });
  // Not due yet: shown as it is.
  t.advance(HOUR);
  assertEquals([await read(), t.calls], [undefined, []]);
  // Due, but the numbers cannot be read: tried again at the next read.
  t.advance(6 * HOUR);
  t.state.factsDown = true;
  assertEquals([await read(), t.calls], [undefined, ["submissions", "facts"]]);
  t.advance(6 * HOUR);
  t.state.factsDown = false;
  assertEquals([(await read())?.map((q) => q.sales), t.calls], [[1, 2, 3, 4], ["submissions", "facts"]]);
  t.advance(6 * HOUR);
  assertEquals([(await read())?.length, t.calls], [4, ["submissions"]]);
});

Deno.test("company: the quarters are kept inside the key numbers and never sent with them", () => {
  const facts = factsFile({ Revenues: reportsOf(calendarQuarters(2025, [1, 2, 3, 4])) });
  const keyNumbers = keyNumbersFrom(facts);
  const quarters = salesQuartersFrom(facts);
  const saved = JSON.parse(numbersToJson({ keyNumbers, quarters })!);
  assertEquals([saved.currency, saved.quarters.length], ["USD", 4]);
  assertEquals(numbersFromJson(saved), { keyNumbers, quarters });
  // An older copy, and a company without numbers.
  assertEquals(numbersFromJson(JSON.parse(numbersToJson({ keyNumbers })!)), { keyNumbers });
  // So are the stress figures; "none" is remembered too.
  const none = { keyNumbers, quarters, stress: null };
  assertEquals(numbersFromJson(JSON.parse(numbersToJson(none)!)), none);
  assertEquals([numbersToJson({ keyNumbers: null, quarters: [] }), numbersFromJson(null)], [null, {
    keyNumbers: null,
  }]);
});

Deno.test("company: a copy from before the history is read again at once, only for who asks for the history", async () => {
  const t = setup();
  await readCompany(t.deps, "AAPL", 6 * HOUR);
  const { history, quarterHistory, ...old } = t.rows.get("AAPL")!;
  assertEquals(quarterHistory, null);
  assertEquals(history?.years.map((y) => [y.fiscal_year, y.revenue, y.debt]), [[2026, 100, null]]);
  t.rows.set("AAPL", old);
  t.advance(HOUR);
  t.calls.length = 0;
  await readCompany(t.deps, "AAPL", 6 * HOUR);
  assertEquals(t.calls, []);
  const res = await readCompany(t.deps, "AAPL", 6 * HOUR, { withHistory: true });
  assertEquals([t.calls, res.kind === "found" && res.row?.history], [["submissions", "facts"], history]);
  // Kept inside the key numbers, like the quarters, and never sent with them.
  const row = t.rows.get("AAPL")!;
  assertEquals(numbersFromJson(JSON.parse(numbersToJson(row)!)).history, history);
  assertEquals("history" in numbersFromJson(JSON.parse(numbersToJson(row)!)).keyNumbers!, false);
  t.calls.length = 0;
  await readCompany(t.deps, "AAPL", 6 * HOUR, { withHistory: true });
  assertEquals(t.calls, []);
});

Deno.test("company: a copy from before the check figures is read again at once, only for who asks for them", async () => {
  const t = setup();
  await readCompany(t.deps, "AAPL", 6 * HOUR);
  const { checks, ...old } = t.rows.get("AAPL")!;
  assertEquals([checks?.period_end, checks?.metrics.length], ["2026-09-26", 6]);
  t.rows.set("AAPL", old);
  t.advance(HOUR);
  t.calls.length = 0;
  await readCompany(t.deps, "AAPL", 6 * HOUR, { withHistory: true });
  assertEquals(t.calls, []);
  await readCompany(t.deps, "AAPL", 6 * HOUR, { withChecks: true });
  const row = t.rows.get("AAPL")!;
  assertEquals([t.calls, row.checks], [["submissions", "facts"], checks]);
  // Kept inside the key numbers and never sent with them. "None" is remembered too.
  const kept = numbersFromJson(JSON.parse(numbersToJson(row)!));
  assertEquals([kept.checks, "checks" in kept.keyNumbers!], [checks, false]);
  assertEquals(numbersFromJson(JSON.parse(numbersToJson({ ...row, checks: null })!)).checks, null);
});

Deno.test("company: a copy from before the figures were corrected is read again at once, and only once", async () => {
  const t = setup();
  t.advance(Date.parse(FIGURES_FIXED_AT) - HOUR - t.deps.now().getTime());
  const read = async () => {
    t.calls.length = 0;
    const res = await readCompany(t.deps, "AAPL", 6 * HOUR);
    return [res.kind === "found" && res.row?.keyNumbers?.years.at(-1)?.revenue, ...t.calls];
  };
  assertEquals(await read(), [100, "submissions", "facts"]);
  t.state.facts = facts(120);
  assertEquals(await read(), [100]);
  // The correction is live, an hour later. The SEC cannot be read: the older copy stays, and the next read tries again.
  t.advance(HOUR);
  t.state.factsDown = true;
  assertEquals(await read(), [100, "submissions", "facts"]);
  t.state.factsDown = false;
  assertEquals(await read(), [120, "submissions", "facts"]);
  assertEquals(await read(), [120]);
});

Deno.test("company: a copy without numbers is read again once the number before is known (Exxon, 2026)", async () => {
  const revenue = async (cik: string) => {
    const t = setup();
    t.deps.store.company = () => Promise.resolve({ name: "Exxon", exchange: "NYSE", cik });
    t.advance(Date.parse(FIGURES_FIXED_AT) + HOUR - t.deps.now().getTime());
    t.state.facts = { facts: {} };
    await readCompany(t.deps, "XOM", HOUR);
    t.advance(2 * HOUR);
    t.state.facts = facts(100);
    const res = await readCompany(t.deps, "XOM", HOUR);
    return res.kind === "found" && res.row?.keyNumbers?.years.at(-1)?.revenue;
  };
  assertEquals([await revenue("2115436"), await revenue("320193")], [100, undefined]);
});

Deno.test("company: a corrected report is listed, read for its numbers, and not alerted", async () => {
  const t = setup();
  await readCompany(t.deps, "AAPL", HOUR);
  t.advance(48 * HOUR);
  const fix = "0000320193-26-000030";
  t.state.submissions = submissions([[fix, "10-K/A", "", "2026-12-24T08:00:00.000Z"], [
    K,
    "10-K",
    "",
    "2026-11-03T08:00:00.000Z",
  ]]);
  t.state.facts = facts(90);
  const res = await readCompany(t.deps, "AAPL", HOUR);
  const row = res.kind === "found" ? res.row : undefined;
  assertEquals(row?.filings[0].title, "Corrected yearly report (10-K/A)");
  assertEquals([row?.numbersAccession, row?.keyNumbers?.years[0].revenue], [fix, 90]);
  assertEquals(row?.filings.map(isAlertWorthy), [false, true]);
});

Deno.test("company: the SEC being down keeps the older copy, or says there is nothing yet", async () => {
  const t = setup();
  t.state.down = true;
  const empty = await readCompany(t.deps, "AAPL", HOUR);
  assertEquals(empty, {
    kind: "found",
    name: "AAPL registry name",
    exchange: "NASDAQ",
    row: undefined,
    stale: true,
  });
  t.state.down = false;
  t.state.factsDown = true;
  const partial = await readCompany(t.deps, "AAPL", HOUR);
  assertEquals(partial.kind === "found" && [partial.row?.filings.length, partial.row?.keyNumbers], [2, null]);
  // The numbers are tried again at the next read.
  t.advance(2 * HOUR);
  t.state.factsDown = false;
  const full = await readCompany(t.deps, "AAPL", HOUR);
  assertEquals(full.kind === "found" && full.row?.keyNumbers?.years.length, 1);
  t.advance(2 * HOUR);
  t.state.down = true;
  const older = await readCompany(t.deps, "AAPL", HOUR);
  assertEquals(older.kind === "found" && [older.stale, older.row?.filings.length], [true, 2]);
});

Deno.test("company: unknown ticker, and a company without an SEC number", async () => {
  const t = setup();
  assertEquals((await readCompany(t.deps, "NOPE", HOUR)).kind, "unknown");
  const res = await readCompany(t.deps, "NOCIK", HOUR);
  assertEquals(res.kind === "found" && [res.row, res.stale], [undefined, false]);
  assertEquals(t.calls, []);
});

Deno.test("SEC client: a company with a new number is read under both (Sysco, 2026)", async () => {
  const [now, then] = ["0002134688", "0000096021"];
  const report = "0000096021-26-000050";
  const files: Record<string, unknown> = {
    [`submissions/CIK${now}`]: {
      ...submissions([["0001104659-26-137625", "8-K", "2.02", "2026-12-16T12:00:00.000Z"]]),
      name: "Sysco Holdings Corp",
    },
    [`submissions/CIK${then}`]: submissions([[report, "10-Q", "", "2026-11-04T12:00:00.000Z"]]),
    [`companyfacts/CIK${now}`]: { facts: {} },
    [`companyfacts/CIK${then}`]: factsFile({ Revenues: reportsOf(calendarQuarters(2023, [1, 2, 3, 4])) }),
  };
  const asked: string[] = [];
  const client = secClient((url) => {
    const file = /(submissions|companyfacts)\/CIK\d+/.exec(url)![0];
    asked.push(file);
    return Promise.resolve(new Response(JSON.stringify(files[file] ?? {})));
  });
  const listed = await client.submissions(now);
  assertEquals((listed as { name: string }).name, "Sysco Holdings Corp");
  assertEquals(filingsFrom(listed, now).map((f) => /data\/\d+/.exec(f.url)![0]), [
    "data/2134688",
    "data/96021",
  ]);
  assertEquals(keyNumbersFrom(await client.companyFacts(now))?.years.map((y) => y.revenue), [10]);
  await client.companyFacts("0000320193");
  assertEquals(asked, [...Object.keys(files), "companyfacts/CIK0000320193"]);
});

Deno.test("SEC client: 404 facts is an answer, other errors and broken JSON are not", async () => {
  const answer = (body: string, status: number) =>
    secClient(() => Promise.resolve(new Response(body, { status })));
  assertEquals(await answer("", 404).companyFacts("1"), null);
  for (
    const bad of [
      answer("", 403),
      answer("<html>", 200),
      secClient(() => Promise.reject(new Error("net"))),
    ]
  ) {
    let caught: unknown;
    await bad.companyFacts("1").catch((err) => caught = err);
    assertEquals(caught instanceof SecError, true);
  }
  assertEquals([cik10(320193), cik10("0000320193"), cik10("x"), cik10(undefined)], [
    "0000320193",
    "0000320193",
    undefined,
    undefined,
  ]);
});

function sweepSetup() {
  const t = setup();
  const store = new MemoryEvaluatorStore();
  const pushed: string[] = [];
  const push: PushSender = {
    mode: "test",
    send: (targets, payload) => {
      for (const target of targets) pushed.push(`${target.userId}: ${payload.title}`);
      return Promise.resolve({
        attempted: targets.length,
        delivered: targets.length,
        failed: 0,
        skipped: 0,
        invalidTargets: [],
      });
    },
  };
  for (const id of ["early", "late", "off"]) {
    store.users.push({ id, email: `${id}@device.thesis.invalid`, verified: true });
    store.devices.push({ userId: id, installationId: `i-${id}`, deviceToken: `t-${id}` });
  }
  store.preferences.push({ userId: "off", type: "filing_change", enabled: false } as never);
  const checked: string[] = [];
  const follows: FollowStore = {
    dueTickers: (_before, limit) => Promise.resolve(["AAPL"].slice(0, limit)),
    markChecked: (ticker) => {
      checked.push(ticker);
      return Promise.resolve();
    },
    followers: () =>
      Promise.resolve([
        { userId: "early", since: "2026-12-01T00:00:00.000Z" },
        { userId: "late", since: "2026-12-22T10:00:00.000Z" },
        { userId: "off", since: "2026-12-01T00:00:00.000Z" },
      ]),
  };
  const checks = memoryChecks(() => t.deps.now().toISOString().slice(0, 10));
  const deps = {
    ...t.deps,
    follows,
    checks: checks.store,
    alerts: makeDeps(store, { push, now: t.deps.now }),
    pause: () => Promise.resolve(),
  };
  return { ...t, sweep: () => sweepFilings(deps), store, pushed, follows, checked, checks };
}

Deno.test("company: numbers that reach the SEC's file weeks late are looked for once a day, not for ever", async () => {
  const t = setup();
  const file = (sales: number[]) => factsFile({ Revenues: reportsOf(calendarQuarters(2025, sales)) });
  t.state.facts = file([10, 10, 10, 10, 11, 11]); // to 30 June 2026
  t.state.submissions = submissions([["0000320193-26-000020", "10-Q", "", "2026-12-21T14:00:00.000Z"]]); // to 26 September
  const reads = () => t.calls.filter((c) => c.startsWith("facts")).length;
  const read = async () => {
    const got = await readCompany(t.deps, "AAPL", HOUR);
    return got.kind === "found" && [got.row?.checks?.period_end, numbersBehind(got.row!)];
  };
  assertEquals(await read(), ["2026-06-30", true]);
  for (let day = 1; day <= 5; day++) {
    t.advance(12 * HOUR);
    await read();
    t.advance(12 * HOUR);
    await read();
    assertEquals(reads(), 1 + day);
  }
  t.state.facts = file([10, 10, 10, 10, 11, 11, 12]);
  t.advance(24 * HOUR);
  assertEquals([await read(), reads()], [["2026-09-30", false], 7]);
  t.advance(48 * HOUR);
  await read();
  assertEquals(reads(), 7);

  // A mistyped year in the list of filings (2062) is not a newer report.
  const [filing] = filingsFrom(t.state.submissions, "0000320193");
  const checks = { period_end: "2026-09-26" } as unknown as CompanySecRow["checks"];
  assertEquals(numbersBehind({ checks, filings: [{ ...filing, period_end: "2062-12-31" }] }), false);

  const never = setup();
  never.state.facts = file([10, 10, 10, 10, 11, 11]);
  never.state.submissions = submissions([["0000320193-26-000020", "10-Q", "", "2026-08-01T14:00:00.000Z"]]);
  await readCompany(never.deps, "AAPL", HOUR);
  never.advance(48 * HOUR);
  await readCompany(never.deps, "AAPL", HOUR);
  assertEquals(never.calls.filter((c) => c.startsWith("facts")).length, 1);
});

Deno.test("sweep: followers hear of a new filing once; not those who followed later or turned it off", async () => {
  const t = sweepSetup();
  const first = await t.sweep();
  assertEquals(first, { companies: 1, unavailable: 0, alerts: 1, more: false });
  assertEquals(t.pushed, ["early: AAPL: Company news (8-K): results of operations"]);
  assertEquals(t.store.alerts.length, 1);
  assertEquals(t.store.alerts[0].context.ticker, "AAPL");
  assertEquals(t.store.alerts[0].deliveryState, "sent");
  const { title, body, reasonText } = t.store.alerts[0];
  assertNewWords([title, body, reasonText], "the alert about a new filing");
  assertEquals(t.checked, ["AAPL"]);
  // The November annual report is too old to alert, and a second sweep repeats nothing.
  t.advance(3 * HOUR);
  assertEquals((await t.sweep()).alerts, 0);
  assertEquals(t.pushed.length, 1);
});

Deno.test("sweep: stops early when the SEC refuses every call", async () => {
  const t = sweepSetup();
  t.state.down = true;
  t.follows.dueTickers = () => Promise.resolve(Array.from({ length: 41 }, () => "MSFT"));
  assertEquals(await t.sweep(), { companies: 0, unavailable: 5, alerts: 0, more: false });
  assertEquals(t.checked, []);
});

Deno.test("sweep: a filing somebody already opened in the app is still told to the followers", async () => {
  const t = sweepSetup();
  await readCompany(t.deps, "AAPL", HOUR);
  assertEquals((await t.sweep()).alerts, 1);
  assertEquals(t.checked, ["AAPL"]);
});

Deno.test("sweep: reads the numbers of a few companies a call and leaves the rest for the next", async () => {
  const t = sweepSetup();
  t.deps.store.company = (ticker) => Promise.resolve({ name: ticker, exchange: "NYSE", cik: "1" });
  const all = Array.from({ length: 12 }, (_, i) => `C${i}`);
  t.follows.dueTickers = () => Promise.resolve(all.filter((ticker) => !t.checked.includes(ticker)));
  const first = await t.sweep();
  assertEquals([first.companies, first.more], [8, true]);
  const second = await t.sweep();
  assertEquals([second.companies, second.more, t.checked], [4, false, all]);
});

Deno.test("sweep: a person with checks hears of new results when the numbers are there, without following", async () => {
  const t = sweepSetup();
  t.follows.followers = () => Promise.resolve([]);
  const file = (sales: number[]) => factsFile({ Revenues: reportsOf(calendarQuarters(2025, sales)) });
  t.state.facts = file([10, 10, 10, 10, 11, 11]);
  await t.checks.store.save("early", "AAPL", [check("sales_growth", "above", 5)], "2026-06-30");
  assertEquals((await t.sweep()).alerts, 0);

  // The report is out, but the numbers file does not have it yet.
  t.advance(3 * HOUR);
  t.state.submissions = submissions([["0000320193-26-000020", "10-Q", "", "2026-12-22T14:00:00.000Z"]]);
  assertEquals((await t.sweep()).alerts, 0);
  t.state.facts = file([10, 10, 10, 10, 11, 11, 10.2]);
  t.advance(24 * HOUR);
  assertEquals((await t.sweep()).alerts, 1);
  t.advance(24 * HOUR);
  assertEquals((await t.sweep()).alerts, 0);
  assertEquals(t.pushed, ["early: AAPL: your check does not hold"]);
  assertEquals(t.store.alerts[0].body, "Sales growth was 2%, below your 5%.");
});

Deno.test("periods: while the SEC's numbers cannot be read, a year that is not in the list may still exist", async () => {
  const t = setup();
  t.state.facts = factsFile({ Revenues: reportsOf(calendarQuarters(2024, [1, 2, 3, 4, 5, 6, 7, 8])) });
  t.state.factsDown = true;
  const read = async () => {
    const found = await companyPeriods("AAPL", t.deps);
    return [found?.newest, found?.stale];
  };
  assertEquals(await read(), [null, true]);
  // The kept copy says so too.
  assertEquals([await read(), t.calls], [[null, true], ["submissions", "facts"]]);
  t.state.factsDown = false;
  t.advance(7 * HOUR);
  assertEquals(await read(), ["2025-FY", false]);
});

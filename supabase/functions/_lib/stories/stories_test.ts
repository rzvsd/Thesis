import { assert, assertEquals } from "jsr:@std/assert@1.0.13";
import { storiesRoutes } from "../../api/features/stories/index.ts";
import type { RouteContext } from "../../api/router.ts";
import type { HistoryYear } from "../sec/history.ts";
import type { CompanySecRow } from "../sec/store.ts";
import { nextFact, storyFacts, type Told } from "./facts.ts";
import type { StoryRow } from "./store.ts";
import { type NewStory, saveStory, type StoriesDeps, storiesFor, storyWork } from "./stories.ts";

const NOW = new Date("2026-12-27T07:00:00Z");
const WEEK = "2026-12-27";
const REPORT = "https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/aapl.htm";

const year = (fiscal_year: number, revenue: number | null, net_income: number | null): HistoryYear => ({
  fiscal_year,
  period_end: `${fiscal_year}-09-26`,
  filed: null,
  recounted_since: 0,
  revenue,
  net_income,
  gross_margin: 45,
  operating_margin: null,
  free_cash_flow: null,
  cash: 50e9,
  debt: 80e9,
  shares: null,
  eps: null,
});

const row = (years = [year(2022, 400e9, 100e9), year(2023, 390e9, 97e9), year(2024, 410e9, 123e9)]) => ({
  ticker: "AAPL",
  cik: "0000320193",
  companyName: "Apple Inc.",
  filings: [{
    accession: "0000320193-26-000001",
    form: "10-K",
    title: "Yearly report (10-K)",
    accepted_at: "2024-10-30T10:00:00Z",
    period_end: "2024-09-26",
    url: REPORT,
  }],
  filingsFetchedAt: NOW.toISOString(),
  keyNumbers: { currency: "USD", years: [], quarter: null },
  history: { currency: "USD", years },
  quarterHistory: null,
  numbersAccession: null,
  numbersFetchedAt: null,
  resultsDates: [],
} as CompanySecRow);

function deps(over: Partial<StoriesDeps> = {}) {
  const stored: StoryRow[] = [];
  const d: StoriesDeps = {
    now: () => NOW,
    sec: {
      submissions: () => Promise.reject(new Error("no")),
      companyFacts: () => Promise.reject(new Error("no")),
    },
    store: {
      get: (t) => Promise.resolve(t === "AAPL" ? row() : undefined),
      company: (t) =>
        Promise.resolve(t === "AAPL" ? { name: "Apple Inc.", exchange: "Nasdaq", cik: "320193" } : undefined),
      save: () => Promise.resolve(),
    },
    insiders: { get: () => Promise.resolve(undefined) },
    insidersOn: () => false,
    stories: {
      waiting: (_week, after) => Promise.resolve(["AAPL", "GONE"].filter((t) => t > after)),
      told: () => Promise.resolve([]),
      add: (r) => Promise.resolve(stored.push(r) > 0),
      companiesOf: (user) => Promise.resolve(user === "u1" ? ["AAPL"] : []),
      since: (tickers) => Promise.resolve(stored.filter((s) => tickers.includes(s.ticker))),
    },
    ...over,
  };
  return { d, stored };
}

const story = (change: Partial<NewStory> = {}): NewStory => ({
  ticker: "AAPL",
  week: WEEK,
  fact_key: "kept:2024-09-26",
  report_url: null,
  headline: "Apple keeps 30 cents of every dollar it sells.",
  text: "In 2022 it kept 25 cents of every dollar, so more is left as profit now.",
  figure: "99%",
  model: "m",
  dry_run: false,
  ...change,
});

Deno.test("facts come from reported numbers only, and a missing year breaks the row of years", () => {
  const facts = storyFacts("Apple", row(), null);
  const kept = facts.find((f) => f.topic === "kept")!;
  assertEquals(kept.figure, "30¢");
  assertEquals(kept.bars?.map((b) => b.text), ["25¢", "25¢", "30¢"]);
  assertEquals(kept.way, "up");
  assertEquals(kept.source, { title: "Yearly report (10-K)", url: REPORT, date: "2024-10-30" });
  assert(facts.some((f) => f.topic === "cash_debt"));
  assert(!facts.some((f) => f.topic === "cash_left"));

  const gap = storyFacts(
    "Apple",
    row([year(2020, 1e9, 1e8), year(2022, 1e9, 1e8), year(2024, 1e9, 1e8)]),
    null,
  );
  assert(!gap.some((f) => f.topic === "kept"));
  const lost = storyFacts("X", row([year(2022, 1e9, 1e8), year(2023, 1e9, 0), year(2024, 1e9, -2e8)]), null);
  assertEquals(lost.find((f) => f.topic === "kept")?.figure, "-20¢");
  assert(lost.find((f) => f.topic === "kept")!.facts.includes("it lost 20 cents for every dollar"));
  assertEquals(storyFacts("X", { ...row(), history: null }, null), []);
});

Deno.test("a fact is not told twice, and comes back only after half a year when nothing else is left", () => {
  const facts = storyFacts("Apple", row(), null);
  const seen: Told[] = [];
  for (let i = 0; i < facts.length; i++) {
    const next = nextFact("AAPL", [...facts], seen, WEEK)!;
    assert(!seen.some((s) => s.key === next.key));
    seen.push({ key: next.key, week: WEEK });
  }
  assertEquals(nextFact("AAPL", facts, seen, WEEK), null);
  assertEquals(nextFact("AAPL", facts, seen, "2027-06-20"), null);
  assert(nextFact("AAPL", facts, seen, "2027-07-04"));
});

Deno.test("the work list names each company's subject, and skips one that is not known", async () => {
  const work = await storyWork(deps().d, "");
  assertEquals([work.week, work.next, work.companies.length], [WEEK, null, 1]);
  assertEquals([work.companies[0].name, work.companies[0].first], ["Apple", "fact"]);
  assertEquals(work.companies[0].report?.url, REPORT);
  const { d } = deps();
  d.stories.told = () =>
    Promise.resolve([{ week: "2026-12-20", key: "kept:2024-09-26", headline: "Old one." }]);
  const next = (await storyWork(d, "")).companies[0];
  assertEquals([next.first, next.told], ["report", ["Old one."]]);
  assert(next.fact?.topic !== "kept");
});

Deno.test("a story is stored with the server's own number, bars and source", async () => {
  const { d, stored } = deps();
  const saved = await saveStory(d, story());
  assert(saved.ok && saved.stored);
  assertEquals([stored[0].figure, stored[0].name, stored[0].bars?.length], ["30¢", "Apple", 3]);
  const mine = await storiesFor(d, "u1");
  assertEquals([mine.next_on, mine.companies, mine.stories[0].id], ["2027-01-03", 1, `AAPL:${WEEK}`]);
  assertEquals(await storiesFor(d, "u2"), { next_on: "2027-01-03", companies: 0, stories: [] });
});

Deno.test("a story with a wrong number, week, way or report is refused, and a test stores nothing", async () => {
  const { d, stored } = deps();
  const problem = async (change: Partial<NewStory>) => {
    const saved = await saveStory(d, story(change));
    return saved.ok ? "" : saved.problem;
  };
  assert((await problem({ headline: "Apple keeps 31 cents of every dollar it sells." })).includes("31"));
  assert((await problem({ week: "2026-12-20" })).includes("week"));
  assert(
    (await problem({ text: "In 2022 it kept 25 cents of every dollar, so profit fell since then." }))
      .includes("up"),
  );
  assert((await problem({ fact_key: "nothing:1" })).includes("fact"));
  assert((await problem({ fact_key: null, report_url: "https://evil.example/x.htm" })).includes("report"));
  assert((await problem({ fact_key: null, report_url: REPORT, figure: "44%" })).includes("figure"));
  assertEquals(await problem({ fact_key: null, report_url: REPORT, figure: "30¢" }), "");
  assertEquals(stored.length, 1);
  const test = await saveStory(d, story({ dry_run: true }));
  assert(test.ok && !test.stored);
  assertEquals(stored.length, 1);
});

Deno.test("the routes check what they are given", async () => {
  const routes = storiesRoutes(deps().d, () => Promise.resolve(null));
  const save = routes.find((r) => r.method === "POST")!;
  assertEquals([save.auth, routes.find((r) => r.path === "/internal/stories/work")!.auth], [
    "internal",
    "internal",
  ]);
  assertEquals(routes.find((r) => r.path === "/v1/stories")!.auth, "user");
  const send = (body: unknown) =>
    save.handler(
      {
        req: new Request("http://x", { method: "POST", body: JSON.stringify(body) }),
      } as unknown as RouteContext,
    );
  assertEquals((await send({ ticker: "AAPL", week: WEEK })).status, 422);
  assertEquals((await send(story())).status, 200);
  const refused = await send(
    story({ text: "It is a bargain and it kept 25 cents of every dollar in 2022." }),
  );
  assertEquals([refused.status, (await refused.json()).error], [422, "story_refused"]);
});

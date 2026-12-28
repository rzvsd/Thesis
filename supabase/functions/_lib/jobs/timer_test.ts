import { assertEquals } from "jsr:@std/assert@1.0.13";
import { startDueJobs } from "./timer.ts";

type Call = { method: string; url: URL; body: unknown };

// A GitHub that knows how many runs each workflow has, and counts the ones the timer starts.
function fakeGithub(runs: Record<string, number> = {}, broken: Record<string, number> = {}) {
  const calls: Call[] = [];
  const fetchFn = ((input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const workflow = /workflows\/([^/]+)\//.exec(url.pathname)![1];
    if (broken[method]) return Promise.resolve(new Response("no", { status: broken[method] }));
    if (method === "GET") return Promise.resolve(Response.json({ total_count: runs[workflow] ?? 0 }));
    runs[workflow] = (runs[workflow] ?? 0) + 1;
    return Promise.resolve(new Response(null, { status: 204 }));
  }) as typeof fetch;
  return { fetchFn, calls };
}

const at = (time: string, github = fakeGithub()) =>
  startDueJobs({ now: new Date(time), token: "tok", repo: "o/r", fetchFn: github.fetchFn });

Deno.test("the daily job starts at 06:30 in New York, in winter and in summer", async () => {
  const winter = fakeGithub({ "rebuild-iex.yml": 1 });
  assertEquals((await at("2026-12-28T11:29:59Z", winter)).started, []);
  assertEquals((await at("2026-12-28T11:30:05Z", winter)).started, ["rebuild-daily.yml"]);
  const start = winter.calls.at(-1)!;
  assertEquals(start.url.pathname, "/repos/o/r/actions/workflows/rebuild-daily.yml/dispatches");
  assertEquals(start.body, { ref: "main", inputs: { force: "false" } });

  assertEquals((await at("2027-07-05T10:15:00Z")).started, []); // Monday, 06:15 in New York
  assertEquals((await at("2027-07-05T10:30:00Z")).started, ["rebuild-daily.yml"]);
});

Deno.test("a job that was started since it was due is not started again", async () => {
  const github = fakeGithub();
  assertEquals((await at("2026-12-28T11:30:05Z", github)).started, ["rebuild-daily.yml"]);
  const again = await at("2026-12-28T11:45:05Z", github);
  assertEquals(again, { started: [], already_started: ["rebuild-daily.yml"], failed: [] });
  const asked = github.calls.filter((call) => call.method === "GET").at(-1)!.url.searchParams;
  assertEquals(asked.get("event"), "workflow_dispatch");
  assertEquals(asked.get("created"), ">=2026-12-28T11:30:00.000Z");
  assertEquals(github.calls.filter((call) => call.method === "POST").length, 1);
});

Deno.test("a start that failed is tried again for two hours, then left to GitHub's own timer", async () => {
  assertEquals((await at("2026-12-28T11:30:05Z", fakeGithub({}, { POST: 503 }))).failed, [
    "rebuild-daily.yml",
  ]);
  assertEquals((await at("2026-12-28T11:30:05Z", fakeGithub({}, { GET: 401 }))).failed, [
    "rebuild-daily.yml",
  ]);
  assertEquals((await at("2026-12-28T13:15:00Z")).started, ["rebuild-daily.yml"]);
  assertEquals((await at("2026-12-28T13:30:00Z")).started, []);
});

Deno.test("fund prices are read three times a morning, Tuesday to Saturday, and not when the funds are off", async () => {
  const wednesday = fakeGithub({ "rebuild-news.yml": 1 });
  assertEquals((await at("2026-12-30T07:30:00Z", wednesday)).started, []);
  assertEquals((await at("2026-12-30T07:45:00Z", wednesday)).started, ["rebuild-iex.yml"]);
  assertEquals(wednesday.calls.at(-1)!.body, { ref: "main" });
  const asked = fakeGithub();
  await at("2026-12-30T09:15:00Z", asked);
  assertEquals(asked.calls[0].url.searchParams.get("created"), ">=2026-12-30T09:15:00.000Z");
  assertEquals((await at("2026-12-30T10:30:00Z", fakeGithub({ "rebuild-news.yml": 1 }))).started, [
    "rebuild-iex.yml",
  ]);

  assertEquals((await at("2026-12-28T07:45:00Z")).started, []); // Monday
  assertEquals((await at("2027-01-02T07:45:00Z")).started, ["rebuild-iex.yml"]); // Saturday
  // Sunday
  assertEquals((await at("2027-01-03T07:45:00Z", fakeGithub({ "rebuild-stories.yml": 1 }))).started, []);
  assertEquals((await at("2027-01-02T11:30:00Z", fakeGithub({ "rebuild-iex.yml": 1 }))).started, []);

  Deno.env.set("IEX_FUNDS", "off");
  try {
    assertEquals((await at("2026-12-30T07:45:00Z")).started, []);
  } finally {
    Deno.env.delete("IEX_FUNDS");
  }
});

Deno.test("the early Pulse starts at 06:30 in Bucharest and again after the fund prices", async () => {
  assertEquals((await at("2026-12-29T04:15:00Z")).started, []); // Tuesday, winter
  const winter = fakeGithub();
  assertEquals((await at("2026-12-29T04:30:05Z", winter)).started, ["rebuild-news.yml"]);
  assertEquals(winter.calls.at(-1)!.body, { ref: "main" });
  assertEquals((await at("2027-07-06T03:30:05Z")).started, ["rebuild-news.yml"]); // Tuesday, summer

  for (const time of ["08:00", "09:30"]) {
    const github = fakeGithub({ "rebuild-iex.yml": 1 });
    assertEquals((await at(`2026-12-29T${time}:05Z`, github)).started, ["rebuild-news.yml"]);
    const asked = github.calls.find((call) => call.url.pathname.includes("rebuild-news"))!;
    assertEquals(asked.url.searchParams.get("created"), `>=2026-12-29T${time}:00.000Z`);
  }
  // Monday already has Friday's prices, and the weekend has no issue.
  assertEquals((await at("2026-12-28T04:30:05Z")).started, ["rebuild-news.yml"]);
  assertEquals((await at("2026-12-28T08:00:05Z")).started, []);
  assertEquals((await at("2027-01-02T04:30:05Z")).started, []);
});

Deno.test("without a GitHub token the timer says so and calls nobody", async () => {
  Deno.env.delete("GITHUB_DISPATCH_TOKEN");
  const github = fakeGithub();
  const result = await startDueJobs({ now: new Date("2026-12-28T11:30:05Z"), fetchFn: github.fetchFn });
  assertEquals(result.failed, ["rebuild-daily.yml"]);
  assertEquals(github.calls.length, 0);
});

Deno.test("the company stories start on Sunday morning, for real and once", async () => {
  const github = fakeGithub();
  assertEquals((await at("2026-12-27T07:00:05Z", github)).started, ["rebuild-stories.yml"]);
  assertEquals(github.calls.at(-1)!.body, { ref: "main", inputs: { dry_run: "false" } });
  assertEquals((await at("2026-12-27T07:15:05Z", fakeGithub({ "rebuild-stories.yml": 1 }))).started, []);
  assertEquals((await at("2026-12-26T07:00:05Z")).started, []);
  assertEquals((await at("2026-12-28T07:00:05Z")).started, []);
});

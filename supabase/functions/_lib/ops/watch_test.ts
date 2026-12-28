// The watch: which numbers count as a problem, and that one problem gives one alarm (DECISIONS D16).
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { alarmUrl, postAlarm, type Problem } from "./alarm.ts";
import { quietNumbers } from "./testing.ts";
import { CALENDAR_UNTIL } from "../today/calendar_data.ts";
import {
  CALENDAR_WARN_DAYS,
  DB_WARN_BYTES,
  findProblems,
  pgWatchDeps,
  pulseDue,
  runWatch,
  type WatchDeps,
  watchQuietly,
} from "./watch.ts";

// A Monday. Morning markets is due at 06:30 in New York, which is 11:30 UTC in winter.
const MONDAY_NOON = new Date("2026-12-28T13:00:00.000Z");
const keys = (problems: Problem[]) => problems.map((p) => p.key);

Deno.test("quiet numbers give no problem", () => {
  assertEquals(findProblems(quietNumbers(), MONDAY_NOON), []);
});

Deno.test("Morning markets is late one hour after it was due, on weekdays only", () => {
  assertEquals(pulseDue(MONDAY_NOON), "2026-12-28T11:30:00.000Z");
  // Summer time in New York: 06:30 there is 10:30 UTC.
  assertEquals(pulseDue(new Date("2026-07-06T09:00:00.000Z")), "2026-07-06T10:30:00.000Z");
  assertEquals(pulseDue(new Date("2026-12-26T13:00:00.000Z")), undefined); // Saturday
  assertEquals(pulseDue(new Date("2026-12-27T13:00:00.000Z")), undefined); // Sunday

  const old = quietNumbers({ data: { ...quietNumbers().data, lastPulseAt: "2026-12-25T11:31:00.000Z" } });
  // Not late yet at 12:29, late from 12:30.
  assertEquals(findProblems(old, new Date("2026-12-28T12:29:00.000Z")), []);
  assertEquals(keys(findProblems(old, new Date("2026-12-28T12:30:00.000Z"))), ["pulse:2026-12-28"]);
  // Before it is due nothing is said, also with no issue at all.
  const none = quietNumbers({ data: { ...quietNumbers().data, lastPulseAt: null } });
  assertEquals(findProblems(none, new Date("2026-12-28T05:00:00.000Z")), []);
  assertEquals(keys(findProblems(none, MONDAY_NOON)), ["pulse:2026-12-28"]);
  // The weekend has no issue and no alarm.
  assertEquals(findProblems(old, new Date("2026-12-26T13:00:00.000Z")), []);
  // An issue made a little early still counts as today's.
  const early = quietNumbers({ data: { ...quietNumbers().data, lastPulseAt: "2026-12-28T11:10:00.000Z" } });
  assertEquals(findProblems(early, MONDAY_NOON), []);
});

Deno.test("an early Morning markets that is missing gives an alarm, and so does one that missed its last update", () => {
  const made = (at: string) => quietNumbers({ data: { ...quietNumbers().data, lastPulseAt: at } });
  const friday = made("2026-12-25T11:31:00.000Z");
  assertEquals(findProblems(friday, new Date("2026-12-28T05:15:00.000Z")), []);
  assertEquals(keys(findProblems(friday, new Date("2026-12-28T05:30:00.000Z"))), ["pulse_early:2026-12-28"]);
  const early = made("2026-12-28T04:31:00.000Z");
  assertEquals(findProblems(early, new Date("2026-12-28T05:30:00.000Z")), []);
  const [stale] = findProblems(early, MONDAY_NOON);
  assertStringIncludes(stale.title, "missed its last update");
});

Deno.test("failed Deep Dives, the daily limit, a full database and a timer that could not start a job", () => {
  const base = quietNumbers();
  const two = quietNumbers({ deepDives: { ...base.deepDives, failed24h: 2 } });
  assertEquals(findProblems(two, MONDAY_NOON), []);
  const three = quietNumbers({ deepDives: { ...base.deepDives, failed24h: 3 } });
  assertEquals(keys(findProblems(three, MONDAY_NOON)), ["deep_dive_failed:2026-12-28"]);
  assertStringIncludes(findProblems(three, MONDAY_NOON)[0].title, "3 Deep Dives failed");

  const full = quietNumbers({ deepDives: { ...base.deepDives, startedToday: 15 } });
  assertEquals(keys(findProblems(full, MONDAY_NOON)), ["deep_dive_cap:2026-12-28"]);
  assertStringIncludes(findProblems(full, MONDAY_NOON)[0].body, "15 of 15");

  assertEquals(findProblems(quietNumbers({ dbBytes: DB_WARN_BYTES - 1 }), MONDAY_NOON), []);
  const big = findProblems(quietNumbers({ dbBytes: 412 * 1024 * 1024 }), MONDAY_NOON);
  assertEquals(keys(big), ["db_size:2026-12-28"]);
  assertStringIncludes(big[0].body, "412 MB of the 500 MB");

  const timer = findProblems(quietNumbers(), MONDAY_NOON, ["rebuild-daily.yml"]);
  assertEquals(keys(timer), ["timer:2026-12-28"]);
  assertStringIncludes(timer[0].body, "rebuild-daily.yml");
});

Deno.test("a new message gives an alarm without its words, and only for a day", () => {
  const message = {
    id: "m-1",
    at: "2026-12-28T12:50:00.000Z",
    kind: "app",
    code: "message",
    text: "My email is someone@example.com and the chart is empty.",
  };
  const problems = findProblems(quietNumbers({ messages: [message] }), MONDAY_NOON);
  assertEquals(keys(problems), ["message:m-1"]);
  assertEquals(JSON.stringify(problems).includes("someone@example.com"), false);
  assertEquals(JSON.stringify(problems).includes("chart"), false);
  // Feedback on a Deep Dive is not a message to us, and an old message is no news.
  assertEquals(findProblems(quietNumbers({ messages: [{ ...message, kind: "report" }] }), MONDAY_NOON), []);
  assertEquals(
    findProblems(quietNumbers({ messages: [{ ...message, at: "2026-12-27T12:00:00.000Z" }] }), MONDAY_NOON),
    [],
  );
});

function fakeDeps(over: Partial<WatchDeps> = {}) {
  const sent: Problem[] = [];
  const marked: string[] = [];
  const base = quietNumbers();
  const deps: WatchDeps = {
    now: () => MONDAY_NOON,
    numbers: () =>
      Promise.resolve(quietNumbers({ deepDives: { ...base.deepDives, failed24h: 4, startedToday: 15 } })),
    testKey: () => Promise.resolve(undefined),
    alreadySent: (asked) => Promise.resolve(new Set(asked.filter((k) => marked.includes(k)))),
    markSent: (key) => {
      marked.push(key);
      return Promise.resolve();
    },
    send: (problem) => {
      sent.push(problem);
      return Promise.resolve(true);
    },
    ...over,
  };
  return { deps, sent, marked };
}

Deno.test("one problem gives one alarm: the second look sends nothing", async () => {
  const { deps, sent, marked } = fakeDeps();
  const first = await runWatch(deps);
  assertEquals(first.problems, ["deep_dive_failed:2026-12-28", "deep_dive_cap:2026-12-28"]);
  assertEquals(first.sent, first.problems);
  assertEquals(marked, first.problems);
  const second = await runWatch(deps);
  assertEquals(second.problems, first.problems);
  assertEquals(second.sent, []);
  assertEquals(sent.length, 2);
});

Deno.test("an alarm that could not be sent is not marked, so the next look tries again", async () => {
  let works = false;
  const { deps, marked } = fakeDeps({ send: () => Promise.resolve(works) });
  assertEquals((await runWatch(deps)).sent, []);
  assertEquals(marked, []);
  works = true;
  assertEquals((await runWatch(deps)).sent.length, 2);
});

Deno.test("with nothing wrong the watch asks for nothing and sends nothing", async () => {
  let asked = 0;
  const { deps, sent } = fakeDeps({
    numbers: () => Promise.resolve(quietNumbers()),
    alreadySent: () => {
      asked++;
      return Promise.resolve(new Set<string>());
    },
  });
  assertEquals(await runWatch(deps), { problems: [], sent: [] });
  assertEquals(asked, 0);
  assertEquals(sent, []);
});

Deno.test("a new alarm address gets one test message, and one more at the start of each month", async () => {
  // Weekend days, so that no Morning markets is due and nothing else is wrong.
  let now = new Date("2026-12-05T12:00:00.000Z");
  let mark = "aaaa1111";
  const { deps, sent, marked } = fakeDeps({
    now: () => now,
    numbers: () => Promise.resolve(quietNumbers()),
    testKey: (at) => Promise.resolve(`test:${mark}:${at.toISOString().slice(0, 7)}`),
  });
  // Nothing is wrong, and still the first look says that alarms are on. It is not listed as a problem.
  assertEquals(await runWatch(deps), { problems: [], sent: ["test:aaaa1111:2026-12"] });
  assertEquals(sent[0].title, "Thesis: alarms are on");
  assertEquals(sent[0].body.includes("Nothing is wrong."), true);
  // Not again in the same month, also not weeks later.
  assertEquals((await runWatch(deps)).sent, []);
  now = new Date("2026-12-27T23:50:00.000Z");
  assertEquals((await runWatch(deps)).sent, []);
  // Next month: once more.
  now = new Date("2027-01-02T00:05:00.000Z");
  assertEquals((await runWatch(deps)).sent, ["test:aaaa1111:2027-01"]);
  assertEquals((await runWatch(deps)).sent, []);
  // Another address: its own first message at once.
  mark = "bbbb2222";
  assertEquals((await runWatch(deps)).sent, ["test:bbbb2222:2027-01"]);
  assertEquals(marked.length, 3);
});

Deno.test("the test message comes before a real problem and does not hide it", async () => {
  const { deps, sent } = fakeDeps({ testKey: () => Promise.resolve("test:aaaa1111:2026-12") });
  const result = await runWatch(deps);
  assertEquals(result.problems, ["deep_dive_failed:2026-12-28", "deep_dive_cap:2026-12-28"]);
  assertEquals(result.sent, ["test:aaaa1111:2026-12", ...result.problems]);
  assertEquals(sent.length, 3);
});

Deno.test("the key of the test message holds a mark of the address and the month, never the address", async () => {
  const before = Deno.env.get("ALARM_URL");
  // The database is not needed for the key.
  const deps = pgWatchDeps(() => {
    throw new Error("no database here");
  }, () => Promise.resolve(quietNumbers()));
  const at = new Date("2026-12-28T12:00:00.000Z");
  try {
    Deno.env.delete("ALARM_URL");
    assertEquals(await deps.testKey(at), undefined);
    Deno.env.set("ALARM_URL", "http://ntfy.example/plain-is-refused");
    assertEquals(await deps.testKey(at), undefined);
    Deno.env.set("ALARM_URL", "https://ntfy.example/thesis-test-topic-one");
    const one = await deps.testKey(at);
    assertEquals(/^test:[0-9a-f]{8}:2026-12$/.test(one ?? ""), true);
    assertEquals(one?.includes("topic"), false);
    assertEquals(await deps.testKey(at), one);
    Deno.env.set("ALARM_URL", "https://ntfy.example/thesis-test-topic-two");
    assertEquals(await deps.testKey(at) === one, false);
  } finally {
    if (before === undefined) Deno.env.delete("ALARM_URL");
    else Deno.env.set("ALARM_URL", before);
  }
});

Deno.test("a watch that breaks does not break the timer", async () => {
  const { deps } = fakeDeps({ numbers: () => Promise.reject(new Error("database is away")) });
  assertEquals(await watchQuietly(deps, []), undefined);
});

Deno.test("the alarm is one plain POST, and only to an https address", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const ok: typeof fetch = (url, init) => {
    calls.push({ url: String(url), init: init ?? {} });
    return Promise.resolve(new Response("ok"));
  };
  const problem = { title: "Thesis: Morning markets is late", body: "It is not there." };
  assertEquals(await postAlarm("https://ntfy.example/topic", problem, ok), true);
  assertEquals(calls[0].url, "https://ntfy.example/topic");
  assertEquals(calls[0].init.method, "POST");
  assertEquals(calls[0].init.body, "It is not there.");
  assertEquals(new Headers(calls[0].init.headers).get("title"), "Thesis: Morning markets is late");
  // A receiver that refuses, or cannot be reached, is a "not sent".
  assertEquals(
    await postAlarm("https://x.example/t", problem, () => Promise.resolve(new Response("", { status: 429 }))),
    false,
  );
  assertEquals(
    await postAlarm("https://x.example/t", problem, () => Promise.reject(new Error("no route"))),
    false,
  );

  const before = Deno.env.get("ALARM_URL");
  try {
    for (
      const bad of [
        "",
        "http://ntfy.sh/topic",
        "not an address",
        "ftp://x.example/t",
        "https://" + "a".repeat(300),
      ]
    ) {
      Deno.env.set("ALARM_URL", bad);
      assertEquals(alarmUrl(), undefined, bad);
    }
    Deno.env.set("ALARM_URL", " https://ntfy.sh/some-long-topic ");
    assertEquals(alarmUrl(), "https://ntfy.sh/some-long-topic");
    Deno.env.delete("ALARM_URL");
    assertEquals(alarmUrl(), undefined);
  } finally {
    if (before === undefined) Deno.env.delete("ALARM_URL");
    else Deno.env.set("ALARM_URL", before);
  }
});

Deno.test("half of the new IDs of a day, and a calendar that runs out", () => {
  const made = (n: number) => findProblems(quietNumbers({ newIds: { made: n, cap: 20_000 } }), MONDAY_NOON);
  assertEquals(made(9_999), []);
  assertEquals(keys(made(10_000)), ["new_ids:2026-12-28"]);
  assertStringIncludes(made(10_000)[0].body, "10000 new IDs");

  const end = Date.parse(CALENDAR_UNTIL);
  // Morning markets is late on these days too, so only the calendar line is looked at.
  const calendar = (days: number) =>
    keys(findProblems(quietNumbers(), new Date(end - days * 86_400_000))).filter((k) =>
      k.startsWith("calendar")
    );
  assertEquals(calendar(CALENDAR_WARN_DAYS + 1), []);
  assertEquals(calendar(CALENDAR_WARN_DAYS), [`calendar:${CALENDAR_UNTIL}`]);
  assertEquals(calendar(-10), [`calendar:${CALENDAR_UNTIL}`]);
});

// The owner's private numbers page (DECISIONS D16): off without a key, closed to a wrong key, and safe to show
// what people wrote.
import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { handle } from "../../app.ts";
import { quietNumbers } from "../../../_lib/ops/testing.ts";
import { OWNER_KEY_MIN_LENGTH, ownerKey } from "../../../_lib/ops/wiring.ts";
import { ctx } from "../../../_lib/store/testing.ts";
import { OWNER_CSP, type OwnerDeps, ownerForm, ownerNumbersPage } from "./owner.ts";

const KEY = "correct-horse-battery-staple-42"; // gitleaks:allow (test key)

function deps(over: Partial<OwnerDeps> = {}) {
  let reads = 0;
  const d: OwnerDeps = {
    key: () => KEY,
    rateLimit: () => Promise.resolve(null),
    numbers: () => {
      reads++;
      return Promise.resolve(quietNumbers());
    },
    now: () => new Date("2026-12-28T13:00:00.000Z"),
    alarmsOn: () => true,
    ...over,
  };
  return { d, reads: () => reads };
}

const post = (key: string | null) =>
  ctx(
    new Request("http://x/owner", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: key === null ? "" : new URLSearchParams({ key }).toString(),
    }),
  );

Deno.test("without a key there is no page, and a short key counts as none", async () => {
  const { d, reads } = deps({ key: () => undefined });
  for (
    const res of [
      await ownerForm(d)(ctx(new Request("http://x/owner"))),
      await ownerNumbersPage(d)(post(KEY)),
    ]
  ) {
    assertEquals(res.status, 404);
    assertEquals(await res.json(), { status: "not_found" });
  }
  assertEquals(reads(), 0);
  // The real setting, through the whole app: not set, so the address answers like any unknown one.
  const before = Deno.env.get("OWNER_PAGE_KEY");
  try {
    Deno.env.delete("OWNER_PAGE_KEY");
    assertEquals((await handle(new Request("http://x/owner"))).status, 404);
    assertEquals((await handle(post(KEY).req)).status, 404);
    Deno.env.set("OWNER_PAGE_KEY", "a".repeat(OWNER_KEY_MIN_LENGTH - 1));
    assertEquals(ownerKey(), undefined);
    Deno.env.set("OWNER_PAGE_KEY", ` ${"a".repeat(OWNER_KEY_MIN_LENGTH)} `);
    assertEquals(ownerKey(), "a".repeat(OWNER_KEY_MIN_LENGTH));
  } finally {
    if (before === undefined) Deno.env.delete("OWNER_PAGE_KEY");
    else Deno.env.set("OWNER_PAGE_KEY", before);
  }
});

Deno.test("the form asks for the key and is never stored by a browser or a search engine", async () => {
  const { d } = deps();
  const res = await ownerForm(d)(ctx(new Request("http://x/owner")));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("cache-control"), "no-store");
  assertEquals(res.headers.get("x-robots-tag"), "noindex");
  assertEquals(res.headers.get("referrer-policy"), "no-referrer");
  assertEquals(res.headers.get("content-security-policy"), OWNER_CSP);
  assertEquals(res.headers.get("x-thesis-csp"), OWNER_CSP);
  const body = await res.text();
  assertStringIncludes(body, '<form method="post" action="/owner">');
  assertStringIncludes(body, 'type="password"');
  assertEquals(body.includes(KEY), false);
});

Deno.test("a wrong, empty or oversized key gets no numbers", async () => {
  const { d, reads } = deps();
  for (const wrong of ["", "nope", KEY + "x", KEY.slice(0, -1), KEY.toUpperCase(), "k".repeat(5000), null]) {
    const res = await ownerNumbersPage(d)(post(wrong));
    assertEquals(res.status, 403, String(wrong).slice(0, 20));
    const body = await res.text();
    assertStringIncludes(body, "That key is not right.");
    assertEquals(body.includes("hidden IDs"), false);
    assertEquals(res.headers.get("cache-control"), "no-store");
  }
  assertEquals(reads(), 0);
});

Deno.test("too many tries are refused before the key is looked at", async () => {
  const { d, reads } = deps({ rateLimit: () => Promise.resolve(new Response("{}", { status: 429 })) });
  assertEquals((await ownerNumbersPage(d)(post(KEY))).status, 429);
  assertEquals((await ownerForm(d)(ctx(new Request("http://x/owner")))).status, 429);
  assertEquals(reads(), 0);
});

Deno.test("the right key shows the numbers, and a message cannot inject markup", async () => {
  const base = quietNumbers();
  const numbers = quietNumbers({
    deepDives: { ...base.deepDives, failed24h: 4 },
    messages: [{
      id: "m-1",
      at: "2026-12-28T12:50:00.000Z",
      kind: "app",
      code: "message",
      text: '<script>alert("x")</script> The chart is empty & slow.',
      appVersion: "1.0.0 (12)",
      osVersion: "Android 16",
    }, {
      id: "m-2",
      at: "2026-12-27T09:00:00.000Z",
      kind: "report",
      code: "bug_report",
      ticker: "KO",
      text: "",
    }],
    wouldPay: {
      ...base.wouldPay,
      comments: [{
        id: "w-1",
        at: "2026-12-26T09:00:00.000Z",
        kind: "report",
        code: "would_pay_no",
        ticker: "KO",
        text: "<b>Too much</b>",
      }],
    },
    alarms24h: [
      { at: "2026-12-28T12:45:00.000Z", key: "deep_dive_failed:2026-12-28" },
      { at: "2026-12-28T12:30:00.000Z", key: "test:aaaa1111:2026-12" },
    ],
  });
  const { d, reads } = deps({ numbers: () => Promise.resolve(numbers), alarmsOn: () => false });
  const res = await ownerNumbersPage(d)(post(KEY));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("cache-control"), "no-store");
  assertEquals(res.headers.get("content-security-policy"), OWNER_CSP);
  const body = await res.text();
  assertEquals(reads(), 0); // this test's own numbers were used
  assertEquals(body.includes(KEY), false);
  // People.
  assertStringIncludes(body, "<b>40</b>hidden IDs in total");
  assertStringIncludes(body, "<b>12</b>phones active today");
  assertStringIncludes(body, "<b>4 of 12</b>came back after a week");
  assertStringIncludes(
    body,
    '<b>3</b>yes</div>\n<div class="tile"><b>2</b>maybe</div>\n<div class="tile"><b>5</b>no</div>',
  );
  assertStringIncludes(body, "About a Deep Dive · would not pay · KO");
  assertStringIncludes(body, "&lt;b&gt;Too much&lt;/b&gt;");
  // Times are shown in the owner's zone: 13:00 UTC is 15:00 in Bucharest in winter.
  assertStringIncludes(body, "As of 28 Dec, 15:00 (Europe/Bucharest)");
  assertStringIncludes(body, "<td>Mon, 28 Dec</td><td>2</td><td>12</td><td>3</td><td>0</td><td>1</td>");
  assertStringIncludes(body, "<b>3 of 15</b>started today (daily limit)");
  assertStringIncludes(body, "<b>52 seconds</b>usual wait");
  assertStringIncludes(body, "23 MB of 500 MB used.");
  // The problem is shown, the new message is not listed as one.
  assertStringIncludes(body, "<strong>4 Deep Dives failed in the last day</strong>");
  assertEquals(body.includes("a new message from a person"), false);
  assertEquals(body.includes("Nothing needs you right now."), false);
  assertStringIncludes(body, "the secret ALARM_URL is not set");
  // What people wrote is escaped.
  assertEquals(body.includes("<script>"), false);
  assertStringIncludes(
    body,
    "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; The chart is empty &amp; slow.",
  );
  assertStringIncludes(body, "Report a problem · app 1.0.0 (12) · Android 16");
  assertStringIncludes(body, "About a Deep Dive · bug_report · KO");
  assertStringIncludes(body, "<li>28 Dec, 14:45: Deep Dives failed</li>");
  assertStringIncludes(body, "<li>28 Dec, 14:30: the test message (alarms are on)</li>");
});

Deno.test("with nothing wrong the page says so", async () => {
  const { d } = deps();
  const body = await (await ownerNumbersPage(d)(post(KEY))).text();
  assertStringIncludes(body, "Nothing needs you right now.");
  assertEquals(body.includes("ALARM_URL"), false);
  assertStringIncludes(body, "Nothing yet.");
});

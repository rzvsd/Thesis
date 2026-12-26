import { assertEquals } from "jsr:@std/assert@1.0.13";
import { createWorker, type Env, type ExecutionContext, upstreamPath } from "./index.ts";

const env: Env = { API_ORIGIN: "https://up.example", API_FUNCTION: "api" };

// A fake upstream that records each request and answers with the given response.
function fakeUpstream(answer: (req: Request) => Response | Promise<Response>) {
  const seen: Request[] = [];
  const fn = async (req: Request) => {
    seen.push(req);
    return await answer(req);
  };
  return { seen, fn };
}

Deno.test("path mapping keeps the query string", async () => {
  const up = fakeUpstream(() => new Response("{}", { headers: { "content-type": "application/json" } }));
  const w = createWorker(up.fn);
  const res = await w.fetch(
    new Request("https://door.example/auth/login?x=1&y=two"),
    env,
  );
  assertEquals(res.status, 200);
  assertEquals(
    up.seen[0].url,
    "https://up.example/functions/v1/api/auth/login?x=1&y=two",
  );
  assertEquals(up.seen[0].redirect, "manual");
});

Deno.test("path mapping: root, prefixed paths, preview function, other functions", () => {
  assertEquals(upstreamPath("/", "api"), "/functions/v1/api");
  assertEquals(
    upstreamPath("/legal/terms", "api"),
    "/functions/v1/api/legal/terms",
  );
  assertEquals(
    upstreamPath("/functions/v1/api/health", "api"),
    "/functions/v1/api/health",
  );
  assertEquals(upstreamPath("/functions/v1/api", "api"), "/functions/v1/api");
  assertEquals(upstreamPath("/functions/v1/api-m1/health", "api"), null);
  assertEquals(upstreamPath("/functions/v1/other", "api"), null);
  assertEquals(upstreamPath("/apix", "api"), "/functions/v1/api/apix");
});

Deno.test("API_FUNCTION cannot point the Worker at another function (S6)", async () => {
  const up = fakeUpstream(() => new Response("ok"));
  const w = createWorker(up.fn);
  await w.fetch(new Request("https://door.example/health"), {
    ...env,
    API_FUNCTION: "api-m1",
  });
  await w.fetch(new Request("https://door.example/health"), {
    ...env,
    API_FUNCTION: "evil/../x",
  });
  await w.fetch(new Request("https://door.example/health"), {});
  assertEquals(up.seen[0].url, "https://up.example/functions/v1/api/health");
  assertEquals(up.seen[1].url, "https://up.example/functions/v1/api/health");
  assertEquals(
    up.seen[2].url,
    "https://oizahjzcowflmrffoxjg.supabase.co/functions/v1/api/health",
  );
});

Deno.test("internal routes are 404 at the front door and never reach the api (S9)", async () => {
  const up = fakeUpstream(() => new Response("ok"));
  const w = createWorker(up.fn);
  for (const path of ["/internal/push/send", "/internal", "/functions/v1/api/internal/pulse/dispatch"]) {
    const res = await w.fetch(new Request(`https://door.example${path}`, { method: "POST" }), env);
    assertEquals(res.status, 404);
    await res.body?.cancel();
  }
  const ok = await w.fetch(new Request("https://door.example/internalx"), env);
  assertEquals(ok.status, 200);
  await ok.body?.cancel();
  assertEquals(up.seen.length, 1);
});

Deno.test("other /functions/v1 paths are 404 and never reach the api", async () => {
  const up = fakeUpstream(() => new Response("ok"));
  const res = await createWorker(up.fn).fetch(
    new Request("https://door.example/functions/v1/x"),
    env,
  );
  assertEquals(res.status, 404);
  assertEquals((await res.json()).error, "not_found");
  assertEquals(up.seen.length, 0);
});

Deno.test("headers: hop-by-hop and spoofed x-thesis-* are stripped, client ip comes from cf-connecting-ip", async () => {
  const up = fakeUpstream(() => new Response("ok"));
  const req = new Request("https://door.example/watchlist", {
    method: "POST",
    headers: {
      "authorization": "Bearer abc",
      "content-type": "application/json",
      "connection": "keep-alive",
      "keep-alive": "timeout=5",
      "x-thesis-client-ip": "6.6.6.6",
      "x-thesis-edge-token": "forged",
      "cf-connecting-ip": "203.0.113.9",
    },
    body: JSON.stringify({ ticker: "AAPL" }),
  });
  await createWorker(up.fn).fetch(req, env);
  const got = up.seen[0];
  assertEquals(got.method, "POST");
  assertEquals(got.headers.get("authorization"), "Bearer abc");
  assertEquals(got.headers.get("connection"), null);
  assertEquals(got.headers.get("keep-alive"), null);
  assertEquals(got.headers.get("x-thesis-client-ip"), "203.0.113.9");
  assertEquals(got.headers.get("x-thesis-edge-token"), null);
  assertEquals(await got.json(), { ticker: "AAPL" });
});

Deno.test("no cf-connecting-ip means no client ip header; edge token sent when set", async () => {
  const up = fakeUpstream(() => new Response("ok"));
  const req = new Request("https://door.example/health", {
    headers: { "x-thesis-client-ip": "1.1.1.1" },
  });
  await createWorker(up.fn).fetch(req, { ...env, EDGE_TOKEN: "t0k" });
  assertEquals(up.seen[0].headers.get("x-thesis-client-ip"), null);
  assertEquals(up.seen[0].headers.get("x-thesis-edge-token"), "t0k");
});

Deno.test("CORS preflight passes through", async () => {
  const up = fakeUpstream((r) =>
    new Response(null, {
      status: r.method === "OPTIONS" ? 204 : 500,
      headers: { "access-control-allow-origin": "*" },
    })
  );
  const res = await createWorker(up.fn).fetch(
    new Request("https://door.example/auth/login", { method: "OPTIONS" }),
    env,
  );
  assertEquals(res.status, 204);
  assertEquals(res.headers.get("access-control-allow-origin"), "*");
});

Deno.test("HTML fix: content type restored, Supabase CSP removed, api CSP and own headers kept", async () => {
  const up = fakeUpstream(() =>
    new Response("<p>hi</p>", {
      headers: {
        "content-type": "text/plain",
        "content-security-policy": "default-src 'none'; sandbox",
        "x-thesis-content-type": "text/html; charset=utf-8",
        "x-thesis-csp": "default-src 'self'; style-src 'unsafe-inline'",
        "cache-control": "public, max-age=300",
        "x-robots-tag": "noindex",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
      },
    })
  );
  const res = await createWorker(up.fn).fetch(
    new Request("https://door.example/legal/terms"),
    env,
  );
  assertEquals(res.headers.get("content-type"), "text/html; charset=utf-8");
  assertEquals(
    res.headers.get("content-security-policy"),
    "default-src 'self'; style-src 'unsafe-inline'",
  );
  assertEquals(res.headers.get("x-thesis-content-type"), null);
  assertEquals(res.headers.get("x-thesis-csp"), null);
  assertEquals(res.headers.get("cache-control"), "public, max-age=300");
  assertEquals(res.headers.get("x-robots-tag"), "noindex");
  assertEquals(res.headers.get("referrer-policy"), "no-referrer");
  assertEquals(res.headers.get("x-content-type-options"), "nosniff");
  assertEquals(await res.text(), "<p>hi</p>");
});

Deno.test("HTML fix without x-thesis-csp drops the Supabase CSP and sets none", async () => {
  const up = fakeUpstream(() =>
    new Response("<p>hi</p>", {
      headers: {
        "content-type": "text/plain",
        "content-security-policy": "default-src 'none'; sandbox",
        "x-thesis-content-type": "text/html; charset=utf-8",
      },
    })
  );
  const res = await createWorker(up.fn).fetch(
    new Request("https://door.example/r/tok"),
    env,
  );
  assertEquals(res.headers.get("content-type"), "text/html; charset=utf-8");
  assertEquals(res.headers.get("content-security-policy"), null);
});

Deno.test("non-HTML responses keep their headers and status untouched", async () => {
  const up = fakeUpstream(() =>
    new Response('{"error":"x"}', {
      status: 409,
      headers: {
        "content-type": "application/json",
        "content-security-policy": "default-src 'none'",
      },
    })
  );
  const res = await createWorker(up.fn).fetch(
    new Request("https://door.example/auth/register"),
    env,
  );
  assertEquals(res.status, 409);
  assertEquals(res.headers.get("content-type"), "application/json");
  assertEquals(
    res.headers.get("content-security-policy"),
    "default-src 'none'",
  );
  assertEquals(await res.text(), '{"error":"x"}');
});

Deno.test("redirects pass through unfollowed", async () => {
  const up = fakeUpstream(() =>
    new Response(null, {
      status: 302,
      headers: { location: "https://accounts.example/x" },
    })
  );
  const res = await createWorker(up.fn).fetch(
    new Request("https://door.example/auth/google"),
    env,
  );
  assertEquals(res.status, 302);
  assertEquals(res.headers.get("location"), "https://accounts.example/x");
});

Deno.test("upstream network failure is a 502 JSON error", async () => {
  const w = createWorker(() => Promise.reject(new TypeError("connection refused")));
  const res = await w.fetch(new Request("https://door.example/watchlist"), env);
  assertEquals(res.status, 502);
  assertEquals(await res.json(), {
    error: "service_unavailable",
    error_message: "The service is unavailable. Try again shortly.",
  });
});

Deno.test("scheduled keep-alive calls GET /health?db=1 on the api", async () => {
  const up = fakeUpstream(() => new Response('{"status":"ok"}'));
  const waited: Promise<unknown>[] = [];
  const ctx: ExecutionContext = { waitUntil: (p) => void waited.push(p) };
  await createWorker(up.fn).scheduled(
    { cron: "17 4 * * *", scheduledTime: 0 },
    env,
    ctx,
  );
  assertEquals(waited.length, 1);
  assertEquals(up.seen.length, 1);
  assertEquals(up.seen[0].method, "GET");
  assertEquals(
    up.seen[0].url,
    "https://up.example/functions/v1/api/health?db=1",
  );
  assertEquals(up.seen[0].headers.get("x-thesis-edge-token"), null);
});

Deno.test("scheduled keep-alive sends the edge token so the api answers it (S1)", async () => {
  const up = fakeUpstream(() => new Response('{"status":"ok"}'));
  const ctx: ExecutionContext = { waitUntil: () => {} };
  await createWorker(up.fn).scheduled(
    { cron: "17 4 * * *", scheduledTime: 0 },
    { ...env, EDGE_TOKEN: "edge-test-value" },
    ctx,
  );
  assertEquals(up.seen[0].headers.get("x-thesis-edge-token"), "edge-test-value");
});

Deno.test("scheduled keep-alive survives an upstream failure", async () => {
  const ctx: ExecutionContext = { waitUntil: () => {} };
  const w = createWorker(() => Promise.reject(new Error("down")));
  await w.scheduled({ cron: "17 4 * * *", scheduledTime: 0 }, env, ctx);
});

Deno.test("the morning trigger asks the api to start the jobs that are due", async () => {
  const up = fakeUpstream(() => new Response('{"started":[]}'));
  const waited: Promise<unknown>[] = [];
  const ctx: ExecutionContext = { waitUntil: (p) => void waited.push(p) };
  await createWorker(up.fn).scheduled(
    { cron: "*/15 7-13 * * *", scheduledTime: 0 },
    { ...env, EDGE_TOKEN: "edge-test-value" },
    ctx,
  );
  assertEquals(waited.length, 1);
  assertEquals(up.seen.length, 1);
  assertEquals(up.seen[0].method, "POST");
  assertEquals(up.seen[0].url, "https://up.example/functions/v1/api/internal/timer");
  assertEquals(up.seen[0].headers.get("x-thesis-timer"), "1");
  assertEquals(up.seen[0].headers.get("x-thesis-edge-token"), "edge-test-value");
  await createWorker(() => Promise.reject(new Error("down"))).scheduled(
    { cron: "*/15 7-13 * * *", scheduledTime: 0 },
    env,
    ctx,
  );
});

Deno.test("a visitor cannot make the timer call through the front door", async () => {
  const up = fakeUpstream(() => new Response("{}"));
  const visit = (path: string) =>
    createWorker(up.fn).fetch(
      new Request(`https://front.example${path}`, { method: "POST", headers: { "x-thesis-timer": "1" } }),
      { ...env, EDGE_TOKEN: "edge-test-value" },
    );
  assertEquals((await visit("/internal/timer")).status, 404);
  assertEquals(up.seen.length, 0);
  // A path the front door does not recognise as internal still arrives without the timer header.
  await visit("//internal/timer");
  assertEquals(up.seen[0].headers.get("x-thesis-timer"), null);
});

const HOURLY = { cron: "5 * * * *", scheduledTime: 0 };
const ALARM = "https://alarm.example/thesis-test-topic";

const TIMER_BODY = '{"started":[],"already_started":[],"failed":[],"alarms":[]}';

// Answers the timer calls with `statuses` in turn (0 = no answer) and takes every alarm. `body` is what a call that
// answers 200 or 502 carries: the timer's own answer unless a test says otherwise.
function hourlyRun(statuses: number[], body = TIMER_BODY) {
  const timer: Request[] = [];
  const alarms: { title: string | null; body: string; tags: string | null }[] = [];
  const waits: number[] = [];
  const fn = async (req: Request): Promise<Response> => {
    if (req.url.startsWith("https://alarm.example/")) {
      alarms.push({
        title: req.headers.get("title"),
        body: await req.text(),
        tags: req.headers.get("tags"),
      });
      return new Response("ok");
    }
    timer.push(req);
    const status = statuses[timer.length - 1] ?? 200;
    if (status === 0) throw new Error("down");
    return new Response(status === 200 || status === 502 ? body : "{}", { status });
  };
  const worker = createWorker(fn, (ms) => {
    waits.push(ms);
    return Promise.resolve();
  });
  const ctx: ExecutionContext = { waitUntil: () => {} };
  const run = (extra: Partial<Env> = { ALARM_URL: ALARM }) =>
    worker.scheduled(HOURLY, {
      ...env,
      EDGE_TOKEN: "edge-test-value",
      ...extra,
    }, ctx);
  return { run, timer, alarms, waits };
}

Deno.test("the hourly look makes the timer call and is quiet when the api answers", async () => {
  for (const status of [200, 502]) {
    const look = hourlyRun([status]);
    await look.run();
    assertEquals(look.timer.length, 1);
    assertEquals(look.timer[0].method, "POST");
    assertEquals(
      look.timer[0].url,
      "https://up.example/functions/v1/api/internal/timer",
    );
    assertEquals(look.timer[0].headers.get("x-thesis-timer"), "1");
    assertEquals(
      look.timer[0].headers.get("x-thesis-edge-token"),
      "edge-test-value",
    );
    assertEquals(look.waits, []);
    assertEquals(look.alarms, []);
  }
});

Deno.test("one failed call is tried again, and a second answer means no alarm", async () => {
  const look = hourlyRun([503, 200]);
  await look.run();
  assertEquals(look.timer.length, 2);
  assertEquals(look.waits, [30_000]);
  assertEquals(look.alarms, []);
});

Deno.test("two failed calls send one alarm that says what happened", async () => {
  const silent = hourlyRun([0, 0]);
  await silent.run();
  assertEquals(silent.timer.length, 2);
  assertEquals(silent.alarms.length, 1);
  assertEquals(silent.alarms[0].title, "Thesis: the server does not answer");
  assertEquals(silent.alarms[0].tags, "warning");
  assertEquals(
    silent.alarms[0].body.includes("could not reach the server"),
    true,
  );

  const broken = hourlyRun([500, 503]);
  await broken.run();
  assertEquals(broken.alarms[0].title, "Thesis: the server does not answer");
  assertEquals(broken.alarms[0].body.includes("status 503"), true);

  // The api answers but refuses the timer, for example after the edge token was changed in one place only.
  const refused = hourlyRun([404, 404]);
  await refused.run();
  assertEquals(refused.alarms[0].title, "Thesis: the hourly check is refused");
  assertEquals(refused.alarms[0].body.includes("status 404"), true);
});

Deno.test("without a good alarm address nothing is posted, and a failing receiver does not break the run", async () => {
  for (
    const extra of [{}, { ALARM_URL: "" }, {
      ALARM_URL: "http://alarm.example/plain",
    }, { ALARM_URL: "nonsense" }]
  ) {
    const look = hourlyRun([0, 0]);
    await look.run(extra);
    assertEquals(look.timer.length, 2);
    assertEquals(look.alarms, []);
  }
  const ctx: ExecutionContext = { waitUntil: () => {} };
  await createWorker(
    () => Promise.reject(new Error("everything is down")),
    () => Promise.resolve(),
  )
    .scheduled(HOURLY, { ...env, ALARM_URL: ALARM }, ctx);
});

Deno.test("the morning and keep-alive triggers never send an alarm", async () => {
  for (const cron of ["*/15 7-13 * * *", "17 4 * * *"]) {
    const seen: string[] = [];
    const ctx: ExecutionContext = { waitUntil: () => {} };
    await createWorker((req) => {
      seen.push(req.url);
      return Promise.reject(new Error("down"));
    }).scheduled({ cron, scheduledTime: 0 }, { ...env, ALARM_URL: ALARM }, ctx);
    assertEquals(seen.length, 1);
    assertEquals(seen[0].startsWith("https://up.example/"), true);
  }
});

Deno.test("a 502 or a 200 that is not the timer's own answer counts as no answer", async () => {
  // What a gateway in front of the api says when the api is down.
  for (
    const body of ["<html>Bad gateway</html>", '{"message":"bad gateway"}', "", "null", '{"failed":"no"}']
  ) {
    const gateway = hourlyRun([502, 502], body);
    await gateway.run();
    assertEquals(gateway.timer.length, 2, body);
    assertEquals(gateway.alarms.length, 1, body);
    assertEquals(gateway.alarms[0].title, "Thesis: the server does not answer");
    assertEquals(gateway.alarms[0].body.includes("status 502"), true);
  }
  const page = hourlyRun([200, 200], "<html>Welcome</html>");
  await page.run();
  assertEquals(page.alarms.length, 1);
  assertEquals(page.alarms[0].title, "Thesis: the hourly check is refused");
  // The timer's own 502 after a gateway 502: the api is back and reports its own trouble.
  const back = hourlyRun([503, 502]);
  await back.run();
  assertEquals(back.alarms, []);
});

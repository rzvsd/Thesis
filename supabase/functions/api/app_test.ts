import { assert, assertEquals, assertThrows } from "jsr:@std/assert@1.0.13";
import { appPath, capBody, DeadlineExceeded, handle, requestDeadlineMs, withDeadline } from "./app.ts";
import { DB_OPTIONS } from "../_shared/db.ts";
import { parseJson } from "../_shared/http.ts";
import { Router } from "./router.ts";
import { features } from "./features/index.ts";
import { healthHandler } from "./features/health/index.ts";

const noUser = () => Promise.resolve(null);

Deno.test("appPath strips the platform prefix", () => {
  assertEquals(appPath("/functions/v1/api/health"), "/health");
  assertEquals(appPath("/api/v1/jobs"), "/v1/jobs");
  assertEquals(appPath("/api-m2/v1/jobs"), "/api-m2/v1/jobs");
  assertEquals(appPath("/functions/v1/api"), "/");
  assertEquals(appPath("/v1/user/profile"), "/v1/user/profile");
  assertEquals(appPath("/apiary/x"), "/apiary/x");
});

Deno.test("health returns the old shape without auth", async () => {
  const res = await handle(new Request("http://x/functions/v1/api/health"), noUser);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.status, "ok");
  assert(body.modes && typeof body.modes.push === "string");
});

Deno.test("health db probe failure is 503", async () => {
  const h = healthHandler(() => Promise.reject(new Error("down")));
  const url = new URL("http://x/health?db=1");
  const res = await h({
    req: new Request(url),
    url,
    path: "/health",
    params: {},
    auth: { mode: "none", userId: null, accessToken: null },
  });
  assertEquals(res.status, 503);
  assertEquals((await res.json()).db.ok, false);
});

Deno.test("unknown route is 404 with the old body", async () => {
  const res = await handle(new Request("http://x/functions/v1/api/nope"), noUser);
  assertEquals(res.status, 404);
  assertEquals(await res.json(), { status: "not_found" });
});

Deno.test("registry has every planned feature and no duplicate routes", () => {
  assertEquals(features.length, 23);
  const r = new Router(features);
  assert(r.size >= 1);
});

Deno.test("router refuses duplicate routes across features", () => {
  const h = () => new Response("x");
  assertThrows(() =>
    new Router([
      { name: "a", owner: "M1", routes: [{ method: "GET", path: "/x", auth: "none", handler: h }] },
      { name: "b", owner: "M2", routes: [{ method: "GET", path: "/x", auth: "none", handler: h }] },
    ])
  );
});

Deno.test("router prefers static segments and reads params", () => {
  const h = () => new Response("x");
  const r = new Router([{
    name: "a",
    owner: "M1",
    routes: [
      { method: "GET", path: "/v1/reports/:id", auth: "user", handler: h },
      { method: "GET", path: "/v1/reports/latest", auth: "user", handler: h },
    ],
  }]);
  const m = r.match("GET", "/v1/reports/latest");
  assert(m.kind === "found" && m.route.path === "/v1/reports/latest");
  const p = r.match("GET", "/v1/reports/abc%20d");
  assert(p.kind === "found" && p.params.id === "abc d");
  assertEquals(r.match("POST", "/v1/reports/1").kind, "method_not_allowed");
});

Deno.test("with EDGE_TOKEN set, only the Worker and internal callers get past the function URL (S1)", async () => {
  Deno.env.set("EDGE_TOKEN", "edge-test-value");
  Deno.env.set("INTERNAL_API_TOKEN", "internal-test-value");
  try {
    const direct = await handle(new Request("http://x/functions/v1/api/health"), noUser);
    assertEquals(direct.status, 404);
    assertEquals(await direct.json(), { status: "not_found" });
    const forged = await handle(
      new Request("http://x/functions/v1/api/health", { headers: { "x-thesis-edge-token": "wrong" } }),
      noUser,
    );
    assertEquals(forged.status, 404);
    await forged.body?.cancel();
    const edge = await handle(
      new Request("http://x/functions/v1/api/health", {
        headers: { "x-thesis-edge-token": "edge-test-value" },
      }),
      noUser,
    );
    assertEquals(edge.status, 200);
    await edge.body?.cancel();
    const internal = await handle(
      new Request("http://x/functions/v1/api/health", {
        headers: { "x-internal-token": "internal-test-value" },
      }),
      noUser,
    );
    assertEquals(internal.status, 200);
    await internal.body?.cancel();
  } finally {
    Deno.env.delete("EDGE_TOKEN");
    Deno.env.delete("INTERNAL_API_TOKEN");
  }
});

Deno.test("an app older than MIN_APP_VERSION is told to update, everyone else passes (D15)", async () => {
  const call = (headers: Record<string, string> = {}, path = "/health") =>
    handle(new Request(`http://x/functions/v1/api${path}`, { headers }), noUser);
  // Without the setting nobody is stopped.
  const off = await call({ "x-app-version": "1" });
  assertEquals(off.status, 200);
  await off.body?.cancel();

  Deno.env.set("MIN_APP_VERSION", "1012");
  Deno.env.set("INTERNAL_API_TOKEN", "internal-test-value");
  try {
    const old = await call({ "x-app-version": "1011" });
    assertEquals(old.status, 426);
    assertEquals(await old.json(), {
      error: "update_required",
      error_message: "This version of Thesis is too old. Update it in Google Play.",
      min_version: 1012,
    });
    for (const version of ["1012", "2000"]) {
      const fresh = await call({ "x-app-version": version });
      assertEquals(fresh.status, 200);
      await fresh.body?.cancel();
    }
    // A browser, a job and a test build from before this rule send no number. A broken number counts as none.
    for (
      const headers of [{}, { "x-app-version": "" }, { "x-app-version": "1.0.0" }, { "x-app-version": "-5" }]
    ) {
      const res = await call(headers as Record<string, string>);
      assertEquals(res.status, 200);
      await res.body?.cancel();
    }
    // The legal pages stay open to an old app, because the browser shows them.
    const legal = await call({}, "/legal/privacy");
    assertEquals(legal.status, 200);
    await legal.body?.cancel();
    // Internal routes never get the answer: the wrong token is still a 401, not a 426.
    const internal = await handle(
      new Request("http://x/functions/v1/api/internal/jobs/job-1/claim", {
        method: "POST",
        headers: { "x-app-version": "1", "x-internal-token": "wrong" },
      }),
      noUser,
    );
    assertEquals(internal.status, 401);
    await internal.body?.cancel();
  } finally {
    Deno.env.delete("MIN_APP_VERSION");
    Deno.env.delete("INTERNAL_API_TOKEN");
  }

  // A setting that is not a whole number above zero switches the rule off.
  for (const bad of ["0", "soon", "-3"]) {
    Deno.env.set("MIN_APP_VERSION", bad);
    try {
      const res = await call({ "x-app-version": "1" });
      assertEquals(res.status, 200);
      await res.body?.cancel();
    } finally {
      Deno.env.delete("MIN_APP_VERSION");
    }
  }
});

Deno.test("OPTIONS gets no CORS answer (S11)", async () => {
  const res = await handle(new Request("http://x/functions/v1/api/health", { method: "OPTIONS" }), noUser);
  assert(res.status === 404 || res.status === 405);
  assertEquals(res.headers.get("access-control-allow-origin"), null);
  await res.body?.cancel();
});

Deno.test("capBody refuses a body over the limit, streamed or declared (S12)", async () => {
  const big = new Request("http://x", { method: "POST", body: "x".repeat(2048) });
  const refused = await capBody(big, 1024);
  assert(refused instanceof Response);
  assertEquals(refused.status, 413);
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < 4; i++) c.enqueue(new Uint8Array(400));
      c.close();
    },
  });
  const streamed = await capBody(new Request("http://x", { method: "POST", body: stream }), 1024);
  assert(streamed instanceof Response);
  assertEquals(streamed.status, 413);
  const ok = await capBody(new Request("http://x", { method: "POST", body: '{"a":1}' }), 1024);
  assert(ok instanceof Request);
  assertEquals(await ok.json(), { a: 1 });
});

Deno.test("withDeadline answers in time or throws DeadlineExceeded", async () => {
  assertEquals(await withDeadline(Promise.resolve(7), 50), 7);
  assertEquals(await withDeadline(Promise.resolve(8), null), 8);
  let caught: unknown;
  let release: () => void = () => {};
  const stuck = new Promise<void>((r) => (release = r));
  try {
    await withDeadline(stuck, 10);
  } catch (err) {
    caught = err;
  }
  release();
  assert(caught instanceof DeadlineExceeded);
});

Deno.test("user routes get a request deadline, internal routes do not", () => {
  assertEquals(requestDeadlineMs("user"), 25_000);
  assertEquals(requestDeadlineMs("none"), 25_000);
  assertEquals(requestDeadlineMs("internal"), null);
});

Deno.test("db client is set up for the transaction pooler", () => {
  assertEquals(DB_OPTIONS.prepare, false);
  assert(DB_OPTIONS.connect_timeout > 0 && DB_OPTIONS.connect_timeout <= 15);
});

Deno.test("an address that is no text is 400 in the usual form (F-17)", async () => {
  for (const path of ["/jobs/%ff", "/jobs/a%00b", "/tickers/search?q=%00"]) {
    const res = await handle(new Request(`http://x${path}`), noUser);
    assertEquals([res.status, await res.json()], [400, {
      error: "bad_request",
      error_message: "This address is not valid.",
    }]);
  }
});

Deno.test("parseJson leaves zero characters out, and only those (F-17)", () => {
  assertEquals(parseJson('{"a":"x\\u0000y","b":["\\u0000",1,null]}'), { a: "xy", b: ["", 1, null] });
  assertEquals(parseJson('{"a":"x\\\\u0000y"}'), { a: "x\\u0000y" });
});

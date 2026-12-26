// Public HTML pages: legal, shared report reader (/r/:token), email unsubscribe.
// Ported behaviour from apps/product-api/src/routes/{legal-routes,report-share-routes,email-unsubscribe-routes}.ts.
import { assertEquals, assertMatch, assertStringIncludes } from "jsr:@std/assert@1.0.13";
import { handle } from "../../app.ts";
import { ctx, jsonRequest } from "../../../_lib/store/testing.ts";
import { signUnsubscribeToken } from "../../../_lib/reports/unsubscribe_token.ts";
import { fakeReportsDeps, OWNER, REPORT_ID, seededState } from "../reports/fakes.ts";
import { sampleInstitutionalReport } from "../../../_lib/reports/testdata/editorial_institutional.ts";
import { HOME_CSP, playStoreUrl, supportEmail } from "./home.ts";
import { LEGAL_CSP } from "./legal.ts";
import { defaultVerify } from "./unsubscribe.ts";
import { type WebDeps, webRoutes } from "./index.ts";
import { READER_V2_CSP } from "../../../_lib/reports/share_reader.ts";
import { CLIENT_JS } from "../../../_lib/reports/deep_dive_v2/client.ts";

const READER_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz012345"; // gitleaks:allow (test share token)

function deps(overrides: Partial<WebDeps> = {}) {
  const state = seededState();
  const optOuts: Array<{ userId: string; optOut: boolean }> = [];
  const base: WebDeps = {
    share: fakeReportsDeps(state),
    unsubscribe: {
      verify: (token) => Promise.resolve(token === "good-token" ? OWNER : undefined),
      setEmailOptOut: (input) => {
        optOuts.push({ userId: input.userId, optOut: input.optOut });
        return Promise.resolve();
      },
    },
    rateLimit: () => Promise.resolve(null),
  };
  return { state, optOuts, routes: webRoutes({ ...base, ...overrides }) };
}

function route(routes: ReturnType<typeof webRoutes>, method: string, path: string) {
  const r = routes.find((x) => x.method === method && x.path === path);
  if (!r) throw new Error(`no route ${method} ${path}`);
  return r;
}

Deno.test("legal pages are public HTML with the old headers, trailing slash accepted", async () => {
  for (const path of ["/legal/privacy", "/legal/terms/", "/functions/v1/api/legal/privacy/"]) {
    const res = await handle(new Request(`http://x${path}`), () => Promise.resolve(null));
    assertEquals(res.status, 200);
    assertEquals(res.headers.get("content-type"), "text/html; charset=utf-8");
    assertEquals(res.headers.get("x-thesis-content-type"), "text/html; charset=utf-8");
    assertEquals(res.headers.get("cache-control"), "public, max-age=300");
    assertEquals(res.headers.get("content-security-policy"), LEGAL_CSP);
    assertEquals(res.headers.get("x-thesis-csp"), LEGAL_CSP);
    const body = await res.text();
    assertMatch(body, /^<!doctype html>/);
    assertStringIncludes(body, "DRAFT - requires legal review before publication");
  }
  const privacy = await (await handle(new Request("http://x/legal/privacy"))).text();
  assertStringIncludes(privacy, "<title>Thesis Privacy Policy</title>");
});

function withEnv(values: Record<string, string | undefined>, run: () => Promise<void>): Promise<void> {
  const before = Object.keys(values).map((key) => [key, Deno.env.get(key)] as const);
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) Deno.env.delete(key);
    else Deno.env.set(key, value);
  }
  return run().finally(() => {
    for (const [key, value] of before) {
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  });
}

Deno.test("the home and help pages are public HTML and say how to reach us (D15)", async () => {
  await withEnv({ SUPPORT_EMAIL: undefined, PLAY_STORE_URL: undefined }, async () => {
    // The Worker sends "/" as /functions/v1/api, so both spellings must find the home page.
    for (const path of ["/", "/functions/v1/api", "/functions/v1/api/", "/support", "/support/"]) {
      const res = await handle(new Request(`http://x${path}`), () => Promise.resolve(null));
      assertEquals(res.status, 200, path);
      assertEquals(res.headers.get("content-type"), "text/html; charset=utf-8");
      assertEquals(res.headers.get("x-thesis-content-type"), "text/html; charset=utf-8");
      assertEquals(res.headers.get("cache-control"), "public, max-age=300");
      assertEquals(res.headers.get("content-security-policy"), HOME_CSP);
      assertEquals(res.headers.get("x-thesis-csp"), HOME_CSP);
      const body = await res.text();
      assertMatch(body, /^<!doctype html>/);
      assertStringIncludes(body, "Settings &gt; Help and legal &gt; Report a problem");
      assertStringIncludes(body, 'href="/legal/privacy"');
      assertStringIncludes(body, 'href="/legal/terms"');
      assertStringIncludes(body, 'href="/auth/delete-account"');
      assertEquals(body.includes("mailto:"), false);
      assertEquals(body.includes("play.google.com"), false);
    }
    const home = await (await handle(new Request("http://x/"))).text();
    assertStringIncludes(home, "Company research from official filings. Free, no sign-up.");
    assertStringIncludes(home, "Thesis is a research tool, not financial advice.");
    const help = await (await handle(new Request("http://x/support"))).text();
    assertStringIncludes(help, "<title>Help with Thesis</title>");
    assertStringIncludes(help, "Show my recovery code");
  });
});

Deno.test("help page: getting a bought Deep Dive back is explained only while they are for sale", async () => {
  const help = async () => await (await handle(new Request("http://x/support"))).text();
  await withEnv({ DEEP_DIVE_SALES: "" }, async () => assertEquals((await help()).includes("GPA"), false));
  await withEnv({ DEEP_DIVE_SALES: "on" }, async () => assertStringIncludes(await help(), "starts with GPA"));
});

Deno.test("legal pages: who runs Thesis comes from the secrets, and an empty one stays a visible blank", async () => {
  const page = async (slug: string) => await (await handle(new Request(`http://x/legal/${slug}`))).text();
  const filled = {
    OWNER_NAME: " Ana\n**Pop** <b>",
    OWNER_ADDRESS: "Main Street 1",
    SUPPORT_EMAIL: "hello@example.com",
  };
  await withEnv(filled, async () => {
    for (const slug of ["privacy", "terms"]) {
      const body = await page(slug);
      assertStringIncludes(body, "Ana Pop &lt;b&gt;, Main Street 1, hello@example.com.");
      assertEquals(/\[(OWNER|CONTACT)/.test(body), false);
    }
  });
  await withEnv({ OWNER_NAME: "Ana Pop", OWNER_ADDRESS: " ", SUPPORT_EMAIL: "not an address" }, async () => {
    assertStringIncludes(await page("privacy"), "Ana Pop, [OWNER ADDRESS], [CONTACT EMAIL].");
  });
});

Deno.test("home page: the contact address and the store link appear only when they are well formed", async () => {
  await withEnv({
    SUPPORT_EMAIL: " hello@example.com ",
    PLAY_STORE_URL: "https://play.google.com/store/apps/details?id=com.thesis.mobile",
  }, async () => {
    const home = await (await handle(new Request("http://x/"))).text();
    assertStringIncludes(home, '<a href="mailto:hello@example.com">hello@example.com</a>');
    assertStringIncludes(home, 'href="https://play.google.com/store/apps/details?id=com.thesis.mobile"');
    const help = await (await handle(new Request("http://x/support"))).text();
    assertStringIncludes(help, "mailto:hello@example.com");
  });
  for (const bad of ["", "not an address", '"><script>alert(1)</script>@x.io', "a@b", "a b@example.com"]) {
    await withEnv({ SUPPORT_EMAIL: bad }, () => {
      assertEquals(supportEmail(), undefined, bad);
      return Promise.resolve();
    });
  }
  for (
    const bad of [
      "",
      "http://play.google.com/store/apps/details?id=com.thesis.mobile",
      "https://evil.example/store/apps/details?id=com.thesis.mobile",
      'https://play.google.com/store/apps/details?id=x"><script>',
      "javascript:alert(1)",
    ]
  ) {
    await withEnv({ PLAY_STORE_URL: bad }, () => {
      assertEquals(playStoreUrl(), undefined, bad);
      return Promise.resolve();
    });
  }
});

Deno.test("/r/:token renders the shared Deep Dive with reader headers", async () => {
  const { state, routes } = deps();
  const key = state.reports[0].artifactKey;
  state.artifacts[key] = sampleInstitutionalReport("job-1", REPORT_ID);
  state.shares.push({
    token: TOKEN,
    reportId: REPORT_ID,
    userId: OWNER,
    createdAt: "2026-03-30T10:00:00.000Z",
  });
  const res = await route(routes, "GET", "/r/:token").handler(
    ctx(jsonRequest("GET", `/r/${TOKEN}`), { params: { token: TOKEN } }),
  );
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("cache-control"), "private, max-age=300");
  assertEquals(res.headers.get("x-robots-tag"), "noindex, nofollow");
  assertEquals(res.headers.get("referrer-policy"), "no-referrer");
  assertEquals(res.headers.get("content-security-policy"), READER_V2_CSP);
  assertEquals(res.headers.get("x-thesis-csp"), READER_V2_CSP);
  assertEquals(res.headers.get("x-thesis-content-type"), "text/html; charset=utf-8");
  const body = await res.text();
  assertStringIncludes(body, '<meta name="robots" content="noindex, nofollow" />');
  assertStringIncludes(body, "Thesis is research, not financial advice.");
  assertStringIncludes(body, "Get the Thesis app");
  assertStringIncludes(body, "Apple Inc.");
  assertStringIncludes(body, "<title>Apple Inc. Deep Dive</title>");
  // The sharer's identity is never rendered.
  assertEquals(body.includes(OWNER), false);
});

Deno.test("/r/:token serves the Deep Dive 2.0 page: 13 chapters, one hashed script, strict CSP", async () => {
  const { state, routes } = deps();
  state.artifacts[state.reports[0].artifactKey] = sampleInstitutionalReport("job-1", REPORT_ID);
  state.shares.push({
    token: TOKEN,
    reportId: REPORT_ID,
    userId: OWNER,
    createdAt: "2026-03-30T10:00:00.000Z",
  });
  const res = await route(routes, "GET", "/r/:token").handler(
    ctx(jsonRequest("GET", `/r/${TOKEN}`), { params: { token: TOKEN } }),
  );
  assertEquals(res.status, 200);
  const csp = res.headers.get("content-security-policy") ?? "";
  assertEquals(csp, READER_V2_CSP);
  assertMatch(csp, /^default-src 'none'; script-src 'sha256-[A-Za-z0-9+/]{43}='; /);
  assertStringIncludes(csp, "font-src data:");
  assertStringIncludes(csp, "frame-ancestors 'none'");
  const body = await res.text();
  assertMatch(body, /^<!doctype html><html lang="en">/);
  // The script the CSP hash allows is the only executable script, byte for byte.
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(CLIENT_JS));
  const hash = btoa(String.fromCharCode(...new Uint8Array(digest)));
  assertStringIncludes(csp, `'sha256-${hash}'`);
  const scripts = [...body.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
  assertEquals(scripts.map((m) => m[1]), [' type="application/json" id="dd-data"', ""]);
  assertEquals(scripts[1][2], CLIENT_JS);
  const data = JSON.parse(scripts[0][2]);
  assertEquals(data.currency, "USD");
  assertEquals(data.price, null);
  assertEquals(body.includes(" onclick="), false);
  const ids = [...body.matchAll(/<section id="([a-z]+)">/g)].map((m) => m[1]);
  assertEquals(ids, [
    "summary",
    "business",
    "countries",
    "links",
    "owners",
    "financials",
    "value",
    "action",
    "forecasts",
    "risks",
    "events",
    "bottom",
    "sources",
  ]);
  assertStringIncludes(body, "Type a price");
  assertStringIncludes(body, "Not seen yet");
  assertEquals(body.includes(OWNER), false);
});

Deno.test("/r/:token falls back to the editorial page under READER_CSP when Deep Dive 2.0 throws", async () => {
  const state = seededState();
  state.artifacts[state.reports[0].artifactKey] = sampleInstitutionalReport("job-1", REPORT_ID);
  state.shares.push({
    token: TOKEN,
    reportId: REPORT_ID,
    userId: OWNER,
    createdAt: "2026-03-30T10:00:00.000Z",
  });
  const routes = webRoutes({
    share: {
      ...fakeReportsDeps(state),
      renderV2: () => {
        throw new Error("boom");
      },
    },
    unsubscribe: {
      verify: () => Promise.resolve(undefined),
      setEmailOptOut: () => Promise.resolve(),
    },
    rateLimit: () => Promise.resolve(null),
  });
  const errors: string[] = [];
  const orig = console.error;
  console.error = (...a: unknown[]) => void errors.push(a.map(String).join(" "));
  let res: Response;
  try {
    res = await route(routes, "GET", "/r/:token").handler(
      ctx(jsonRequest("GET", `/r/${TOKEN}`), { params: { token: TOKEN } }),
    );
  } finally {
    console.error = orig;
  }
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("content-security-policy"), READER_CSP);
  assertEquals(res.headers.get("x-frame-options"), "DENY");
  const body = await res.text();
  assertEquals(body.includes("<script"), false);
  assertStringIncludes(body, "Apple Inc.");
  assertStringIncludes(body, "Thesis is research, not financial advice.");
  assertStringIncludes(body, "Get the Thesis app");
  // The failure is logged with the report id, never the share token.
  assertEquals(errors.length, 1);
  assertStringIncludes(errors[0], "deep_dive_v2_render_failed");
  assertStringIncludes(errors[0], REPORT_ID);
  assertEquals(errors[0].includes(TOKEN), false);
});

Deno.test("/r/:token is 404 HTML for a bad token, unknown token, or non Deep Dive", async () => {
  const { state, routes } = deps();
  state.shares.push({
    token: TOKEN,
    reportId: "pulse-1",
    userId: OWNER,
    createdAt: "2026-03-30T10:00:00.000Z",
  });
  state.reports.push({ ...state.reports[0], id: "pulse-1", type: "market_pulse" });
  const reader = route(routes, "GET", "/r/:token");
  for (const token of ["short", "x".repeat(65), "bad token with spaces!!!!", TOKEN, "Z".repeat(32)]) {
    const res = await reader.handler(ctx(jsonRequest("GET", `/r/${token}`), { params: { token } }));
    assertEquals(res.status, 404);
    assertEquals(res.headers.get("content-security-policy"), READER_CSP);
    assertEquals(res.headers.get("cache-control"), "private, max-age=300");
    assertStringIncludes(await res.text(), "This shared report is not available.");
  }
});

Deno.test("unsubscribe: 400 for a bad token, GET confirm form, POST sets the opt-out", async () => {
  const { routes, optOuts } = deps();
  const get = route(routes, "GET", "/v1/email/unsubscribe");
  const post = route(routes, "POST", "/v1/email/unsubscribe");

  const bad = await get.handler(ctx(jsonRequest("GET", "/v1/email/unsubscribe?token=nope")));
  assertEquals(bad.status, 400);
  assertEquals(bad.headers.get("cache-control"), "no-store");
  assertStringIncludes(await bad.text(), "This unsubscribe link is not valid.");

  const confirm = await get.handler(ctx(jsonRequest("GET", "/v1/email/unsubscribe?token=good-token")));
  assertEquals(confirm.status, 200);
  assertEquals(confirm.headers.get("x-thesis-content-type"), "text/html; charset=utf-8");
  assertStringIncludes(
    await confirm.text(),
    '<form method="post" action="/v1/email/unsubscribe?token=good-token"><button type="submit">Unsubscribe</button></form>',
  );
  assertEquals(optOuts.length, 0);

  const done = await post.handler(ctx(jsonRequest("POST", "/v1/email/unsubscribe?token=good-token")));
  assertEquals(done.status, 200);
  assertStringIncludes(await done.text(), "You will no longer get Thesis notification emails.");
  assertEquals(optOuts, [{ userId: OWNER, optOut: true }]);

  const badPost = await post.handler(ctx(jsonRequest("POST", "/v1/email/unsubscribe")));
  assertEquals(badPost.status, 400);
  assertEquals(optOuts.length, 1);
});

Deno.test("unsubscribe uses the real signed token with EMAIL_LINK_SECRET", async () => {
  Deno.env.set("EMAIL_LINK_SECRET", "unsubscribe-test-secret");
  try {
    const optOuts: string[] = [];
    const real = webRoutes({
      share: fakeReportsDeps(seededState()),
      unsubscribe: {
        verify: defaultVerify,
        setEmailOptOut: (input) => {
          optOuts.push(input.userId);
          return Promise.resolve();
        },
      },
      rateLimit: () => Promise.resolve(null),
    });
    const token = await signUnsubscribeToken("user-42");
    const res = await route(real, "POST", "/v1/email/unsubscribe").handler(
      ctx(jsonRequest("POST", `/v1/email/unsubscribe?token=${token}`)),
    );
    assertEquals(res.status, 200);
    assertEquals(optOuts, ["user-42"]);
  } finally {
    Deno.env.delete("EMAIL_LINK_SECRET");
  }
});

Deno.test("web routes are public and rate limited except legal pages", async () => {
  const { routes } = deps({ rateLimit: () => Promise.resolve(new Response("{}", { status: 429 })) });
  assertEquals(routes.map((r) => `${r.method} ${r.path} ${r.auth}`), [
    "GET / none",
    "GET /support none",
    "GET /legal/privacy none",
    "GET /legal/terms none",
    "GET /r/:token none",
    "GET /v1/email/unsubscribe none",
    "POST /v1/email/unsubscribe none",
    "GET /owner none",
    "POST /owner none",
  ]);
  const statuses = [];
  for (const r of routes) {
    statuses.push(
      (await r.handler(ctx(jsonRequest(r.method, "/x?token=good-token"), { params: { token: TOKEN } })))
        .status,
    );
  }
  // The last two are the owner's page: no key is set here, so it does not exist.
  assertEquals(statuses, [200, 200, 200, 200, 429, 429, 429, 404, 404]);
});

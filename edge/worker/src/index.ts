// Thesis front door (DECISIONS D2, H2, H11).
// A Cloudflare Worker on its free workers.dev address. It forwards every request to the Supabase `api`
// Edge Function, puts HTML content types back (Supabase rewrites text/html to text/plain without a
// custom domain), and pings /health?db=1 once a day so the free project does not pause. In the morning it asks
// the api every 15 minutes to start the daily jobs that are due, and once an hour, all day, it makes the same call
// so the api can look for problems. When that call fails twice it sends the owner an alarm itself.
// Plain TypeScript, no dependencies. Docs: docs/rebuild/M1-worker.md.

// Minimal Cloudflare types, declared here so `deno check` works without @cloudflare/workers-types.
export interface Env {
  API_ORIGIN?: string;
  API_FUNCTION?: string;
  // Optional Worker secret (wrangler secret put EDGE_TOKEN). Sent upstream as x-thesis-edge-token.
  EDGE_TOKEN?: string;
  // Optional Worker secret: where the alarm goes when the api does not answer (DECISIONS D16). The same address
  // as the api secret ALARM_URL, for example a free ntfy topic.
  ALARM_URL?: string;
}

export interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

export interface ScheduledController {
  cron: string;
  scheduledTime: number;
}

export type FetchFn = (input: Request) => Promise<Response>;

export const DEFAULT_ORIGIN = "https://oizahjzcowflmrffoxjg.supabase.co";
export const DEFAULT_FUNCTION = "api";

// Headers that belong to one connection and must not be forwarded (RFC 9110 7.6.1), plus host.
const HOP_BY_HOP = [
  "connection",
  "keep-alive",
  "proxy-connection",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
];

// Header contract with the api (see docs/rebuild/M1-worker.md).
const H_CONTENT_TYPE = "x-thesis-content-type";
const H_CSP = "x-thesis-csp";
const H_CLIENT_IP = "x-thesis-client-ip";
const H_EDGE_TOKEN = "x-thesis-edge-token";
const H_TIMER = "x-thesis-timer";

// Two of the three times in wrangler.toml. Any other trigger is the morning timer.
export const KEEP_ALIVE_CRON = "17 4 * * *";
export const HOURLY_CRON = "5 * * * *";
const RETRY_AFTER_MS = 30_000;
const ALARM_TIMEOUT_MS = 8_000;

function origin(env: Env): string {
  return (env.API_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, "");
}

// Only `api` (the preview functions api-m1..api-m4 were removed, audit S6), so a bad var cannot send traffic
// to another function.
function functionName(_env: Env): string {
  return DEFAULT_FUNCTION;
}

// Audit S9: the internal routes (scheduled jobs, Deep Dive runner, push and Pulse dispatch) are never served
// through the front door. Their callers use the function URL with the internal token.
export function isInternalPath(path: string): boolean {
  return /^\/functions\/v1\/[^/]+\/internal(\/|$)/.test(path);
}

function jsonError(status: number, error: string, message: string): Response {
  return new Response(JSON.stringify({ error, error_message: message }), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

// Maps an incoming path to the api's path. Returns null for /functions/v1/<other function>.
// The app's paths sit at the root (/auth/login, /legal/terms). A request that already carries
// /functions/v1/<our function> is stripped once so it is not prefixed twice.
export function upstreamPath(pathname: string, fn: string): string | null {
  const prefix = `/functions/v1/${fn}`;
  let path = pathname;
  if (path === prefix || path.startsWith(prefix + "/")) {
    path = path.slice(prefix.length);
  } else if (path === "/functions/v1" || path.startsWith("/functions/v1/")) {
    return null;
  }
  if (path === "/") path = "";
  return `${prefix}${path}`;
}

function requestHeaders(req: Request, env: Env): Headers {
  const h = new Headers();
  for (const [k, v] of req.headers) {
    const key = k.toLowerCase();
    if (HOP_BY_HOP.includes(key)) continue;
    // Callers may not set our own x-thesis-* headers.
    if (key.startsWith("x-thesis-")) continue;
    h.set(k, v);
  }
  const ip = req.headers.get("cf-connecting-ip");
  if (ip) h.set(H_CLIENT_IP, ip.trim());
  if (env.EDGE_TOKEN) h.set(H_EDGE_TOKEN, env.EDGE_TOKEN);
  return h;
}

// Copies upstream headers and applies the HTML fix.
export function responseHeaders(upstream: Headers): Headers {
  const h = new Headers();
  for (const [k, v] of upstream) {
    if (!HOP_BY_HOP.includes(k.toLowerCase())) h.set(k, v);
  }
  const htmlType = upstream.get(H_CONTENT_TYPE);
  if (htmlType) {
    h.set("content-type", htmlType);
    // Any content-security-policy on a marked response is Supabase's (it sandboxes the page).
    // The api's own policy travels as x-thesis-csp.
    h.delete("content-security-policy");
    const csp = upstream.get(H_CSP);
    if (csp) h.set("content-security-policy", csp);
  }
  // Never leak the contract headers to the browser.
  for (const k of [...h.keys()]) {
    if (k.toLowerCase().startsWith("x-thesis-")) h.delete(k);
  }
  return h;
}

export async function forward(
  req: Request,
  env: Env,
  fetchFn: FetchFn,
): Promise<Response> {
  const url = new URL(req.url);
  const path = upstreamPath(url.pathname, functionName(env));
  if (path === null || isInternalPath(path)) return jsonError(404, "not_found", "Not found.");
  const target = `${origin(env)}${path}${url.search}`;
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const init: RequestInit & { duplex?: "half" } = {
    method: req.method,
    headers: requestHeaders(req, env),
    body: hasBody ? req.body : undefined,
    redirect: "manual",
  };
  if (hasBody && req.body) init.duplex = "half"; // needed for streamed bodies outside Workers
  let upstream: Response;
  try {
    upstream = await fetchFn(new Request(target, init));
  } catch {
    console.log(
      JSON.stringify({ event: "upstream_error", method: req.method }),
    );
    return jsonError(
      502,
      "service_unavailable",
      "The service is unavailable. Try again shortly.",
    );
  }
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders(upstream.headers),
  });
}

// Daily keep-alive (H11): one request that touches the database. Logs the status only.
// It carries the edge token, because the api answers 404 to direct calls without it (audit S1).
export async function keepAlive(env: Env, fetchFn: FetchFn): Promise<number> {
  const url = `${origin(env)}/functions/v1/${functionName(env)}/health?db=1`;
  const headers = new Headers();
  if (env.EDGE_TOKEN) headers.set(H_EDGE_TOKEN, env.EDGE_TOKEN);
  try {
    const res = await fetchFn(new Request(url, { method: "GET", headers }));
    await res.body?.cancel();
    console.log(JSON.stringify({ event: "keep_alive", status: res.status }));
    return res.status;
  } catch {
    console.log(JSON.stringify({ event: "keep_alive", status: 0 }));
    return 0;
  }
}

// Morning timer: the api starts the GitHub jobs that are due (_lib/jobs/timer.ts). A visitor cannot make this
// call through the front door: /internal/* answers 404 there and x-thesis-* headers are dropped.
export async function morningTimer(env: Env, fetchFn: FetchFn): Promise<number> {
  return (await timerCall(env, fetchFn)).status;
}

// What one timer call gave. `fromTimer`: the body is the timer's own answer ({ started, already_started, failed }).
// A gateway in front of the api can also say 200 or 502, and that is not the api answering.
interface TimerAnswer {
  status: number;
  fromTimer: boolean;
}

async function timerCall(env: Env, fetchFn: FetchFn): Promise<TimerAnswer> {
  const url = `${origin(env)}/functions/v1/${functionName(env)}/internal/timer`;
  const headers = new Headers({ [H_TIMER]: "1" });
  if (env.EDGE_TOKEN) headers.set(H_EDGE_TOKEN, env.EDGE_TOKEN);
  try {
    const res = await fetchFn(new Request(url, { method: "POST", headers }));
    const fromTimer = await hasTimerBody(res);
    console.log(JSON.stringify({ event: "morning_timer", status: res.status }));
    return { status: res.status, fromTimer };
  } catch {
    console.log(JSON.stringify({ event: "morning_timer", status: 0 }));
    return { status: 0, fromTimer: false };
  }
}

async function hasTimerBody(res: Response): Promise<boolean> {
  try {
    const body = await res.json() as { failed?: unknown } | null;
    return Array.isArray(body?.failed);
  } catch {
    return false;
  }
}

// The api's own answers to the timer call: 200, or 502 when GitHub refused a start. The api reports that one itself.
const timerAnswered = (answer: TimerAnswer): boolean =>
  answer.fromTimer && (answer.status === 200 || answer.status === 502);

// Only https, and never logged: the address is the secret.
function alarmUrl(env: Env): string | undefined {
  const value = (env.ALARM_URL ?? "").trim();
  if (value.length > 300) return undefined;
  try {
    return new URL(value).protocol === "https:" ? value : undefined;
  } catch {
    return undefined;
  }
}

// One POST of plain text, the same shape the api sends (supabase/functions/_lib/ops/alarm.ts).
export async function sendAlarm(env: Env, fetchFn: FetchFn, status: number): Promise<boolean> {
  const url = alarmUrl(env);
  if (!url) {
    console.log(JSON.stringify({ event: "alarm", sent: false, reason: "no_address" }));
    return false;
  }
  const down = status === 0 || status >= 500;
  const title = down ? "Thesis: the server does not answer" : "Thesis: the hourly check is refused";
  const body = status === 0
    ? "The front door could not reach the server, twice in a row. The app cannot load anything until it is back. " +
      "Look at the Supabase dashboard."
    : `The hourly check got status ${status} and not the timer's own answer, twice in a row. ` +
      "The morning jobs and the other alarms may not work. Look at the logs of the api function in Supabase.";
  try {
    const res = await fetchFn(
      new Request(url, {
        method: "POST",
        headers: { "content-type": "text/plain; charset=utf-8", title, tags: "warning" },
        body,
        signal: AbortSignal.timeout(ALARM_TIMEOUT_MS),
      }),
    );
    await res.body?.cancel();
    console.log(JSON.stringify({ event: "alarm", sent: res.ok, status }));
    return res.ok;
  } catch {
    console.log(JSON.stringify({ event: "alarm", sent: false, status }));
    return false;
  }
}

export type WaitFn = (ms: number) => Promise<void>;
const sleep: WaitFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The hourly look (DECISIONS D16): the timer call, all day, so the api also looks for things that need the owner
// outside the morning. An api that is down cannot report it, so after two failed calls the Worker sends the alarm.
// This trigger runs once an hour, so there is at most one alarm an hour.
export async function hourlyLook(env: Env, fetchFn: FetchFn, wait: WaitFn = sleep): Promise<number> {
  let answer = await timerCall(env, fetchFn);
  if (timerAnswered(answer)) return answer.status;
  await wait(RETRY_AFTER_MS);
  answer = await timerCall(env, fetchFn);
  if (!timerAnswered(answer)) await sendAlarm(env, fetchFn, answer.status);
  return answer.status;
}

export function createWorker(fetchFn: FetchFn = (r) => fetch(r), wait: WaitFn = sleep) {
  const hourly = (env: Env, fn: FetchFn) => hourlyLook(env, fn, wait);
  return {
    fetch(req: Request, env: Env, _ctx?: ExecutionContext): Promise<Response> {
      return forward(req, env ?? {}, fetchFn);
    },
    scheduled(
      controller: ScheduledController,
      env: Env,
      ctx: ExecutionContext,
    ): Promise<void> {
      const call = controller.cron === KEEP_ALIVE_CRON
        ? keepAlive
        : controller.cron === HOURLY_CRON
        ? hourly
        : morningTimer;
      const done = call(env ?? {}, fetchFn).then(() => {});
      ctx.waitUntil(done);
      return done;
    },
  };
}

export default createWorker();

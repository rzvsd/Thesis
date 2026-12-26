// The HTML of the owner's private page (DECISIONS D16). Plain, made for a phone, no script. Everything a person wrote
// goes through escapeHtml.
import type { Problem } from "../../../_lib/ops/alarm.ts";
import type { Numbers } from "../../../_lib/ops/numbers.ts";
import { DB_LIMIT_BYTES } from "../../../_lib/ops/watch.ts";
import { escapeHtml } from "./html.ts";

const STYLE = [
  "body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:0 auto;padding:1.25rem 1rem 3rem;color:#1a1a1a;background:#fbf9f4}",
  "h1{font:600 1.7rem/1.2 Georgia,serif;margin:.5rem 0 .25rem}",
  "h2{font:600 1.15rem/1.3 Georgia,serif;margin:2rem 0 .5rem}",
  ".note{color:#6b6455;font-size:.9rem}",
  ".box{border:1px solid #d9d2c0;border-radius:.6rem;padding:.75rem 1rem;margin:.75rem 0;background:#fff}",
  ".bad{border-color:#b3261e;background:#fdf1ef}",
  ".good{border-color:#3c7a4b;background:#f0f7f1}",
  ".tiles{display:flex;flex-wrap:wrap;gap:.6rem}",
  ".tile{flex:1 1 8rem;border:1px solid #d9d2c0;border-radius:.6rem;padding:.6rem .8rem;background:#fff}",
  ".tile b{display:block;font-size:1.5rem;line-height:1.2}",
  "table{border-collapse:collapse;width:100%;font-size:.92rem}",
  "th,td{text-align:right;padding:.3rem .4rem;border-bottom:1px solid #e6e0d0}",
  "th:first-child,td:first-child{text-align:left}",
  ".scroll{overflow-x:auto}",
  ".msg{white-space:pre-wrap;overflow-wrap:anywhere;margin:.35rem 0 0}",
  "label{display:block;margin:1rem 0}",
  "input{display:block;width:100%;padding:.6rem;margin-top:.3rem;box-sizing:border-box;font-size:1rem}",
  "button{padding:.7rem 1.2rem;font-size:1rem}",
  "@media (prefers-color-scheme:dark){body{color:#ece7da;background:#14130f}.note{color:#a59d89}.box,.tile{background:#1d1b16;border-color:#3a362c}.bad{background:#3a1d1a;border-color:#d0675f}.good{background:#1a2a1e;border-color:#5d9a6c}th,td{border-color:#3a362c}}",
].join("\n");

export function shell(title: string, body: string): string {
  return [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex, nofollow">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>\n${STYLE}\n</style></head><body>`,
    body,
    "</body></html>",
  ].join("\n");
}

export function keyForm(wrong = false): string {
  return shell(
    "Thesis numbers",
    [
      "<h1>Thesis numbers</h1>",
      '<p class="note">For the person who runs Thesis.</p>',
      wrong ? '<p class="box bad">That key is not right.</p>' : "",
      '<form method="post" action="/owner">',
      '<label>Key <input type="password" name="key" required autocomplete="current-password" maxlength="200"></label>',
      '<button type="submit">Show the numbers</button>',
      "</form>",
    ].filter((line) => line !== "").join("\n"),
  );
}

function when(iso: string | null, zone: string): string {
  if (!iso) return "never";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "never";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(ms));
}

function dayLabel(day: string): string {
  const ms = Date.parse(`${day}T12:00:00Z`);
  if (Number.isNaN(ms)) return day;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  })
    .format(new Date(ms));
}

const tile = (value: string | number, label: string): string =>
  `<div class="tile"><b>${escapeHtml(String(value))}</b>${escapeHtml(label)}</div>`;

function seconds(value: number | null): string {
  if (value === null) return "not known yet";
  return value < 120 ? `${value} seconds` : `${Math.round(value / 60)} minutes`;
}

const CODE: Record<string, string> = {
  would_pay_yes: "would pay",
  would_pay_maybe: "would maybe pay",
  would_pay_no: "would not pay",
};

const KIND: Record<string, string> = {
  app: "Report a problem",
  report: "About a Deep Dive",
  subscription: "About the old paid plan",
};

function messageBox(m: Numbers["messages"][number], zone: string): string {
  const about = [
    KIND[m.kind] ?? m.kind,
    m.kind === "app" ? "" : CODE[m.code] ?? m.code,
    m.ticker ?? "",
    m.appVersion ? `app ${m.appVersion}` : "",
    m.osVersion ?? "",
  ].filter((part) => part !== "").join(" · ");
  return `<div class="box"><span class="note">${escapeHtml(when(m.at, zone))} · ${escapeHtml(about)}</span>` +
    (m.text ? `<p class="msg">${escapeHtml(m.text)}</p>` : "") + "</div>";
}

// A sent alarm is stored by its key (_lib/ops/watch.ts). The page shows what it was about.
const ALARM_NAMES: Record<string, string> = {
  timer: "a morning job could not be started",
  pulse: "Morning markets was late",
  deep_dive_failed: "Deep Dives failed",
  deep_dive_cap: "the daily Deep Dive limit was reached",
  db_size: "the database is filling up",
  message: "a new message from a person",
  test: "the test message (alarms are on)",
};

function alarmName(key: string): string {
  return ALARM_NAMES[key.split(":")[0]] ?? key;
}

export function numbersPage(n: Numbers, problems: Problem[], alarmsOn: boolean): string {
  // A new message has its own part of the page. It is an alarm, not a problem.
  const shown = problems.filter((p) => !p.key.startsWith("message:"));
  const mb = (bytes: number) => Math.round(bytes / (1024 * 1024));
  const alerts = (state: string) => n.alerts7[state] ?? 0;
  const body = [
    "<h1>Thesis numbers</h1>",
    `<p class="note">As of ${escapeHtml(when(n.at, n.zone))} (${
      escapeHtml(n.zone)
    }). Load the page again for new numbers.</p>`,

    shown.length === 0
      ? '<div class="box good">Nothing needs you right now.</div>'
      : shown.map((p) =>
        `<div class="box bad"><strong>${escapeHtml(p.title.replace(/^Thesis: /, ""))}</strong><br>${
          escapeHtml(p.body)
        }</div>`
      ).join("\n"),
    alarmsOn
      ? ""
      : '<p class="note">Alarms are not sent to your phone yet: the secret ALARM_URL is not set.</p>',

    "<h2>People</h2>",
    '<div class="tiles">',
    tile(n.ids.total, "hidden IDs in total"),
    tile(n.ids.today, "new today"),
    tile(n.ids.days7, "new in 7 days"),
    tile(n.ids.days30, "new in 30 days"),
    "</div>",
    '<div class="tiles" style="margin-top:.6rem">',
    tile(n.active.today, "phones active today"),
    tile(n.active.days7, "active in 7 days"),
    tile(n.active.days30, "active in 30 days"),
    tile(n.pushDevices, "phones that can get alerts"),
    tile(`${n.cameBack.back} of ${n.cameBack.of}`, "came back after a week"),
    "</div>",
    '<p class="note">One hidden ID is one install of the app. A phone counts as active on a day when it asked the ' +
    "server for something. The app also refreshes by itself, so this is a little more than people who opened it. " +
    "Your own test phones count too. Came back after a week: of the IDs that were new 7 to 35 days ago, those active " +
    "again 7 days or more after their first day.</p>",

    `<h2>The last ${n.days.length} days</h2>`,
    '<div class="scroll"><table>',
    "<tr><th>Day</th><th>New IDs</th><th>Active</th><th>Deep Dives asked</th><th>Failed</th><th>Messages</th></tr>",
    ...n.days.map((d) =>
      `<tr><td>${
        escapeHtml(dayLabel(d.day))
      }</td><td>${d.newIds}</td><td>${d.active}</td><td>${d.deepDives}</td><td>${d.deepDivesFailed}</td><td>${d.messages}</td></tr>`
    ),
    "</table></div>",

    "<h2>Deep Dives</h2>",
    '<div class="tiles">',
    tile(`${n.deepDives.startedToday} of ${n.deepDives.cap}`, "started today (daily limit)"),
    tile(n.deepDives.complete7, "ready in 7 days"),
    tile(n.deepDives.failed7, "failed in 7 days"),
    tile(seconds(n.deepDives.medianSeconds7), "usual wait"),
    "</div>",

    "<h2>Would pay EUR 9.99</h2>",
    '<div class="tiles">',
    tile(n.wouldPay.yes, "yes"),
    tile(n.wouldPay.maybe, "maybe"),
    tile(n.wouldPay.no, "no"),
    "</div>",
    '<p class="note">Asked at the end of a Deep Dive. The last 30 days, one answer per person, the newest.</p>',
    ...n.wouldPay.comments.map((m) => messageBox(m, n.zone)),

    "<h2>Data that must arrive by itself</h2>",
    '<div class="box">',
    `Morning markets last made: <strong>${escapeHtml(when(n.data.lastPulseAt, n.zone))}</strong><br>`,
    `Fund prices up to: <strong>${escapeHtml(n.data.fundsUpTo ?? "none")}</strong><br>`,
    `Share prices up to: <strong>${escapeHtml(n.data.pricesUpTo ?? "none")}</strong><br>`,
    `Newest news item seen: <strong>${escapeHtml(when(n.data.newsNewestAt, n.zone))}</strong>`,
    "</div>",

    "<h2>Alerts in 7 days</h2>",
    '<div class="tiles">',
    tile(alerts("sent"), "sent"),
    tile(alerts("partial_failure"), "reached only some phones"),
    tile(alerts("failed"), "failed"),
    tile(alerts("not_sent"), "not sent"),
    "</div>",

    "<h2>Database</h2>",
    `<div class="box">${mb(n.dbBytes)} MB of ${mb(DB_LIMIT_BYTES)} MB used.</div>`,

    `<h2>What people wrote (newest ${n.messages.length})</h2>`,
    n.messages.length === 0
      ? '<p class="note">Nothing yet.</p>'
      : n.messages.map((m) => messageBox(m, n.zone)).join("\n"),
    '<p class="note">There are no accounts, so a message can only be answered when the person wrote an address in it.</p>',

    "<h2>Alarms sent in the last day</h2>",
    n.alarms24h.length === 0 ? '<p class="note">None.</p>' : "<ul>" +
      n.alarms24h.map((a) => `<li>${escapeHtml(when(a.at, n.zone))}: ${escapeHtml(alarmName(a.key))}</li>`)
        .join("") +
      "</ul>",
  ];
  return shell("Thesis numbers", body.filter((line) => line !== "").join("\n"));
}

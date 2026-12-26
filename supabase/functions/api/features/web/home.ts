// GET / and GET /support (DECISIONS D15): what Thesis is, and how to reach the person who runs it. The store page and
// the app link here. Two optional api secrets fill the open spots: SUPPORT_EMAIL (a contact address) and
// PLAY_STORE_URL (the app's page on Google Play). Without them the pages point to "Report a problem" in the app.
import { salesOpen } from "../../../_lib/billing/deep_dive_sales.ts";
import { env } from "../../../_shared/env.ts";
import { escapeHtml } from "./html.ts";

export const HOME_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export const HOME_HEADERS = { "cache-control": "public, max-age=300" };

export const REPORT_A_PROBLEM_PATH = "Settings > Help and legal > Report a problem";

// A plain address only: it is printed into a mailto link.
export function supportEmail(): string | undefined {
  const value = env("SUPPORT_EMAIL")?.trim() ?? "";
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(value) && value.length <= 120
    ? value
    : undefined;
}

// Only a page on Google Play itself.
export function playStoreUrl(): string | undefined {
  const value = env("PLAY_STORE_URL")?.trim() ?? "";
  return /^https:\/\/play\.google\.com\/store\/apps\/details\?id=[A-Za-z0-9._]+$/.test(value)
    ? value
    : undefined;
}

function shell(title: string, body: string): string {
  return [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    "<style>",
    "body{font:17px/1.6 system-ui,sans-serif;max-width:40rem;margin:0 auto;padding:2rem 1.25rem 3rem;color:#1a1a1a;background:#fbf9f4}",
    "h1{font:600 2.4rem/1.15 Georgia,'Times New Roman',serif;margin:1rem 0 .5rem}",
    "h2{font:600 1.3rem/1.3 Georgia,'Times New Roman',serif;margin:2.25rem 0 .5rem}",
    ".lead{font-size:1.2rem;color:#4a4436}",
    ".note{color:#6b6455;font-size:.95rem}",
    "a{color:#7a5c12}",
    ".button{display:inline-block;margin:.5rem 0;padding:.7rem 1.2rem;border-radius:.6rem;background:#1a1a1a;color:#fbf9f4;text-decoration:none;font-weight:600}",
    "ul{padding-left:1.2rem}li{margin:.35rem 0}",
    "footer{margin-top:3rem;padding-top:1rem;border-top:1px solid #d9d2c0;font-size:.95rem}",
    "footer a{margin-right:1rem}",
    "@media (prefers-color-scheme:dark){body{color:#ece7da;background:#14130f}.lead{color:#c9c1ad}.note{color:#a59d89}a{color:#e0bd62}.button{background:#e0bd62;color:#14130f}footer{border-color:#3a362c}}",
    "</style></head><body>",
    body,
    '<footer><a href="/">Thesis</a><a href="/support">Help</a><a href="/legal/privacy">Privacy Policy</a>' +
    '<a href="/legal/terms">Terms of Service</a><a href="/auth/delete-account">Delete your data</a></footer>',
    "</body></html>",
  ].join("\n");
}

function contactLines(): string {
  const email = supportEmail();
  const inApp =
    `<li>In the app: ${escapeHtml(REPORT_A_PROBLEM_PATH)}. We read every message. The app has no accounts, ` +
    "so we can only answer if you add an email address to your message.</li>";
  const byMail = email
    ? `<li>By email: <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></li>`
    : "";
  return `<ul>${inApp}${byMail}</ul>`;
}

export function homePage(): string {
  const store = playStoreUrl();
  return shell(
    "Thesis: company research from official filings",
    [
      "<h1>Thesis</h1>",
      '<p class="lead">Company research from official filings. Free, no sign-up.</p>',
      "<p>Thesis is an Android app for people who own shares or think about buying some. It reads the reports that " +
      "US companies send to the SEC, the US market regulator, and shows in plain words what changed.</p>",
      "<ul>",
      "<li><strong>Morning markets.</strong> What moved, every trading day, from official sources.</li>",
      "<li><strong>Your companies.</strong> Key numbers, new reports and an alert when something changes.</li>",
      "<li><strong>Deep Dive.</strong> A longer look at one company, built from its own numbers.</li>",
      "</ul>",
      store ? `<p><a class="button" href="${escapeHtml(store)}">Get it on Google Play</a></p>` : "",
      '<p class="note">Thesis is a research tool, not financial advice.</p>',
      "<h2>Contact</h2>",
      contactLines(),
    ].filter((line) => line !== "").join("\n"),
  );
}

export function supportPage(): string {
  return shell(
    "Help with Thesis",
    [
      "<h1>Help with Thesis</h1>",
      "<h2>Tell us about a problem</h2>",
      contactLines(),
      "<h2>A new phone</h2>",
      "<p>Thesis has no accounts. Your companies and notes hang on a recovery code that the app made for you. " +
      "If your phone's backup is on, a new phone finds it by itself. To be safe, write the code down: " +
      "Settings &gt; Your data on a new phone &gt; Show my recovery code. " +
      "We do not keep the code and cannot send it to you.</p>",
      // Only while Deep Dives are for sale.
      salesOpen()
        ? "<h2>A Deep Dive you bought is gone</h2>\n<p>This happens on a new phone without your recovery code. Google's " +
          "receipt has an order number that starts with GPA. Open the same company in Thesis, go to its Deep Dive, and " +
          "enter the number on the screen that asks you to pay. Keep the number private.</p>"
        : "",
      "<h2>Delete your data</h2>",
      "<p>In the app: Settings &gt; Your data &gt; Delete my data. Without the app: " +
      '<a href="/auth/delete-account">delete your data here</a> with your recovery code.</p>',
    ].filter((line) => line !== "").join("\n"),
  );
}

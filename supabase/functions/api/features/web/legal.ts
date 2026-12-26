// GET /legal/privacy and /legal/terms (trailing slash accepted by the router). Ported from
// apps/product-api/src/routes/legal-routes.ts; the page markup is unchanged. No rate limit: the old server served
// these before the rate limiter and the runtime.
// Three api secrets fill in who runs Thesis: OWNER_NAME, OWNER_ADDRESS and SUPPORT_EMAIL. They are secrets only because
// the repository is public and keeps everything for ever. An empty one leaves its [PLACEHOLDER] on the page.
import { env } from "../../../_shared/env.ts";
import { supportEmail } from "./home.ts";
import { LEGAL_DOCUMENTS, LEGAL_DRAFT_BANNER, type LegalDocument } from "./legal_texts.ts";

export const LEGAL_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export const LEGAL_HEADERS = { "cache-control": "public, max-age=300" };

export function legalPage(slug: LegalDocument["slug"]): string {
  const document = LEGAL_DOCUMENTS[slug];
  return renderLegalPage({ ...document, markdown: withOwner(document.markdown) });
}

function withOwner(markdown: string): string {
  // One line of plain text: the page has its own headings, lists and bold.
  const line = (name: string) => env(name)?.replace(/[*\s]+/g, " ").trim().slice(0, 200);
  const known: Record<string, string | undefined> = {
    "[OWNER NAME]": line("OWNER_NAME"),
    "[OWNER ADDRESS]": line("OWNER_ADDRESS"),
    "[CONTACT EMAIL]": supportEmail(),
  };
  return markdown.replace(/\[(OWNER NAME|OWNER ADDRESS|CONTACT EMAIL)\]/g, (blank) => known[blank] || blank);
}

function renderLegalPage(document: LegalDocument): string {
  return [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(document.title)}</title>`,
    "<style>",
    "body{font:16px/1.6 system-ui,sans-serif;max-width:46rem;margin:0 auto;padding:1rem;color:#1a1a1a;background:#fff}",
    ".draft{position:sticky;top:0;background:#b00020;color:#fff;font-weight:700;padding:.75rem 1rem;text-align:center}",
    "h1{font-size:1.6rem;margin-top:2rem}h2{font-size:1.25rem;margin-top:1.75rem}h3{font-size:1.05rem}",
    "@media (prefers-color-scheme:dark){body{color:#e8e8e8;background:#121212}}",
    "</style></head><body>",
    `<div class="draft" role="alert">${escapeHtml(LEGAL_DRAFT_BANNER)}</div>`,
    renderMarkdown(document.markdown),
    "</body></html>",
  ].join("\n");
}

// Renders the small markdown subset used in legal-texts.ts.
function renderMarkdown(markdown: string): string {
  const html: string[] = [];
  let paragraph: string[] = [];
  let listOpen = false;

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      html.push(`<p>${inline(paragraph.join(" "))}</p>`);
      paragraph = [];
    }
  };
  const closeList = () => {
    if (listOpen) {
      html.push("</ul>");
      listOpen = false;
    }
  };

  for (const rawLine of markdown.split("\n")) {
    const line = rawLine.trim();
    const heading = /^(#{1,3}) (.+)$/.exec(line);
    if (!line) {
      flushParagraph();
      closeList();
    } else if (heading) {
      flushParagraph();
      closeList();
      const [, hashes = "#", text = ""] = heading;
      html.push(`<h${hashes.length}>${inline(text)}</h${hashes.length}>`);
    } else if (line.startsWith("- ")) {
      flushParagraph();
      if (!listOpen) {
        html.push("<ul>");
        listOpen = true;
      }
      html.push(`<li>${inline(line.slice(2))}</li>`);
    } else {
      closeList();
      paragraph.push(line);
    }
  }
  flushParagraph();
  closeList();
  return html.join("\n");
}

function inline(text: string): string {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

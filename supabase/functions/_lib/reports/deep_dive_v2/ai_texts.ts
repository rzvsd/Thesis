// Deep Dive 2.0: the AI texts of a report. Pure TS (no Deno APIs).
// The runner writes them from the company's SEC reports and checks every figure against that source
// (apps/dexter-worker/src/section-sources). It ends each such text with a line that says where it comes from. Only
// texts with that line are shown: test texts and texts made before the check have none, and their figures can be wrong.

import { esc } from "./format.ts";

export interface AiText {
  id: string;
  title: string;
  /** Plain text: paragraphs, and bullets that start with "- ". */
  body: string;
  /** The line that says where the text comes from. */
  credit: string;
}

/** Title and chapter of each AI text, in page order. */
const PLACES: Array<{ id: string; title: string; chapter: string }> = [
  { id: "quarter_over_quarter_changes", title: "The newest quarter", chapter: "financials" },
  { id: "year_over_year_changes", title: "Against a year earlier", chapter: "financials" },
  { id: "revenue_margin_analysis", title: "Sales and margins", chapter: "financials" },
  { id: "debt_liquidity", title: "Cash and debt", chapter: "financials" },
  { id: "management_commentary", title: "What management says", chapter: "events" },
  { id: "acquisitions_major_events", title: "Deals and other events", chapter: "events" },
];

/** The credit lines of the runner (fact-sheet.ts there). A test on each side holds these words in place. */
const CREDIT = /^Source: the company's (?:reports to the SEC|own words in )/;

/** Words that rate the share or tell the reader what to do (SPEC section 4). A text with one is left out. */
const ADVICE =
  /\b(?:(?:under|over)valued|(?:under|over)weight|outperform|bullish|bearish|price targets?|upside|downside|we recommend|(?:you|investors|shareholders) should|(?:buy|sell|hold) (?:the|this|its) (?:stock|shares?))\b/i;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/** The page has no em dashes and no exclamation marks. */
const plain = (text: string): string => text.replace(/\s*—\s*/g, ", ").replace(/!/g, ".");

/** The AI texts of a stored report that the page may show, in page order. */
export function readAiTexts(report: Rec): AiText[] {
  const sections = Array.isArray(report.sections) ? report.sections.filter(isRec) : [];
  return PLACES.flatMap(({ id, title }) => {
    const section = sections.find((s) => s.section_id === id);
    if (!section || section.status !== "complete" || typeof section.body !== "string") return [];
    const lines = section.body.trim().split("\n");
    const credit = (lines.pop() ?? "").trim();
    const body = plain(lines.join("\n").trim());
    return body && CREDIT.test(credit) && !ADVICE.test(body) ? [{ id, title, body, credit }] : [];
  });
}

/** Paragraphs and lists. Every line is escaped. */
function bodyHtml(body: string): string {
  return body.split(/\n\s*\n/).map((block) => {
    let html = "", words: string[] = [], items: string[] = [];
    const flush = () => {
      if (words.length) html += `<p>${esc(words.join(" "))}</p>`;
      if (items.length) html += `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
      words = [];
      items = [];
    };
    for (const line of block.split("\n").map((l) => l.trim()).filter(Boolean)) {
      const item = /^[-*•]\s+(.*)$/.exec(line);
      if (item ? words.length : items.length) flush();
      if (item) items.push(item[1]);
      else words.push(line);
    }
    flush();
    return html;
  }).join("");
}

/** The AI texts of one chapter, with a plain label that says a machine wrote them. "" when it has none. */
export function aiTextsHtml(chapterId: string, texts: AiText[]): string {
  const ids = new Set(PLACES.filter((place) => place.chapter === chapterId).map((place) => place.id));
  const shown = texts.filter((text) => ids.has(text.id));
  if (!shown.length) return "";
  const src = (credit: string) => `<p class="src">${esc(credit)}</p>`;
  // Texts with the same source name it once, under the panel.
  const oneSource = shown.length > 1 && shown.every((text) => text.credit === shown[0].credit);
  return `<div class="ai"><p class="ai-note"><b>Written by AI</b>From the company's reports to the SEC. A program checks that every figure stands in them. The wording can still be wrong.</p>${
    shown.map((text) =>
      `<article class="ai-text" id="ai-${esc(text.id)}"><h3>${esc(text.title)}</h3>${bodyHtml(text.body)}${
        oneSource ? "" : src(text.credit)
      }</article>`
    ).join("")
  }${oneSource ? src(shown[0].credit) : ""}</div>`;
}

// The company filings an issue made of official numbers lists, in plain words.
import { filingPage } from "../../reports/readable_links.ts";
import { filingTitle } from "../../sec/filings.ts";
import type { CanonicalEvent, MarketPulseReport } from "./contracts.ts";
import { dayWords } from "./official_editorial.ts";

const INSIDE: Record<string, string> = {
  "3": "the shares a new insider owns (Form 3)",
  "4": "shares that an insider bought, sold or received (Form 4)",
  "5": "shares that an insider bought, sold or received (Form 5)",
  "144": "an insider's plan to sell shares (Form 144)",
};

function filingWords(event: CanonicalEvent): string {
  const form = String(event.metadata?.latest_form ?? "").trim();
  const what = INSIDE[form] ?? filingTitle(form, "") ?? (form ? `a document of type ${form}` : "a document");
  const words = /^[A-Z][a-z]/.test(what) ? `${what[0].toLowerCase()}${what.slice(1)}` : what;
  return `${event.subject_id} reported to the SEC on ${dayWords(event.occurred_at.slice(0, 10))}: ${words}`;
}

function pageOf(event: CanonicalEvent): string | undefined {
  const { cik, accession_number: accession } = event.metadata ?? {};
  return typeof cik === "string" && typeof accession === "string" ? filingPage(cik, accession) : undefined;
}

/**
 * The new filings. The SEC gives a filing's day and no hour, so the day the cycle starts counts too, and what the last
 * issue already listed is left out. Readings of economic series are no events: their time is only when they were read.
 */
export function officialFilings(
  events: CanonicalEvent[],
  cycleStart: string,
  cycleEnd: string,
  previous: MarketPulseReport | undefined,
): CanonicalEvent[] {
  const listed = new Set((previous?.sections?.canonical_events?.evidence ?? []).map((item) => item.url));
  return events
    .filter((event) => event.family === "filing_posted")
    .filter((event) => {
      const day = event.occurred_at.slice(0, 10);
      return day >= cycleStart.slice(0, 10) && day <= cycleEnd.slice(0, 10);
    })
    .filter((event) => {
      const page = pageOf(event);
      return !page || !listed.has(page);
    })
    .map((event) => ({ ...event, title: filingWords(event) }));
}

/** One filing is a sentence; more are a numbered list, which the app shows as rows. */
export function filingLines(events: CanonicalEvent[]): string {
  const [only] = events;
  if (events.length === 1) return `${only.title}.`;
  return events.slice(0, 6).map((event, index) => `${index + 1}. ${event.title} (${event.family}).`).join(
    " ",
  );
}

// Takes the funds out of a stored Pulse, for the day that IEX says no (the switch is in _lib/store/fund_prices.ts).
// What is stored stays as it is; a reader gets the issue without the fund rows, without IEX as a source and without
// every sentence that names a fund. The writers keep to one rule that makes this possible: a sentence that rests on a
// fund price names its symbol, IEX or "US shares" (evaluators/pulse/official_funds.ts and jobs/data/fund_tape.py).
import { isFundRow } from "../pulse/official_tape.ts";

type Loose = Record<string, unknown>;

const NAMES_A_FUND = /\b(?:SPY|QQQ|DIA|IWM|GLD|USO|XL[BCEFIKPUVY]|XLRE|IEX|US shares)\b/;
/** Text that an entry of a list cannot do without: when nothing of it is left, the entry goes. */
const CARRIES_THE_ENTRY = ["title", "headline", "label", "body", "excerpt", "reason_text"];
const GONE = "This part was about fund prices, which Thesis no longer shows.";

const isObject = (value: unknown): value is Loose =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The sentences that name no fund. A point inside a number ("5.02%") does not end a sentence. */
function withoutFundSentences(text: string): string {
  if (!NAMES_A_FUND.test(text)) return text;
  return text.split(/(?<=[.!?])\s+/).filter((sentence) => !NAMES_A_FUND.test(sentence)).join(" ");
}

function strip(value: unknown): unknown {
  if (typeof value === "string") return withoutFundSentences(value);
  if (Array.isArray(value)) {
    return value.filter((entry) => !isFundRow(entry as Loose) && !isFundSource(entry)).flatMap((entry) => {
      const kept = strip(entry);
      if (kept === "" && entry !== "") return [];
      const emptied = isObject(entry) && isObject(kept) &&
        CARRIES_THE_ENTRY.some((field) => entry[field] && kept[field] === "");
      return emptied ? [] : [kept];
    });
  }
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, field]) => [key, strip(field)]));
}

/** An entry of market_tape.retrievals. */
function isFundSource(entry: unknown): boolean {
  return isObject(entry) && isObject(entry.source) && entry.source.source_family === "iex";
}

export function withoutFunds(body: unknown): unknown {
  if (!isObject(body) || !isObject(body.market_tape)) return body;
  const rows = [body.market_tape.indices, body.market_tape.cross_asset].flat().filter(isObject);
  if (!rows.some(isFundRow)) return body;

  const { sector_leadership: _sectors, ...tape } = body.market_tape;
  const report = strip({ ...body, market_tape: tape }) as Loose;
  const summary = String((report.market_tape as Loose).summary || GONE);
  (report.market_tape as Loose).summary = summary;
  if (isObject(report.editorial_issue)) {
    const issue = report.editorial_issue;
    issue.headline ||= "The official numbers of the day";
    issue.dek ||= /^.*?[.!?](?=\s|$)/.exec(summary)?.[0] ?? summary;
    issue.lead ||= issue.dek;
  }
  for (const section of Object.values(isObject(report.sections) ? report.sections : {})) {
    if (isObject(section) && section.body === "") section.body = GONE;
  }
  return report;
}

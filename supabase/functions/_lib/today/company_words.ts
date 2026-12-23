// Company names and filings in the plain words the Today page uses.
import type { CompanyFiling } from "../sec/filings.ts";

const SPECIAL: Record<string, string> = {
  JPM: "JPMorgan",
  IBM: "IBM",
  AMD: "AMD",
  TSM: "TSMC",
  GOOGL: "Alphabet (Google)",
  GOOG: "Alphabet (Google)",
  META: "Meta",
  AMZN: "Amazon",
};
const LEGAL =
  /[\s,]+(incorporated|inc|corporation|corp|company|co|limited|ltd|plc|llc|n\.?v|s\.?a|ag|se|holdings?|group|trust|lp)\.?$/i;
const SMALL = new Set(["of", "and", "the", "for", "in"]);

// "NVIDIA CORP" and "Apple Inc." as people say them.
export function plainName(ticker: string, name: string): string {
  if (SPECIAL[ticker]) return SPECIAL[ticker];
  let out = name.replace(/\s*\/[A-Z]{2,3}\/?\s*$/, "").trim();
  for (let next = out.replace(LEGAL, ""); next && next !== out; next = out.replace(LEGAL, "")) out = next;
  out = out.replace(/[\s,&]+$/, "");
  if (out !== out.toUpperCase()) return out || name;
  return out.toLowerCase().split(" ").map((word, i) => {
    if (i > 0 && SMALL.has(word)) return word;
    // "3M", "AT&T" and initials without a vowel stay capitals.
    if (/[\d&]/.test(word) || (word.length <= 3 && !/[aeiouy]/.test(word))) return word.toUpperCase();
    return word.replace(/(^|[-'’.])([a-z])/g, (_, before, letter) => before + letter.toUpperCase());
  }).join(" ") || name;
}

const VAGUE = new Set(["other events", "a Regulation FD disclosure"]);
// Topics of _lib/sec/filings.ts in words that need no explaining.
const PLAIN = new Map([["a director or officer change", "a change among its directors or top managers"]]);

export type NewsKind = "results" | "report" | "news";

// What the company did, to read after its name: "published its latest results".
export function filingWords(filing: CompanyFiling): { kind: NewsKind; did: string } {
  const { form, title } = filing;
  if (form === "10-Q") return { kind: "report", did: "published its full quarterly report" };
  if (["10-K", "20-F", "40-F"].includes(form)) {
    return { kind: "report", did: "published its full annual report" };
  }
  if (form.endsWith("/A")) return { kind: "news", did: "corrected something it published earlier" };
  const about = title.includes(": ") ? title.slice(title.indexOf(": ") + 2) : "";
  if (about.includes("results of operations")) {
    return { kind: "results", did: "published its latest results" };
  }
  const topics = about.replace(/ and more$/, "").split(" and ").filter((t) => t && !VAGUE.has(t))
    .map((t) => PLAIN.get(t) ?? t);
  if (topics.length === 0) return { kind: "news", did: "published an announcement" };
  return { kind: "news", did: `told investors about ${topics.join(" and ")}` };
}

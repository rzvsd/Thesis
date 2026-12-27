// The app's words for the texts the server writes: alerts, emails and the Morning markets PDF. The word list is
// docs/app-redesign/WORDS.md; the app's own copy is ui/copy/Words.kt and ui/copy/NamesCopy.kt. Change both together.

/**
 * Why a thesis has the state it has. The same sentences as `Words.thesisStateMeans` and `NamesCopy.REASON_*`, and two
 * for a state that comes from the Deep Dive's own view, when nothing says it was different before.
 */
export const storyReason = {
  holdsUp: "The latest numbers still support the story.",
  stronger: "The latest numbers support the story better than before.",
  weaker: "The latest numbers support the story less than before.",
  positive: "The latest Deep Dive is positive about this company.",
  negative: "The latest Deep Dive is negative about this company.",
  bothWays: "Some facts support the story and some speak against it.",
  tooOld: "The Deep Dive is too old to say if the story still holds up.",
  oldNumbers: "The numbers in the Deep Dive are too old to say if the story still holds up.",
  tooLittle: "The Deep Dive has too little to go on to say if the story holds up.",
} as const;

/** Why it is unclear if a story holds up. `isOld`: the Deep Dive itself; `hasOldNumbers`: what it was made from. */
export const unclearReason = (why: { bothWays: boolean; isOld: boolean; hasOldNumbers: boolean }): string =>
  why.bothWays
    ? storyReason.bothWays
    : why.isOld
    ? storyReason.tooOld
    : why.hasOldNumbers
    ? storyReason.oldNumbers
    : storyReason.tooLittle;

/** The same news about one company, for an alert that has no room for a second line. */
export const weakerStory = (ticker: string): string => `The latest facts speak against the ${ticker} story.`;
export const unclearStory = (ticker: string): string =>
  `It is not clear if the ${ticker} story still holds up.`;

/** What the person reads when a ticker is not in the list of companies. */
export const unknownTicker = "Thesis does not know this ticker. It covers companies on NYSE and NASDAQ.";

/** "1 company", "3 companies". */
export const countCompanies = (n: number): string => n === 1 ? "1 company" : `${n} companies`;

/** The level of market pressure. The app cuts the same score at the same 36 and 70 (Semantic.kt macroStressLabel). */
export function pressureWord(state: string): string {
  return state === "elevated"
    ? "high"
    : state === "stable"
    ? "low"
    : state === "mixed"
    ? "normal"
    : "not known";
}

/** What a Deep Dive says about a company: "positive", or "unclear" when it takes no side. */
export function viewWord(signal: string): string {
  return signal === "no_signal" ? "unclear" : signal.replace(/_/g, " ");
}

const reportNames: Record<string, string> = {
  "10-K": "yearly report (10-K)",
  "10-Q": "quarterly report (10-Q)",
  "20-F": "yearly report (20-F)",
  "40-F": "yearly report (40-F)",
};

/** What a company published, by the SEC's form: "yearly report (10-K)"; "latest report" when the form is not known. */
export function reportWords(form: string | undefined): string {
  const key = form?.trim().toUpperCase() ?? "";
  if (!/\d/.test(key)) return "latest report";
  if (key.endsWith("/A")) {
    const base = key.slice(0, -2);
    return reportNames[base] ? `corrected ${reportNames[base].replace(base, key)}` : `report (${key})`;
  }
  return reportNames[key] ?? `report (${key})`;
}

/** A report's period as the app writes it: "2026Q3" or "2026-Q3" is "Q3 FY26", "2025" or "2025FY" is "FY2025". */
export function periodWords(period: string): string {
  const quarter = /^(\d{4})-?Q([1-4])$/i.exec(period.trim());
  if (quarter) return `Q${quarter[2]} FY${quarter[1].slice(2)}`;
  const year = /^(?:FY)?(\d{4})(?:-?FY)?$/i.exec(period.trim());
  return year ? `FY${year[1]}` : period;
}

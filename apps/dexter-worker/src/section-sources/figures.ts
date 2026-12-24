// Finds figures in an AI text that do not stand in its source. A figure is an amount, a percentage, a ratio or a
// large number; it matches when the source has the same value, rounded the way the text writes it.
// Not checked: figures in words ("doubled", "two thirds"), small counts ("three products", "iPhone 17"), dates and
// years, and whether a figure that does stand in the source is used for the right thing.

export interface Figure {
  /** As written in the text. */
  raw: string;
  value: number;
  kind: "percent" | "plain";
  /** Half of the last digit written: 0.05 for "7.9%". */
  half: number;
  /** A currency sign, a percent sign, a decimal or a word such as "billion" is next to it. */
  marked: boolean;
  /** Written with neither a unit nor a scale, as amounts in a table are. */
  bare: boolean;
}

const SCALES: Record<string, number> = {
  thousand: 1e3, k: 1e3, million: 1e6, mn: 1e6, m: 1e6, billion: 1e9, bn: 1e9, b: 1e9, trillion: 1e12, tn: 1e12, t: 1e12
};

const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";
const DATES = new RegExp(
  `\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b\\d{1,2} ${MONTH}(?: \\d{4})?\\b|\\b${MONTH} \\d{1,2}(?:, \\d{4})?\\b`,
  "g"
);
const CURRENCY = "US\\$|[$\\u20ac\\u00a3\\u00a5]|(?:USD|EUR|GBP|CHF|JPY|CNY|RMB|HKD|TWD|KRW|INR|CAD|AUD|BRL|DKK|SEK|NOK|ILS)(?= ?\\d)";
// One letter counts as a unit only right after the number: "$3.5B", but not the K of "10-K".
const UNIT =
  "[kKmMbBtT]|x|(?:[\\s-]?(?:%|[Pp]ercent(?:age)?(?:[\\s-]points?)?|[Bb]asis points?|points?|pps?|bps|" +
  "[Tt]rillion|[Bb]illion|[Mm]illion|[Tt]housand|[bmt]n|times))";
const FIGURE = new RegExp(
  `(?<![\\w.,])(?<currency>${CURRENCY})?\\s?(?<number>(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)(?!\\d)\\)?` +
    `(?:(?<unit>${UNIT})(?![A-Za-z]))?`,
  "g"
);

export function findFigures(text: string): Figure[] {
  const out: Figure[] = [];
  for (const match of text.replace(DATES, " ; ").matchAll(FIGURE)) {
    const { currency, number, unit } = match.groups as { currency?: string; number: string; unit?: string };
    const word = unit?.toLowerCase().replace(/^[\s-]/, "");
    const digits = number.replace(/,/g, "");
    const decimals = digits.includes(".") ? digits.length - digits.indexOf(".") - 1 : 0;
    const basisPoints = word !== undefined && /^(basis points?|bps)$/.test(word);
    const percent = word !== undefined && (basisPoints || /^(%|percent|point|pp)/.test(word));
    const scale = basisPoints ? 0.01 : (word && SCALES[word]) || 1;
    out.push({
      raw: match[0].trim(),
      value: Number(digits) * scale,
      kind: percent ? "percent" : "plain",
      half: 0.5 * 10 ** -decimals * scale,
      marked: Boolean(currency || unit || decimals > 0),
      bare: !currency && !unit
    });
  }
  return out;
}

const isYear = (figure: Figure) =>
  figure.bare && Number.isInteger(figure.value) && figure.value >= 1900 && figure.value <= 2100;

/** The figures of `text` that `source` does not have. */
export function unknownFigures(text: string, source: string): Figure[] {
  // A table "in millions" shows 102,466 for what a text calls $102.5 billion.
  const tableScales = [...source.matchAll(/\bin (thousands|millions|billions)\b/gi)].map(
    (match) => SCALES[match[1]!.toLowerCase().slice(0, -1)]!
  );
  const known = findFigures(source).flatMap((figure) =>
    [1, ...(figure.kind === "plain" && !/billion|million|thousand|trillion/i.test(figure.raw) ? new Set(tableScales) : [])].map(
      (scale) => ({ kind: figure.kind, value: figure.value * scale })
    )
  );
  return findFigures(text).filter((figure) => {
    if (isYear(figure) || (!figure.marked && figure.value < 100)) return false;
    return !known.some(
      (entry) =>
        entry.kind === figure.kind && Math.abs(entry.value - figure.value) <= figure.half * (1 + 1e-6) + 1e-9
    );
  });
}

const ABBREVIATION = /(?:\b(?:Inc|Corp|Co|Ltd|No|vs|approx|U\.S|e\.g|i\.e|[A-Z])\.)$/;

function sentencesOf(line: string): string[] {
  const out: string[] = [];
  for (const piece of line.split(/(?<=[.!?]["')]?)\s+/)) {
    const last = out[out.length - 1];
    if (last !== undefined && ABBREVIATION.test(last)) out[out.length - 1] = `${last} ${piece}`;
    else out.push(piece);
  }
  return out;
}

/** The text without the sentences that hold a figure the source does not have. */
export function withoutUnknownFigures(text: string, source: string): string {
  return text
    .split("\n")
    .map((line) => {
      const bullet = /^\s*(?:[-*\u2022]|\d+[.)])\s+/.exec(line)?.[0] ?? "";
      const kept = sentencesOf(line.slice(bullet.length)).filter((sentence) => unknownFigures(sentence, source).length === 0);
      return kept.join(" ").trim() ? `${bullet}${kept.join(" ")}` : line.trim() ? null : line;
    })
    .filter((line): line is string => line !== null)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

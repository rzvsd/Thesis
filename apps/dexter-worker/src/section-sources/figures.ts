// Finds figures in an AI text that do not stand in its source. A figure is an amount, a percentage, a ratio or a
// large number; it matches when the source has the same value, rounded the way the text writes it.
// An amount below zero in the source must read as one in the text: with a minus sign or a word such as "loss".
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
  /** "minus": -$310 million. "brackets": (310), which in a table of a report means less than zero or a fall. */
  sign?: "minus" | "brackets";
  /** The words just before it. */
  before: string;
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
  `(?<![\\w.,])(?<minus>(?<![)%])[-\\u2212\\u2013])?(?<open>\\()?(?<currency>${CURRENCY})?\\s?(?<inner>\\()?` +
    "(?<number>(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)(?!\\d)(?<close>\\))?" +
    `(?:(?<unit>${UNIT})(?![A-Za-z]))?`,
  "g"
);

export function findFigures(text: string): Figure[] {
  const out: Figure[] = [];
  const dated = text.replace(DATES, " ; ");
  for (const match of dated.matchAll(FIGURE)) {
    const { minus, open, inner, close, currency, number, unit } = match.groups as Record<string, string | undefined> & {
      number: string;
    };
    const word = unit?.toLowerCase().replace(/^[\s-]/, "");
    const digits = number.replace(/,/g, "");
    const decimals = digits.includes(".") ? digits.length - digits.indexOf(".") - 1 : 0;
    const basisPoints = word !== undefined && /^(basis points?|bps)$/.test(word);
    const percent = word !== undefined && (basisPoints || /^(%|percent|point|pp)/.test(word));
    const scale = basisPoints ? 0.01 : (word && SCALES[word]) || 1;
    out.push({
      raw: match[0].trim().replace(/^\((?!.*\))/, "").replace(/^([^(]*)\)$/, "$1"),
      value: Number(digits) * scale,
      kind: percent ? "percent" : "plain",
      half: 0.5 * 10 ** -decimals * scale,
      marked: Boolean(currency || unit || decimals > 0),
      bare: !currency && !unit,
      ...(minus ? { sign: "minus" as const } : (open || inner) && close ? { sign: "brackets" as const } : {}),
      before: dated.slice(Math.max(0, match.index - 40), match.index)
    });
  }
  return out;
}

const isYear = (figure: Figure) =>
  figure.bare && Number.isInteger(figure.value) && figure.value >= 1900 && figure.value <= 2100;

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

/** Words that say an amount is below zero, when the text writes it without a minus sign. */
const BELOW_ZERO =
  /\b(loss(?:es)?|lost|negative|minus|below zero|deficit|shortfall|outflow|used|burn\w*|ow(?:es|ed)|net debt|more (?:debt|borrowings?)|exceed\w*)\b/i;
const FALL = /\b(fell|fall\w*|down|decreas\w*|declin\w*|drop\w*|lower\w*|shr[aiu]nk\w*|reduc\w*|less|weaker)\b/i;

/** Whether the text means the same side of zero as the source. "Net income was $310 million" is wrong for a loss. */
function sameSide(figure: Figure, sentence: string, known: Figure): boolean {
  if (known.sign === "minus") return figure.sign !== undefined || BELOW_ZERO.test(sentence);
  if (known.sign === "brackets") return figure.sign !== undefined || BELOW_ZERO.test(sentence) || FALL.test(sentence);
  // "-3.2%" in the text for "down 3.2%" in the source.
  return figure.sign !== "minus" || BELOW_ZERO.test(known.before) || FALL.test(known.before);
}

/** The figures of `text` that `source` does not have. */
export function unknownFigures(text: string, source: string): Figure[] {
  // A table "in millions" shows 102,466 for what a text calls $102.5 billion.
  const tableScales = new Set(
    [...source.matchAll(/\bin (thousands|millions|billions)\b/gi)].map(
      (match) => SCALES[match[1]!.toLowerCase().slice(0, -1)]!
    )
  );
  const known = findFigures(source).flatMap((figure) => {
    const inTable = figure.kind === "plain" && !/billion|million|thousand|trillion/i.test(figure.raw);
    return [1, ...(inTable ? tableScales : [])].map((scale) => ({ ...figure, value: figure.value * scale }));
  });
  return text.split("\n").flatMap(sentencesOf).flatMap((sentence) =>
    findFigures(sentence).filter((figure) => {
      if (isYear(figure) || (!figure.marked && figure.value < 100)) return false;
      return !known.some(
        (entry) =>
          entry.kind === figure.kind &&
          Math.abs(entry.value - figure.value) <= figure.half * (1 + 1e-6) + 1e-9 &&
          sameSide(figure, sentence, entry)
      );
    })
  );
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

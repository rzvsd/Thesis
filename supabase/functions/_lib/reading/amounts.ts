// The amounts of money written in a sentence, in full units: "$6.0 billion", "$1,952 million", "$785.4 million".

const SCALE: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const AMOUNT =
  /(?:([$€£¥]|\b(?:US|C|A|HK|NT)\$|\b(?:RMB|CNY|USD|EUR|GBP|JPY|CHF|DKK|SEK|NOK|CAD)\b)\s?)?\(?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\)?(?:\s|-)?(thousand|million|billion|trillion)?\b/gi;

export interface Amount {
  value: number;
  /** As written, to show and to find again. */
  words: string;
  /** Half a step of the last digit written: "$6.0 billion" may be 5.95 to 6.05. */
  room: number;
}

/** Only what is surely money: with a currency before it, or "million" and the like behind it. */
export function amountsIn(text: string): Amount[] {
  const out: Amount[] = [];
  for (const [words, currency, digits, scale] of text.matchAll(AMOUNT)) {
    if (!scale && (!currency || !digits!.includes(","))) continue;
    const plain = digits!.replaceAll(",", "");
    const unit = scale ? SCALE[scale.toLowerCase()]! : 1;
    const decimals = plain.split(".")[1]?.length ?? 0;
    // Rounded so that 5.1 billion is not 5,099,999,999.
    out.push({
      value: Math.round(Number(plain) * unit),
      words: words.trim(),
      room: unit * 10 ** -decimals / 2,
    });
  }
  return out;
}

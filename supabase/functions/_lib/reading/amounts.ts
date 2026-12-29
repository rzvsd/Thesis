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

const words = (line: string) => line.match(/[a-z]{2,}/gi)?.length ?? 0;
const BARE = /[$€£]\s?\d{1,3}(?:,\d{3})+(?!\.?\d|,)(?!\s*(?:thousand|million|billion|trillion))/i;
const SCALED = /[$€£]\s?[\d.,]+\s*(?:thousand|million|billion|trillion)/i;

/** AT&T writes "$4,422" in its sentences and says once a page "Dollars in millions". Then an amount without a word behind it
 *  is in that unit. 1 for all other companies: there it is in full, or of a table. */
export function unitOf(text: string): number {
  const said = [...text.matchAll(/\bin (thousands|millions|billions)\b/gi)];
  if (said.length < 5) return 1;
  const prose = text.split("\n").filter((line) => words(line) >= 15);
  const bare = prose.filter((line) => BARE.test(line)).length;
  if (bare < 10 || bare < 2 * prose.filter((line) => SCALED.test(line)).length) return 1;
  // Written in full, nearly all end in ",000": "$1,250,000", "$250,000". AT&T's round "$10,000" is one among many.
  const amounts = prose.flatMap((line) => line.match(/[$€£]\s?\d{1,3}(?:,\d{3})+/g) ?? []);
  if (
    2 * amounts.filter((one) => one.endsWith(",000") || one.split(",").length > 2).length > amounts.length
  ) return 1;
  return SCALE[said[0]![1]!.toLowerCase().slice(0, -1)]!;
}

/** Only what is surely money: with a currency before it, or "million" and the like behind it. `bare` is the unit of an amount
 *  without such a word (unitOf). */
export function amountsIn(text: string, bare = 1): Amount[] {
  const out: Amount[] = [];
  for (const [written, currency, digits, scale] of text.matchAll(AMOUNT)) {
    if (!scale && (!currency || (bare === 1 ? !digits!.includes(",") : digits!.includes(".")))) continue;
    const plain = digits!.replaceAll(",", "");
    const unit = scale ? SCALE[scale.toLowerCase()]! : bare;
    const decimals = plain.split(".")[1]?.length ?? 0;
    // Rounded so that 5.1 billion is not 5,099,999,999.
    out.push({
      value: Math.round(Number(plain) * unit),
      words: written.trim(),
      room: unit * 10 ** -decimals / 2,
    });
  }
  return out;
}

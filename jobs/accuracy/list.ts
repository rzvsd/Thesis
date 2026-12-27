// Which companies to check. "AAPL JPM" names them; "top:1-120" is the first 120 of the SEC's own list, which goes by
// size; nothing is everything in companies.ts.
import { COMPANIES } from "./companies.ts";

export interface Listed {
  ticker: string;
  cik: number;
}

type SecList = Record<string, { cik_str: number; ticker: string }>;

// One company can be on the list with more than one kind of share: the first counts.
export function topOf(list: SecList, from: number, to: number): Listed[] {
  const seen = new Map<number, Listed>();
  for (const { cik_str: cik, ticker } of Object.values(list)) {
    if (!seen.has(cik)) seen.set(cik, { ticker, cik });
  }
  return [...seen.values()].slice(from - 1, to);
}

export async function companiesFor(
  words: string[],
  secList: () => Promise<SecList>,
): Promise<Listed[]> {
  if (words.length === 0) {
    return Object.entries(COMPANIES).map(([ticker, cik]) => ({ ticker, cik }));
  }
  const out: Listed[] = [];
  for (const word of words) {
    const [, from, to] = /^top:(\d+)-(\d+)$/.exec(word) ?? [];
    if (from && to) {
      out.push(...topOf(await secList(), Number(from), Number(to)));
      continue;
    }
    const cik = COMPANIES[word] ??
      Object.values(await secList()).find((one) => one.ticker === word)
        ?.cik_str;
    if (!cik) throw new Error(`${word}: not a company on the SEC's list`);
    out.push({ ticker: word, cik });
  }
  return out;
}

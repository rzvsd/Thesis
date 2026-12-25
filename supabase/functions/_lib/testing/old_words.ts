// For tests: the words the app no longer uses (docs/app-redesign/WORDS.md). A text the server sends to a person has none.
const OLD_WORDS =
  /\b(kill[- ]switch|war room|pulse|your names?|names? you follow|watchlist|digest|macro stress|evidence|filings?|earnings|revenue|bps|contrarian|freshness|conviction|artifact|snapshot|tape|regime|drift|run a deep dive)\b/i;

/** Throws when a text uses an old word. */
export function assertNewWords(texts: Array<string | undefined>, where: string): void {
  for (const text of texts) {
    const old = OLD_WORDS.exec(text ?? "")?.[0];
    if (old) throw new Error(`${where} says "${old}", see docs/app-redesign/WORDS.md: ${text}`);
  }
}

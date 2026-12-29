// Reads the words of a report from its HTML. No imports, so the weekly stories job (jobs/stories) can load this file
// without a build. The request itself is in filing-text.ts.

export interface FilingText {
  /** The start of the management discussion. */
  discussion?: string;
  /** The start of its part on cash and debt. */
  liquidity?: string;
  /** Sentences of the report about deals, sales of businesses, restructurings and impairments. */
  events: string[];
}

export const DISCUSSION_CHARS = 14_000;
const LIQUIDITY_CHARS = 5_000;
/** Shorter than this is a line of the table of contents or a pointer to another document. */
const MIN_DISCUSSION_CHARS = 1_500;
const MAX_EVENTS = 8;

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', mdash: "-", ndash: "-", bull: "•" };

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
    const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
  });
}

const PLACED = /<div\b[^>]*style="[^"]*position:\s*absolute[^"]*"[^>]*>/gi;
/** Lines of one paragraph stand at most this many pixels under each other; between two paragraphs it is about twice that. */
const LINE_STEP = 19;
const ONLY_NUMBER = /^[$€£\s\d.,()%-]*\d[$€£\s\d.,()%-]*$/;

/** Cal-Maine's report is made like a PDF: each printed line is a box with its own place on the page. The lines of one
 *  paragraph are put together again by their distance; rows of a table stay rows. */
function joinPlacedLines(html: string): string {
  if ((html.match(PLACED)?.length ?? 0) < 200) return html;
  // The gaps between words are boxes of their own.
  const flat = html.replace(/<div\b[^>]*display:\s*inline-block[^>]*>\s*<\/div>/gi, " ");
  const starts = [...flat.matchAll(PLACED)];
  let out = flat.slice(0, starts[0]!.index);
  let top = Number.NaN;
  let isRow = false;
  starts.forEach((start, i) => {
    const inside = flat.slice(start.index + start[0].length, starts[i + 1]?.index ?? flat.length).replace(/<\/?div\b[^>]*>/gi, " ");
    const at = Number(/[";\s]top:\s*(-?[\d.]+)px/i.exec(start[0])?.[1] ?? Number.NaN);
    const step = at - top;
    const sameLine = Math.abs(step) <= 3;
    const joins = sameLine || (step > 0 && step <= LINE_STEP && !isRow);
    const isNumber = ONLY_NUMBER.test(inside.replace(/<[^>]+>/g, "").trim());
    // A number alone in its box is a cell of a table: its row ends here.
    out += `${joins && !(isNumber && !sameLine) ? " " : "\n<br>"}${inside}`;
    isRow = (sameLine && isRow) || isNumber;
    top = at;
  });
  return `${out}<br>`;
}

/** Plain text with one line per paragraph or table row. */
export function filingHtmlToText(html: string): string {
  const visible = joinPlacedLines(html)
    // The hidden facts at the top of an inline XBRL report.
    .replace(/<ix:header[\s\S]*?<\/ix:header>/gi, " ")
    .replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    // A line end in the source is only a space on the page: Bridgford's and Cal-Maine's sentences were cut into pieces.
    .replace(/\s+/g, " ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6]|table)>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " ")
    // Any other tag stands inside a line, sometimes inside a word.
    .replace(/<[^>]+>/g, "");
  return decodeEntities(visible)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\S\n]+/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

const PART = /^(?:part\s+i{1,2}\s*[.,-]?\s*)?/.source;
const DISCUSSION: Record<string, { start: RegExp; end: RegExp }> = {
  "10-K": {
    start: new RegExp(`${PART}item\\s*7\\s*[.:-]?\\s*management'?s\\s+discussion`, "gim"),
    end: new RegExp(`${PART}item\\s*(?:7a\\s*[.:-]?\\s*quantitative|8\\s*[.:-]?\\s*(?:consolidated\\s+)?financial)`, "gim")
  },
  "10-Q": {
    start: new RegExp(`${PART}item\\s*2\\s*[.:-]?\\s*management'?s\\s+discussion`, "gim"),
    end: new RegExp(`${PART}item\\s*(?:3\\s*[.:-]?\\s*quantitative|4\\s*[.:-]?\\s*controls)`, "gim")
  },
  "20-F": {
    start: new RegExp(`${PART}item\\s*5\\s*[.:-]?\\s*operating\\s+and\\s+financial\\s+review`, "gim"),
    end: new RegExp(`${PART}item\\s*6\\s*[.:-]?\\s*directors`, "gim")
  }
};

const positions = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match.index);

/** The management discussion: from its heading to the next item. The table of contents names the same headings, so
 *  the longest such part is the real one. */
export function managementDiscussion(text: string, form: string): string | undefined {
  const patterns = DISCUSSION[form.replace(/\/A$/, "")];
  if (!patterns) return undefined;
  const ends = positions(text, patterns.end);
  let best = "";
  for (const start of positions(text, patterns.start)) {
    const end = ends.find((position) => position > start);
    // Without a next item nothing says where the part stops.
    if (end !== undefined && end - start > best.length) best = text.slice(start, end);
  }
  return best.length >= MIN_DISCUSSION_CHARS ? best.trim() : undefined;
}

/** At most `limit` characters, cut at the end of a line. */
function clip(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const line = cut.lastIndexOf("\n");
  return cut.slice(0, line > limit / 2 ? line : limit).trim();
}

const EVENT =
  /\b(acquired|acquisitions? of|completed the (?:acquisition|sale|merger)|merger with|agreement to (?:acquire|sell|merge)|divest\w*|sale of (?:its|our|the) [\w\s&-]{2,40} business|restructuring|goodwill impairment|impairment charges?)\b/i;
const NOT_AN_EVENT =
  /\b(may|might|could|would|if|from time to time|treasury|property, plant|marketable securities|acquired in-process)\b/i;

export function eventSentences(text: string): string[] {
  const seen = new Set<string>();
  for (const line of text.split("\n")) {
    for (const sentence of line.split(/(?<=[a-z0-9)%][.])\s+(?=[A-Z])/)) {
      if (sentence.length < 40 || sentence.length > 450) continue;
      if (EVENT.test(sentence) && !NOT_AN_EVENT.test(sentence)) seen.add(sentence.trim());
      if (seen.size >= MAX_EVENTS) return [...seen];
    }
  }
  return [...seen];
}

export function readFilingText(html: string, form: string): FilingText {
  const text = filingHtmlToText(html);
  const discussion = managementDiscussion(text, form);
  const liquidityAt = discussion?.search(/^liquidity and capital resources/im) ?? -1;
  return {
    ...(discussion ? { discussion: clip(discussion, DISCUSSION_CHARS) } : {}),
    ...(discussion && liquidityAt >= 0 ? { liquidity: clip(discussion.slice(liquidityAt), LIQUIDITY_CHARS) } : {}),
    events: eventSentences(text)
  };
}

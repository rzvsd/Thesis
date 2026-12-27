// How much of its sales a company makes with its largest customers, read from the report itself. No AI and no guess: a
// share counts only when the report marks it as a customer's part of sales, or says it in a sentence we know.

export interface CustomerShare {
  /** Percent of the sales of the period. */
  percent: number;
  /** The company's own word for the customer: "Customer A", "Walmart". Not a name we looked up. */
  who: string;
}

export interface Customers {
  /** The newest period, largest first. Empty with `none`, or when nothing was found. */
  shares: CustomerShare[];
  /** The largest share a year earlier, when the report gives it. */
  before: CustomerShare[];
  /** The report says that no customer reaches a tenth of sales. */
  none: boolean;
  /** Where it was found. null: the report does not say, or we could not read it. */
  from: "marked" | "sentence" | null;
  /** The sentence, when that is the source. */
  quote?: string;
}

const NOTHING: Customers = { shares: [], before: [], none: false, from: null };
const DAY = 86_400_000;

interface Context {
  start: string;
  end: string;
  /** Axis and member, without their prefixes. */
  members: Map<string, string>;
}

const local = (name: string) => name.trim().replace(/^.*:/, "");

function contextsOf(html: string): Map<string, Context> {
  const out = new Map<string, Context>();
  for (
    const [, id, inner] of html.matchAll(
      /<(?:xbrli:)?context\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/(?:xbrli:)?context>/gi,
    )
  ) {
    const start = /<(?:xbrli:)?startDate>\s*([\d-]+)/i.exec(inner!)?.[1];
    const end = /<(?:xbrli:)?endDate>\s*([\d-]+)/i.exec(inner!)?.[1];
    if (!start || !end) continue;
    const members = new Map<string, string>();
    for (
      const [, axis, member] of inner!.matchAll(
        /<xbrldi:explicitMember\b[^>]*\bdimension="([^"]+)"[^>]*>([^<]+)</gi,
      )
    ) members.set(local(axis!), local(member!));
    out.set(id!, { start, end, members });
  }
  return out;
}

const days = (one: { start: string; end: string }) => (Date.parse(one.end) - Date.parse(one.start)) / DAY;
const isYear = (one: { start: string; end: string }) => days(one) > 340 && days(one) < 380;

const SALES = /revenue|sales/i;
// A group, not one customer: "the ten largest", "all wholesalers". "Customer Two" is one.
const GROUP =
  /\b(?:customers|wholesalers|distributors|resellers|retailers|clients|aggregate|total|other|all|top)\b|\b(?:two|three|four|five|six|seven|eight|nine|ten)\b(?= \w)/i;

// "CustomerAMember" is "Customer A".
const spoken = (member: string) =>
  member.replace(/Member$/, "").replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .trim();

// NVIDIA marks a customer's part of all sales with the segment that sells to it. The words around it decide.
const ofAllSales = (text: string, percent: number) =>
  new RegExp(
    `\\b${percent}\\s?%[^.]{0,40} of (?:our |the company's |its )?(?:total |consolidated |net )+(?:net )?(?:revenues?|sales)`,
    "i",
  ).test(text);

const NOT_A_PART = ["MajorCustomersAxis", "ConcentrationRiskByBenchmarkAxis", "ConcentrationRiskByTypeAxis"];

function markedShares(html: string, text: string, end: string): Omit<Customers, "none" | "from"> | null {
  const contexts = contextsOf(html);
  const found: Array<CustomerShare & Context> = [];
  for (
    const [, attributes, inner] of html.matchAll(
      /<ix:nonFraction\b([^>]*\bname="us-gaap:ConcentrationRiskPercentage1?"[^>]*)>([\s\S]*?)<\/ix:nonFraction>/gi,
    )
  ) {
    const context = contexts.get(/\bcontextRef="([^"]+)"/i.exec(attributes!)?.[1] ?? "");
    if (!context || !isYear(context)) continue;
    const customer = context.members.get("MajorCustomersAxis");
    const of = context.members.get("ConcentrationRiskByBenchmarkAxis") ?? "";
    // One more axis is a part of the company: a segment, a product, a country.
    const parts = [...context.members.keys()].filter((axis) => !NOT_A_PART.includes(axis));
    if (!customer || GROUP.test(spoken(customer)) || !SALES.test(of)) continue;
    if (parts.some((axis) => axis !== "StatementBusinessSegmentsAxis")) continue;
    const scale = Number(/\bscale="(-?\d+)"/i.exec(attributes!)?.[1] ?? 0);
    const printed = Number(inner!.replace(/<[^>]+>/g, "").replace(/[^\d.]/g, ""));
    // The file keeps a share as a part of one: "22" with scale -2 is 0.22.
    const percent = Math.round(printed * 10 ** scale * 1000) / 10;
    if (!(percent >= 1 && percent <= 100)) continue;
    if (parts.length > 0 && !ofAllSales(text, percent)) continue;
    if (!found.some((one) => one.end === context.end && one.who === spoken(customer))) {
      found.push({ percent, who: spoken(customer), ...context });
    }
  }
  // Shares of older years only: the newest year has none that is marked.
  const newest = found.map((one) => one.end).sort().at(-1);
  if (!newest || Math.abs(Date.parse(newest) - Date.parse(end)) > 10 * DAY) return null;
  const inYear = (end: string) =>
    found.filter((one) => one.end === end).map(({ percent, who }) => ({ percent, who }))
      .sort((a, b) => b.percent - a.percent);
  const earlier = [...new Set(found.map((one) => one.end))].filter((end) => {
    const gap = (Date.parse(newest) - Date.parse(end)) / DAY;
    return gap > 340 && gap < 390;
  })[0];
  return { shares: inYear(newest), before: earlier ? inYear(earlier) : [] };
}

const SENTENCE_END = /(?<=[a-z0-9)%"][.;])\s+(?=[A-Z])/;
const NONE = new RegExp(
  [
    // "No single customer accounted for 10% or more of sales"; not "no other customer"
    /\b(?:no|none of (?:our|its|the company's))\s+(?!other\b)(?:(?!other\b)\w+[\s,-]+){0,6}?customers?\b[^.]{0,120}\b(?:10|ten)\s?(?:%|percent|per cent)/,
    // "did not have any customer that ..."
    /\bnot have (?:any|a)\b(?! other)[^.]{0,40}\bcustomers?\b[^.]{0,120}\b(?:10|ten)\s?(?:%|percent)/,
    // "sales to any single customer did not exceed 10%"
    /\b(?:any|a) (?:single|one|individual) (?:external )?customer\b[^.]{0,80}\b(?:not|less than)\b[^.]{0,60}\b(?:10|ten)\s?(?:%|percent)/,
  ].map((one) => one.source).join("|"),
  "i",
);
// About a subsidiary ("10% of Lubrizol's revenues") or a place, not about all sales of the company.
const NOT_ALL =
  /(?:%|percent) of (?!the company's|the group's|the registrant's)(?:the )?[\w.&]+(?: [\w.&]+)?'s\b|located in|segment/i;
const ABOUT_BILLS = /receivable|credit risk|credit loss/i;
const ONE_SHARE = [
  // "sales to one direct customer represented 22% of total revenue"
  /\b(?:sales|revenues?) (?:to|from) ((?:one|a single|our largest)[\w\s,-]{0,40}?customer|[A-Z][\w.&' -]{1,60}?)(?:,? (?:our|its) [\w\s-]{0,30}customer,?)?(?: and its (?:affiliates|subsidiaries))?,? (?:represented|accounted for|comprised|constituted|were|was)(?: approximately| about)? (\d{1,2}(?:\.\d+)?)\s?(?:%|percent)/,
  // "Walmart Inc. and its affiliates accounted for 15% of net sales"
  /\b((?:one|a single|our largest)[\w\s,-]{0,40}?customer|[A-Z][\w.&' -]{1,60}?)(?:,? (?:our|its) [\w\s-]{0,30}customer,?)?(?: and its (?:affiliates|subsidiaries))?,? (?:represented|accounted for|represents|accounts for|comprised)(?: approximately| about)? (\d{1,2}(?:\.\d+)?)\s?(?:%|percent) of (?:our |the company's |its )?(?:total |consolidated |net |worldwide )*(?:sales|revenues?)/,
];
const NOT_ONE =
  /^(?:the|our|these|those|sales|revenues?|total|net|in|for|products?|services?|international|united|north|south|europe|asia|china|japan|americas?|no|each)\b/i;

// "in fiscal 2025 or 2024" in the report on 2026: the sentence leaves out the newest year, often because it was different.
function isOld(sentence: string, end: string): boolean {
  const years = [...sentence.matchAll(/\b20\d\d\b/g)].map(Number);
  return years.length > 0 && Math.max(...years) < Number(end.slice(0, 4));
}

function said(text: string, end: string): Customers | null {
  let none: string | undefined;
  for (const line of text.split("\n")) {
    if (!/customer/i.test(line)) continue;
    for (const sentence of line.split(SENTENCE_END)) {
      if (sentence.length > 700 || !/customer/i.test(sentence)) continue;
      if (ABOUT_BILLS.test(sentence) || NOT_ALL.test(sentence) || isOld(sentence, end)) continue;
      if (NONE.test(sentence)) {
        none ??= sentence.trim();
        continue;
      }
      // More than one share in a sentence: which is whose is a guess.
      if (/\b(may|might|could|if|collectively|together)\b/i.test(sentence)) continue;
      if ((sentence.match(/\d\s?(?:%|percent)/g) ?? []).length !== 1) continue;
      for (const pattern of ONE_SHARE) {
        const [, who, percent] = pattern.exec(sentence) ?? [];
        if (!who || NOT_ONE.test(who) || Number(percent) < 10) continue;
        // "Two customers accounted for 35%", "Walmart and Target accounted for 35%": the share of a group.
        if (GROUP.test(who) || / and /i.test(who)) continue;
        const shares = [{ percent: Number(percent), who: who.trim() }];
        return { shares, before: [], none: false, from: "sentence", quote: sentence.trim() };
      }
    }
  }
  return none ? { ...NOTHING, none: true, from: "sentence", quote: none } : null;
}

/** `html` is the yearly report, `text` its words (filingHtmlToText), `end` the last day of its year. */
export function customersIn(html: string, text: string, end: string): Customers {
  const marked = markedShares(html, text, end);
  if (marked && marked.shares[0]!.percent >= 10) return { ...marked, none: false, from: "marked" };
  return said(text, end) ?? (marked ? { ...marked, none: false, from: "marked" } : NOTHING);
}

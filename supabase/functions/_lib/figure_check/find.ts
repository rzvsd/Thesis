// Finds a figure on a printed statement the way a person does: by the words beside it and by the statement it stands
// on. It never sees our value or our tag. When the words fit two lines with two amounts, it says nothing.
import type { Page, Row, Statement } from "./page.ts";
import { cashWithSold, lastCash, onlySales, withSoftware } from "./find_own.ts";

export type Pages = Partial<Record<Statement, Page>>;

export interface Found {
  value: number;
  label: string;
  tag: string;
  // Half of this is what rounding can hide: the last printed digit, of every line that was added up.
  digit: number;
  // The words name the figure without doubt. Otherwise another amount only means that this line was not the right one.
  sure: boolean;
  // More than one printed line, added up or taken off.
  workedOut: boolean;
  // Lines that belong to the figure, maybe not all of them: a smaller amount than this is surely wrong.
  atLeast?: boolean;
}

export interface Period {
  end: string;
  // null: a day.
  months: number | null;
  currency: string;
}

interface Wording {
  label: RegExp;
  under?: RegExp;
  sure?: boolean;
  // Instead of the rule's own.
  not?: RegExp;
}

export interface Rule {
  on: Statement;
  unit: "money" | "per_share" | "shares";
  // Best first: the first wording that fits a line with a number wins.
  words: Wording[];
  not?: RegExp;
  notUnder?: RegExp;
  // Printed as a negative number: money paid.
  paid?: boolean;
}

const sure = (label: RegExp, under?: RegExp): Wording => ({ label, under, sure: true });
const maybe = (label: RegExp, under?: RegExp): Wording => ({ label, under });

export const OTHERS = /non-?\s?controlling|minority|\bNCI\b/i;
const SALES = "(revenues?|sales|turnover)";
const COST_OF_SALES =
  "costs? of (net )?((goods|products?|services?|merchandise|equipment)( and |, | )?)*(revenues?|sales|sold)";
const PER_SHARE = /per |earnings|income|eps|profit|loss/i;
// "Net loss 100" and "Net cash used 100" are below zero, also without brackets.
const LOSS = /\bloss(es)?\b/i;
const NOT_LOSS = /income|earnings|profit|\(loss|loss\)/i;
export const USED = /\bused\b/i;
export const NOT_USED = /provided|generated|\bfrom\b|inflow|\(used|used\)|\(outflow/i;

export const RULES: Record<string, Rule> = {
  revenue: {
    on: "income",
    unit: "money",
    words: [
      sure(new RegExp(`^total (consolidated )?(net )?(operating )?${SALES}(, net| ?\\(.*\\))?$`, "i")),
      sure(/^total (net )?revenues?,? (\()?net of interest expense\)?/i),
      sure(/^total (net )?(sales and (other )?(operating |other )?revenues?|revenues? and (net )?sales)$/i),
      sure(/^total( net)?$/i, new RegExp(`^(net |operating )*${SALES}\\b(?!.*other income)`, "i")),
      // "Net sales" is only a part where "Total net sales and service charges" stands below it.
      maybe(
        new RegExp(
          `^total (consolidated )?(net )?(operating )?${SALES},? and (?!.*(income|gains?|costs))`,
          "i",
        ),
      ),
      // Alcon's total, below its net sales.
      { label: /^net sales and other revenues?$/i, sure: true, not: /cost/i },
      sure(new RegExp(`^(consolidated )?(net )?(operating )?${SALES}(, net| ?\\(.*\\))?$`, "i")),
      // "Sales and other revenues" is the whole of it, in spite of the word "other".
      {
        label: /^(net )?(sales and (other )?(operating |other )?revenues?|revenues? and (net )?sales)$/i,
        sure: true,
        not: /cost/i,
      },
      sure(/^(total |consolidated |group |net )*sales revenues?$/i),
      // Carvana, Royalty Pharma, Norfolk Southern and Copart.
      {
        label: /^(net sales and operating revenues, from related parties|total income and other revenues)$/i,
        not: /cost/i,
      },
      maybe(/^(railway operating revenues|total service revenues and vehicle sales)$/i),
      maybe(new RegExp(`^(total )?(net )?(operating )?${SALES}\\b(?!.* and other|-type)`, "i")),
      maybe(/^(total )?revenues? and other income/i),
      maybe(/^products? (revenues?|sales)(, net)?$/i),
      // HSBC's sales, before what it expects to lose on loans.
      {
        label:
          /^(net |total )?operating income before (changes? in )?(expected )?credit (losses|impairment)/i,
        not: /per share|%/i,
      },
    ],
    not:
      /cost|marketing|other revenue|before|expenses?(?! ?(, )?net\b|\)|$)|excess|%|percent|(from|to) (affil|related)/i,
  },
  gross_profit: {
    on: "income",
    unit: "money",
    words: [
      sure(/^(total )?(consolidated )?gross (profit|margin|income)( ?\(loss\)| on sales)?$/i),
      maybe(/^(total )?gross (profit|margin|loss)/i),
    ],
    not: /%|percent/i,
  },
  cost_of_sales: {
    on: "income",
    unit: "money",
    words: [
      maybe(new RegExp(`^total ${COST_OF_SALES}`, "i")),
      maybe(new RegExp(`^(${COST_OF_SALES}|merchandise costs)( ?\\(.*\\))?$`, "i")),
    ],
    paid: true,
  },
  operating_income: {
    on: "income",
    unit: "money",
    words: [
      sure(
        /^(total )?(consolidated )?operating (income|profit|earnings|loss|\(loss\))( ?\/? ?\((loss|losses|income)\))?$/i,
      ),
      sure(
        /^(income|profit|earnings|loss|\(loss\))( ?\/? ?\((loss|losses|income)\)| ?\/ ?loss)? from operations$/i,
      ),
      maybe(/^(total )?(consolidated )?operating (income|profit|earnings|loss|\(loss\))/i),
      maybe(/^(income|profit|earnings|loss|\(loss\)).{0,12} from operations/i),
    ],
    not: /before(?! other items)|per share|%|percent|margin|other(?! items)|continuing|adjusted/i,
  },
  pretax_income: {
    on: "income",
    unit: "money",
    words: [
      maybe(
        /(before|excluding) (the )?(provision |benefit |\(benefit\) |for |from |\(.*?\) ?|and )*(income )?tax/i,
      ),
      maybe(/^pre-?tax (income|earnings|profit)/i),
    ],
  },
  income_tax: {
    on: "income",
    unit: "money",
    words: [
      maybe(/^(total )?(provision|benefit|\(?provision\)?|\(?benefit\)?).*(income )?tax/i),
      maybe(/^(total )?(income )?tax(es)?\b(?!.*(before|payable))/i),
      maybe(/income tax (expense|provision|benefit)|^applicable income tax/i),
    ],
    not: /before|other than|exempt|excise|payroll|related to/i,
  },
  shares_diluted: {
    on: "income",
    unit: "shares",
    words: [
      maybe(
        /dilut/i,
        /(weighted|average|shares?|units).*(outstanding|shares|number)|shares (used|outstanding)/i,
      ),
      maybe(
        /(weighted|average|outstanding|shares).*dilut|dilut.*(weighted|average|outstanding|shares\)|\(shares|in shares)/i,
      ),
    ],
    not: /per (common |ordinary )?share|effect|dilutive (securities|shares|potential)|plus|add:/i,
  },
  operating_cash_flow: {
    on: "cash",
    unit: "money",
    words: [
      // "Cash flow from operating activities" can stand above it, before interest and tax (Unilever, BAT, Rio Tinto).
      sure(
        /^(total )?net (cash|cash flows?)( flows?)? ?\(?(provided|used|generated|from|inflows?|outflows?|for|\(used|\(outflow).*operating activities$/i,
      ),
      sure(/^cash flows? from operating activities$/i),
      sure(/^net operating cash$/i),
      sure(
        /^(total )?(net )?(cash|cash flows?)( ?and cash equivalents)?( flows?)? ?\(?(provided|used|generated|from|inflows?|outflows?|flows?|for|\(used|\(outflow).*(operating activities|operations)( ?[-–—,]? ?total)?$/i,
      ),
      sure(/^total (cash )?(from |provided by |used in |\(used in\) )*operating activities$/i),
      sure(/^(net )?operating cash flows?$|^net cash flows?,? operating activities$/i),
      // AMD's and Starbucks' total.
      {
        label:
          /^(net )?cash provided by \(used in\) operating activity, including discontinued operations?(, total)?$/i,
        sure: true,
        not: /adjust/i,
      },
      sure(/^change in cash from operating activities$/i),
      maybe(/^(net )?(cash|cash flows?).*(operating activities|operations)/i),
      maybe(/^net cash .*(operating|operations)/i),
      // The only line there is, where the part that was sold is counted apart.
      {
        label: /^(net )?cash .*(operating activities|by operations).*continuing operations$/i,
        not: /adjust|discontinued|reconcil|changes|before|excluding/i,
      },
    ],
    notUnder: /discontinued/i,
    not:
      /adjust|continuing|discontinued|reconcil|changes|other operating|before|excluding|to net income|generated from operations/i,
  },
  capex: {
    on: "cash",
    unit: "money",
    words: [
      sure(/^(total )?capital expenditures?( ?\(.*\))?$/i),
      sure(
        /^(payments? (for|to acquire)|purchases? of|additions to|acquisitions? of|expenditures for|investments? in) (the )?(property|properties|premises)(,? (and |plant,? (and )?)?(plant|equipment))*$/i,
      ),
      sure(/^property, plant and equipment$/i, /(acquisitions?|purchases?|payments?)( of| for)?:?$/i),
      maybe(/^capital expenditures/i),
      maybe(
        /^(cash )?(payments?|purchases?|additions?|acquisitions?|expenditures?|investments?|capital expenditures)\b.*(property|plant|equipment|fixed assets|productive assets|premises)/i,
      ),
      maybe(/capital (expenditures?|spending|investment)/i),
      maybe(/^(property,? plant,? and equipment|property and equipment)/i),
    ],
    not:
      /accru|liabilit|non-?\s?cash|unpaid|included in|proceeds|sales? of|disposal|not yet paid|accounts payable|payables|acquired|insurance|reimburse|depreciation|loss|gain/i,
    paid: true,
  },
  buybacks: {
    on: "cash",
    unit: "money",
    words: [
      maybe(
        /(repurchases?|purchases?|payments? to purchase|buybacks?|reacquired|acquisitions? of|acquired).*(common stock|ordinary shares|common shares|treasury|company stock|shares|stock)/i,
      ),
      maybe(/(common stock|treasury (stock|shares)|shares).*(repurchased|purchases?|purchased|acquired)/i),
    ],
    not:
      /tax|withh|proceeds|issu|preferred|preference|excise|accru|plan\b|treasury bills|trust|noncontrolling|unsettled|corporation common|investment|business/i,
    paid: true,
  },
  dividends: {
    on: "cash",
    unit: "money",
    words: [maybe(/dividends?/i)],
    not:
      /received|non-?controlling|accru|declared|not yet|equity (method|\(income)|net of dividends|reinvest|income|from (affil|subsid)|^(?!.*common).*preferred|unpaid|payable/i,
    paid: true,
  },
  stock_comp: {
    on: "cash",
    unit: "money",
    words: [
      maybe(/(stock|share|equity).{0,3}based (compensation|payments?|awards?)/i),
      maybe(/(stock|share|equity) compensation/i),
      maybe(/compensation.*(stock|share|equity)/i),
    ],
    not: /tax|excess|treasury|issued|included in|capitali[sz]ed as|withh|settle|dividend/i,
  },
  cash: {
    on: "balance",
    unit: "money",
    words: [
      sure(/^total cash( and (cash )?equivalents)?( ?\(.*\))?$/i),
      sure(/^cash and (cash )?equivalents( ?\((?!.*restricted).*\))?$/i),
      maybe(/^(total )?cash,? (and |cash )/i),
      maybe(/^cash( ?\(.*\))?$/i),
    ],
    not: /restricted(?! invest)|segregated|collateral|short-term|securities|investments(?! of)/i,
  },
  short_term_investments: {
    on: "balance",
    unit: "money",
    words: [
      maybe(/^(short-term|current|temporary) (and other )?(investments?|marketable|financial)/i),
      maybe(/^marketable (debt |equity )?securities/i),
      maybe(/^short-term(, at fair value)?$/i, /^investments/i),
    ],
    not: /non-?current|long-term|restricted/i,
  },
  inventory: {
    on: "balance",
    unit: "money",
    words: [
      sure(/^(total )?(merchandise |net )?inventor(y|ies)(, net| ?\(.*\))?$/i),
      maybe(/^(total )?(merchandise |net |finished )?(inventor(y|ies)|stocks?)\b/i),
    ],
    not: /common|preferred|treasury|capital|reserve|deposits|non-?current|long-term|prepaid/i,
  },
  receivables: {
    on: "balance",
    unit: "money",
    words: [
      sure(/^(net )?(trade )?accounts receivable(, net| ?\(.*\))?$/i),
      maybe(/^(total |net )?(trade |customer |accounts )*receivables?\b/i),
      maybe(/^accounts and (notes|other|trade).{0,12}receivable/i),
    ],
    not: /non-?current|long-term|financ|loans|lease|tax|related|affiliate|payable|vendor|other receivables/i,
  },
  total_assets: {
    on: "balance",
    unit: "money",
    words: [sure(/^total (consolidated )?assets$/i), maybe(/^total assets/i), maybe(/^assets$/i)],
    not: /liabilities/i,
  },
};

// The words without remarks such as "(including resale agreements of $3,400)".
export const plain = (label: string) =>
  label.replace(/ ?\((includ|net of|note|unaudited|at |cost|amorti[sz]ed|see |notes )[^)]*\)/gi, "")
    .replace(/ \(\d+\)$/, "").trim();

const DAY = 86_400_000;

// The column of a period. A report dates a 52-week year to the end of the month now and then, so a few days may differ.
export function columnFor(page: Page, period: Period): number {
  let best = -1;
  let distance = Infinity;
  page.columns.forEach((column, at) => {
    if (column.part) return;
    const currency = column.currency ?? page.currency;
    if (currency && currency !== period.currency) return;
    const off = Math.abs(Date.parse(column.end) - Date.parse(period.end)) / DAY;
    const longer = column.months === null || period.months === null
      ? 0
      : Math.abs(column.months - period.months);
    if (off > 6 || longer > 1) return;
    if (off + longer * 10 < distance) {
      best = at;
      distance = off + longer * 10;
    }
  });
  return best;
}

export const unitOf = (page: Page, unit: Rule["unit"]) =>
  unit === "money" ? page.unit : unit === "shares" ? page.shareUnit : 1;

export function foundOn(page: Page, row: Row, at: number, unit: Rule["unit"], isSure: boolean): Found {
  const scale = unitOf(page, unit);
  return {
    value: row.values[at]! * scale,
    label: row.label,
    tag: row.tag,
    digit: row.steps[at]! * scale,
    sure: isSure,
    workedOut: false,
  };
}

// The lines a wording fits, all with one amount. null: none, or more than one amount.
function lineFor(rows: Row[], at: number, rule: Rule): { row: Row; sure: boolean } | null {
  for (const words of rule.words) {
    const fitting = rows.filter((row) =>
      words.label.test(plain(row.label)) && !(words.not ?? rule.not)?.test(plain(row.label)) &&
      (!words.under || words.under.test(row.under)) && !rule.notUnder?.test(row.under)
    );
    // A line that could not be read may be the right one.
    if (fitting.some((row) => row.unread)) return null;
    const printed = fitting.filter((row) => row.values[at] !== null);
    if (printed.length === 0) continue;
    const amounts = new Set(printed.map((row) => row.values[at]));
    return amounts.size === 1 ? { row: printed[0]!, sure: !!words.sure } : null;
  }
  return null;
}

// Does this report print the figure's statement for the period, under whatever words? On a cash page a column with a few
// amounts is not it: beside its months, a quarterly report can have only the cash of the last year's end.
export function hasPeriod(pages: Pages, figure: string, period: Period): boolean {
  const on = RULES[figure]?.on ?? "income";
  const page = pages[on];
  const at = page ? columnFor(page, period) : -1;
  if (!page || at < 0) return false;
  if (on !== "cash") return true;
  const filled = page.columns.map((_, k) => page.rows.filter((row) => row.values[k] !== null).length);
  return filled[at]! * 2 >= Math.max(...filled);
}

// What the report prints for the figure. More than one reading: the words leave open which of them is meant.
export function findFigure(pages: Pages, figure: string, period: Period): Found[] {
  if (figure === "net_income") return findProfit(pages, period);
  if (figure === "equity") return findEquity(pages, period);
  const found = findOne(pages, figure, period) ??
    (figure === "gross_profit" ? withoutCosts(pages, period) : null);
  if (found && figure === "income_tax") return [withSign(found, pages, period)];
  if (figure === "revenue") return findSales(found, pages, period);
  if (found && figure === "capex") {
    const { rows, at } = linesOn(pages.cash, period);
    return [found, ...[withSoftware(found, pages.cash, rows, at)].filter((one) => one !== null)];
  }
  return found ? [found] : [];
}

// The lines of the whole company with an amount for the period.
function linesOn(page: Page | undefined, period: Period): { rows: Row[]; at: number } {
  const at = page ? columnFor(page, period) : -1;
  const rows = at < 0 ? [] : page!.rows.filter((row) => !row.part && !row.unread && row.values[at] !== null);
  return { rows, at };
}

// Two totals can stand on one page. Chevron's sales are its "Total Revenues and Other Income" at the SEC, and
// ConocoPhillips' the line at the top of it. Ameriprise prints a total before and after the interest it pays, Elevance
// one with and one without what it earns on its investments.
function findSales(sales: Found | null, pages: Pages, period: Period): Found[] {
  const { rows, at } = linesOn(pages.income, period);
  const both = (words: RegExp) => {
    const lines = rows.filter((row) => words.test(row.label));
    return lines.filter((row, k) => lines.findIndex((one) => one.values[at] === row.values[at]) === k)
      .map((row) => foundOn(pages.income!, row, at, "money", false));
  };
  if (!sales) {
    const words = /^total (net |operating )*revenues?$/i;
    // Under the same words twice, one of them is a part.
    const isClear = !pages.income?.rows.some((row) => !row.part && row.unread && words.test(row.label));
    const kinds = rows.filter((row) => words.test(row.label)).map((row) =>
      row.label.toLowerCase().match(/net|operating/g)?.join(" ") ?? ""
    );
    if (isClear && kinds.length === 2 && kinds[0] !== kinds[1]) return both(words);
    return onlySales(pages.income, rows, at);
  }
  if (!/^sales and /i.test(sales.label)) return [sales];
  const total = both(/^total revenues and other income$/i);
  return total.length > 0 ? [{ ...sales, sure: false }, ...total] : [sales];
}

function withoutCosts(pages: Pages, period: Period): Found | null {
  const sales = findOne(pages, "revenue", period);
  const costs = findOne(pages, "cost_of_sales", period);
  return sales && costs && sum([{ found: sales, sign: 1 }, { found: costs, sign: -1 }]);
}

// Some reports print the tax as something paid, below zero. What the page adds up to shows which one it is.
function withSign(tax: Found, pages: Pages, period: Period): Found {
  const before = findOne(pages, "pretax_income", period)?.value;
  const after = findProfit(pages, period)[0]?.value;
  if (before === undefined || after === undefined) return tax;
  const isPaid = Math.abs(before + tax.value - after) < Math.abs(before - tax.value - after);
  return isPaid ? { ...tax, value: -tax.value } : tax;
}

function findOne(pages: Pages, figure: string, period: Period): Found | null {
  if (figure === "eps_diluted") return findPerShare(pages, period);
  if (figure === "shares_outstanding") return findShares(pages);
  if (figure === "debt_total") return findDebt(pages, period);
  const rule = RULES[figure];
  const page = rule && pages[rule.on];
  if (!page || unitOf(page, rule.unit) === 0) return null;
  const at = columnFor(page, rule.on === "balance" ? { ...period, months: null } : period);
  if (at < 0) return null;
  const line = lineFor(page.rows.filter((row) => !row.part), at, rule);
  const whole = figure === "operating_cash_flow" && !line?.sure ? cashWithSold(page, at) : null;
  if (whole) return whole;
  if (!line && figure === "operating_cash_flow") return lastCash(page, at, rule);
  if (!line) return figure === "revenue" ? bankSales(page, at) : null;
  const found = foundOn(page, line.row, at, rule.unit, line.sure);
  if (figure === "operating_cash_flow") return belowZero(found, USED, NOT_USED);
  return rule.paid ? { ...found, value: Math.abs(found.value) } : found;
}

// The brackets can be left out where the words say it already. Not sure: the words can be from a worse year.
export const belowZero = (found: Found, words: RegExp, not: RegExp, said = found.label): Found =>
  found.value > 0 && words.test(said) && !not.test(said)
    ? { ...found, value: -found.value, sure: false }
    : found;

function sum(parts: Array<{ found: Found; sign: 1 | -1 }>, isSure = false): Found {
  return {
    value: parts.reduce((total, part) => total + part.found.value * part.sign, 0),
    label: parts.map((part, k) => `${part.sign < 0 ? "less " : k > 0 ? "plus " : ""}${part.found.label}`)
      .join(", "),
    tag: parts.map((part) => part.found.tag).join(" + "),
    digit: parts.reduce((total, part) => total + part.found.digit, 0),
    sure: isSure,
    workedOut: true,
  };
}

// A bank that prints no total: what it keeps of its interest, and its other income.
function bankSales(page: Page, at: number): Found | null {
  const rows = page.rows.filter((row) => !row.part && !row.unread && row.values[at] !== null);
  // Mitsubishi UFJ calls them only "Total", and counts its interest before what it pays on.
  const under = (words: RegExp) => rows.find((row) => /^total$/i.test(row.label) && words.test(row.under));
  const interest = rows.find((row) => /^(total )?net interest income( ?\(.*\)| \d+)?$/i.test(row.label));
  const other =
    rows.find((row) => /^total (other |non-?\s?interest )(operating )?(income|revenues?)/i.test(row.label)) ??
      under(/^non-?\s?interest income/i);
  // "Total income" of ING and Lloyds.
  const total = rows.find((row) => /^total income$/i.test(row.label));
  if (interest && total) return foundOn(page, total, at, "money", false);
  if (!interest || !other) return null;
  return sum([interest, other].map((row) => ({ found: foundOn(page, row, at, "money", false), sign: 1 })));
}

const PROFIT = "(net )?(\\(?(income|earnings|profit|loss|losses)\\)?[ /,]*(and )?)+";
const NOT_ALL =
  /continuing|discontinued|per (common |ordinary )?(share|unit|ads)|before|basic|dilut|comprehensive|participating|unvested|percent|%|equity method|undistributed|(limited|general) partner/i;
const ONLY_COMMON = /common|ordinary|class a/i;
// "Net income - Linde plc".
const NAMED = /^net (income|earnings|profit)( ?\(loss\))? ?[-–—] ?[a-z]/i;

// The company's own part of the profit. Where others own a part of a subsidiary, a report prints the total, their part
// and the company's; we show the company's.
export function findProfit(pages: Pages, period: Period): Found[] {
  const page = pages.income;
  const at = page ? columnFor(page, period) : -1;
  if (!page || at < 0 || page.unit === 0) return [];
  // "Net loss and comprehensive loss" is one line where there is nothing else to add.
  // "Net income attributable to common stockholders, basic" is the profit behind that figure per share.
  const alone = (label: string) =>
    label.replace(
      / and (total )?comprehensive (income|loss|earnings)( ?\(loss\))?(?= (attributable|including) |$)/i,
      "",
    )
      .replace(/ \(in (US )?dollars\)$|, total$/i, "")
      .replace(
        /^(net .*(?:attributable|available) to (?!.*per ).*?),?(?: [-–—])? ?\(?(?:basic|diluted)\)?$/i,
        "$1",
      );
  const all = page.rows.map((row) => ({ ...row, label: alone(row.label) })).filter((row) => !row.part);
  const isPerShare = (row: Row) => /per (common |ordinary )?(share|unit|ads)/i.test(row.under);
  // Dominion and Orix print the profit per share under the words of the profit.
  const isCents = (row: Row) =>
    row.steps[at]! < 1 &&
    all.some((one) =>
      one.label === row.label && one.steps[at]! >= 1 && one.values[at] !== null ||
      isTotal(one) && one.steps[at]! >= 1 && Math.abs(one.values[at] ?? 0) > 100 * Math.abs(row.values[at]!)
    );
  // Under "Amounts attributable to Howmet's common shareholders" the same words mean their part.
  const isTotal = (row: Row) =>
    !/attributable to .*(share|stock|equity |unit)holders/i.test(row.under) &&
    new RegExp(
      `^((consolidated|total) )*${PROFIT}( ?for the (year|period|quarter)| after tax(es)?| \\(?including.*interests?\\)?)*$`,
      "i",
    )
      .test(row.label.trim()) &&
    /net|profit|earnings|for the (year|period|quarter)/i.test(row.label);
  const rows = all.filter((row) => !NOT_ALL.test(row.label) && !isPerShare(row) && !isCents(row));
  const isOwn = (row: Row) =>
    !OTHERS.test(row.label) && !/preferred|preference/i.test(row.label) && !isTotal(row) &&
    (/(income|earnings|profit|loss|\)).{0,4} ?(attributable|attributed|applicable|available|allocable) (to|for) /i
      .test(row.label) ||
      /^(of which )?attributable to (the )?(\S+ ){0,6}(owners|(share|stock|equity )holders|parent)/i.test(
        row.label,
      ) ||
      NAMED.test(row.label) ||
      // Smith & Nephew.
      /^attributable (profit|income|earnings)( ?\(loss\))?( for the (year|period))?$/i.test(row.label) ||
      // Emerson, Con Edison, Elevance and Sun Life, Ryanair.
      /^net (income|earnings|loss)( ?\(loss\))? (for )?common stock(holders)?$/i.test(row.label) ||
      /^(common )?shareholders.{0,3} net (income|earnings)( ?\(loss\))?$/i.test(row.label) ||
      // Affiliated Managers and Old Republic.
      /^(total )?net (income|earnings)( ?\(loss\))? (\(controlling interests?\)|to (share|stock)holders)$/i
        .test(row.label) ||
      /^profit for the (year|period) ?[-–—] ?all attributable to equity holders/i.test(row.label) ||
      (/(attributable|attributed|applicable) to:?$/i.test(row.under) && !/per share/i.test(row.under) &&
        !/comprehensive/i.test(row.under)));
  if (rows.some((row) => row.unread && (isTotal(row) || isOwn(row)))) return [];
  const printed = rows.filter((row) => !row.unread && row.values[at] !== null);
  const one = (lines: Row[], isSure: boolean) =>
    new Set(lines.map((row) => row.values[at])).size === 1
      ? [belowZero(foundOn(page, lines[0]!, at, "money", isSure), LOSS, NOT_LOSS)]
      : [];

  const own = printed.filter(isOwn);
  const whole = own.filter((row) => !ONLY_COMMON.test(row.label));
  const common = own.filter((row) => ONLY_COMMON.test(row.label));
  // What is left for the common shares is never more than the company's part: then those are the words for another owner.
  const isOthers = common.some((row) => whole.some((all) => row.values[at]! > all.values[at]!));
  // The profit is often printed again further down, on top of the comprehensive income.
  const isBelow = (row: Row) =>
    /comprehensive|per (common |ordinary )?(share|unit|ads)/i.test(`${row.label} ${row.under}`);
  const first = all.findIndex((row) => printed.includes(row) && isTotal(row));
  const end = all.findIndex((row, k) => first >= 0 && k > first && isBelow(row));
  const totals = printed.filter((row) => isTotal(row) && (end < 0 || all.indexOf(row) < end));
  const isTheirs = (row: Row) => !isTotal(row) && (OTHERS.test(row.label) || OTHERS.test(row.under));
  const others = printed.findIndex(isTheirs);
  // "Less: ..." can be printed as a negative number, and a loss of theirs too. "Net (income) loss" says that the number
  // is to be added.
  const lessOthers = (total: Row, lines = [printed[others]!], isPaid = false): Found =>
    sum([
      { found: foundOn(page, total, at, "money", false), sign: 1 },
      ...lines.map((row) => {
        const found = foundOn(page, row, at, "money", false);
        if (/^(net )?\(income\)|^net loss \(income\)/i.test(row.label)) return { found, sign: 1 as const };
        const isTaken = isPaid || /less|deduct/i.test(row.label);
        return { found: isTaken ? { ...found, value: Math.abs(found.value) } : found, sign: -1 as const };
      }),
    ]);
  // Banks print the part of the shareholders and of those who hold their other capital apart (HSBC, Sumitomo Mitsui).
  const both = others >= 0 && totals.length > 0 ? [lessOthers(totals[0]!)] : [];
  if (whole.length > 0 && !isOthers && one(whole, true).length === 0) {
    // Printed for what goes on and then for all of it: the last total is all of it (SAP, 2023).
    const last = printed.map(isTotal).lastIndexOf(true);
    const rest = one(whole.filter((row) => last >= 0 && printed.indexOf(row) > last), false);
    return rest.length > 0 ? rest : both;
  }
  if (whole.length > 0) {
    // Any words can stand after the dash. The company's part is what the others leave of the total.
    const isLeft = both.some((left) =>
      Math.abs(left.value - whole[0]!.values[at]! * page.unit) <= left.digit
    );
    if (!isOthers) return one(whole, isLeft || !whole.every((row) => NAMED.test(row.label)));
    // Alibaba's shareholders have more than its own part. Where the two add up to all of it, the first is somebody else.
    const parts = (one(common, false)[0]?.value ?? 0) + (one(whole, false)[0]?.value ?? 0);
    const isSplit = totals.some((row) => Math.abs(row.values[at]! * page.unit - parts) <= page.unit);
    return [...one(common, false), ...(isSplit ? [] : one(whole, false)), ...both];
  }
  if (others >= 0 && totals.length > 0) {
    // Printed again on top of the comprehensive income, it is still all of it (JD.com).
    const isAgain = (row: Row) =>
      printed.indexOf(totals[0]!) < others && row.values[at] === totals[0]!.values[at] &&
      printed[others]!.values[at] !== 0;
    const after = totals.filter((row) => printed.indexOf(row) > others && !isAgain(row));
    if (after.length > 0) return one(after, true);
    // Without a line for the company's part before preferred dividends, the one after them can stand for it.
    const total = totals.filter((row) => printed.indexOf(row) < others).at(-1) ?? totals.at(-1)!;
    const theirs = printed.filter((row) => isTheirs(row) && printed.indexOf(row) <= others + 2);
    const isPaid = own.some((row) => row.values[at]! < total.values[at]!) && printed[others]!.values[at]! < 0;
    const left = [
      lessOthers(total),
      ...(theirs.length > 1 ? [lessOthers(total, theirs)] : []),
      // Sempra takes their part off with a minus before it.
      ...(isPaid ? [lessOthers(total, [printed[others]!], true)] : []),
      ...one(own, false),
    ];
    return left.filter((one, k) => left.findIndex((same) => same.value === one.value) === k);
  }
  // Kinetik: the total, the part of those who hold units, and what is left for the shares. The total is not its part.
  const ofUnits = all.some((row) => /attributable to .*\bunit/i.test(row.label) && row.values[at] !== null);
  if (totals.length > 0 && ofUnits && common.length > 0) return one(common, false);
  if (totals.length > 0) return one(totals, true);
  // Only "Wells Fargo net income", or what is left for the common shares after preferred dividends.
  // Argenx names only the owners.
  const named = printed.filter((row) =>
    /^\S.{0,40} net (income|earnings)( ?\(loss\))?$/i.test(row.label) ||
    /^owners of the (parent|company)$/i.test(row.label) && !/comprehensive/i.test(row.under)
  );
  if (named.length > 0) return one(named, false);
  if (own.length > 0) return one(own, false);
  // The words of the line are wrong or missing on the SEC's page: "income (loss)" (Vertex), and Western Digital's total,
  // with the words of what goes on, below what it sold off.
  const sold = all.findIndex((row) => /^(net )?(income|loss|profit).*from discontinued/i.test(row.label));
  const last = all.filter((row, k) =>
    row.values[at] !== null && !row.unread && !isPerShare(row) &&
    (/^(income|profit|loss)( ?\(loss\))?$/i.test(row.label) ||
      (sold >= 0 && k > sold && /^net income( ?\(loss\))? from continuing operations$/i.test(row.label)))
  );
  return one(last, false);
}

const NOT_EARNED =
  /allocated|participating|weighted|average|number of|shares\)|shares? used|shares outstanding|dividend|continuing|discontinued|book value|effect|pro forma|adjusted|undistributed/i;

// "Diluted earnings per share" says by itself what it is.
const SAYS_IT = /(earnings|income|loss\)?|profit) per (common |ordinary )?share/i;

function findPerShare(pages: Pages, period: Period): Found | null {
  const page = pages.income;
  const at = page ? columnFor(page, period) : -1;
  if (!page || at < 0) return null;
  // Tenge, won and yen have no cents: "Diluted (KZT) 5,592" under "Earnings per share".
  const isWholeAmount = (row: Row) =>
    period.currency !== "USD" && row.steps[at]! >= 1 && /^diluted( \([A-Z]{3}\))?$/i.test(row.label.trim()) &&
    /^(earnings|profit|income|\(?loss\)?)[^:]{0,20} per (ordinary |common )?share:?$/i.test(row.under.trim());
  // "Earnings per common shares outstanding" and "per average common share" are no number of shares. DoorDash and
  // Cardinal Health call their profit per share one: "Diluted (in shares)", with cents.
  const isPerShare = (row: Row) => /per .*share/i.test(`${row.under} ${row.label}`) && row.steps[at]! < 1;
  // The heading above stays until the next one: over such a line it can be the one of the share counts.
  const isCount = (row: Row) =>
    SAYS_IT.test(row.label) && /(number|average) .*shares|shares outstanding/i.test(row.under);
  const words = (row: Row) =>
    (isCount(row) || /per shares\)/i.test(row.label)
      ? row.label.replace(/\(in [a-z$ ]*per shares?\)/gi, "") + (isCount(row) ? "" : ` ${row.under}`)
      : `${row.label} ${row.under}`)
      .replace(isPerShare(row) ? /\(in shares\)/i : /$^/, "").replace(
        /(earnings|income|loss\)?|profit) per (weighted |average )*(common |ordinary )?shares?( outstanding)?( of participating common stock)?/gi,
        "",
      ).replace(/\(continuing and discontinued\)|, including the effect of assumed conversions.*/gi, "");
  const rows = page.rows.filter((row) => !row.part && !NOT_EARNED.test(words(row)));
  // The number of shares can stand under the same words: it is far from any profit per share. "22" is one where another
  // year has cents.
  const fits = (row: Row) =>
    row.values[at] !== null &&
    (row.values[at] === 0 || row.steps[at]! < 1 || isWholeAmount(row) ||
      row.steps.some((step, k) => row.values[k] !== null && step < 1));
  const diluted = rows.filter((row) =>
    (/dilut/i.test(row.label) &&
      (PER_SHARE.test(row.label) || PER_SHARE.test(row.under) || /^.{0,3}diluted/i.test(row.label))) ||
    (/dilut/i.test(row.under) && /per |^total|net/i.test(row.label))
  );
  if (diluted.some((row) => row.unread)) return null;
  // Beside the profit per share, NetEase and BeOne print the one for a package of shares that trades in America.
  const isPack = (row: Row) => /\bADSs?\b|american depositary/i.test(`${row.label} ${row.under}`);
  const each = diluted.filter(fits);
  const printed = each.some((row) => !isPack(row)) ? each.filter((row) => !isPack(row)) : each;
  const isSame = (lines: Row[]) => new Set(lines.map((row) => row.values[at])).size === 1;
  const earned = (row: Row, isSure: boolean) =>
    belowZero(foundOn(page, row, at, "per_share", isSure), LOSS, NOT_LOSS, `${row.label} ${row.under}`);
  if (printed.length > 0) {
    // Sanofi prints it without a business it is selling, then that business and then the whole. Other lines with
    // another amount are another kind of shares, or of profit.
    const last = printed.at(-1)!;
    const lines = page.rows.slice(page.rows.indexOf(printed[0]!), page.rows.indexOf(last));
    const isWhole = printed.length === 2 && lines.some((row) => /dilut.*discontinued/i.test(row.label));
    return isSame(printed) || isWhole ? earned(last, isSame(printed) && !printed.some(isWholeAmount)) : null;
  }
  // Exelon and TransDigm print it only for what goes on, when nothing was sold, and Baker Hughes only for its Class A.
  const going = page.rows.filter((row) =>
    !row.unread && fits(row) && /dilut/i.test(row.label) &&
    (row.part ? /per class a /i : /continuing.*per .*share|per .*share.*continuing/i).test(
      row.part ? row.label : `${row.under} ${row.label}`,
    )
  );
  const isSold = page.rows.some((row) =>
    /(?<!continuing and )discontinued/i.test(`${row.under} ${row.label}`) && row.values[at] !== 0 &&
    (row.unread || row.values[at] !== null)
  );
  if (going.length > 0 && isSame(going) && !isSold) return earned(going[0]!, false);
  // No line of its own: there is nothing that dilutes, and one amount stands for both.
  const any = rows.filter((row) =>
    /(per (common |ordinary )?share|^basic)/i.test(row.label) && !row.unread && fits(row)
  );
  // Ingersoll Rand's and Ameren's pages say "basic" twice: the smaller one is the diluted.
  const isTwice = any.length === 2 && any[0]!.label === any[1]!.label && any[0]!.under === any[1]!.under &&
    /^[^:]*\bbasic\b/i.test(any[0]!.label) && !/class/i.test(`${any[0]!.under}`);
  if (isTwice && !isSame(any)) {
    return earned(any.reduce((least, row) => row.values[at]! < least.values[at]! ? row : least), false);
  }
  return any.length > 0 && isSame(any) ? earned(any[0]!, false) : null;
}

function findEquity(pages: Pages, period: Period): Found[] {
  const page = pages.balance;
  const at = page ? columnFor(page, { ...period, months: null }) : -1;
  if (!page || at < 0 || page.unit === 0) return [];
  const rows = page.rows.filter((row) => !row.part && !row.unread && row.values[at] !== null);
  const isTotal = (row: Row) =>
    !/liabilities|before|non-?controlling interests? and|attributable to non|temporary|redeemable/i.test(
      row.label,
    ) &&
    /(total .*\b(equity|deficit|deficiency|investment)\b|share of equity|^equity attributable|^(stock|share)holders.{0,3} (equity|deficit)|^(equity|deficit)$)/i
      .test(row.label) &&
    !OTHERS.test(row.label);
  const totals = rows.filter(isTotal);
  if (totals.length === 0) return [];
  const others = rows.findIndex((row) =>
    /non-?\s?controlling|minority/i.test(row.label) && !/redeemable(?<!nonredeemable)|total/i.test(row.label)
  );
  if (others < 0) {
    const amounts = new Set(totals.map((row) => row.values[at]));
    return amounts.size === 1 ? [foundOn(page, totals[0]!, at, "money", true)] : [];
  }
  const before = totals.filter((row) => rows.indexOf(row) < others);
  if (before.length > 0) {
    return [foundOn(page, before[before.length - 1]!, at, "money", !/common/i.test(before[0]!.label))];
  }
  const total = foundOn(page, totals[totals.length - 1]!, at, "money", false);
  // The part of others stands above the total: "stockholders' equity" can mean the company's own or all of it.
  return [
    sum([{ found: total, sign: 1 }, { found: foundOn(page, rows[others]!, at, "money", false), sign: -1 }]),
    ...(OTHERS.test(total.label) || /^total equity/i.test(total.label) ? [] : [total]),
  ];
}

// The count on the cover. It is dated some weeks after the period, so any column will do.
function findShares(pages: Pages): Found | null {
  const page = pages.cover;
  if (!page) return null;
  const rows = page.rows.filter((row) => /shares,? (issued and )?outstanding/i.test(row.label));
  if (rows.length === 0 || rows.some((row) => row.unread)) return null;
  const whole = rows.filter((row) => !row.part);
  const counts = (whole.length > 0 ? whole : rows).flatMap((row) =>
    row.values.flatMap((value, at) => value === null ? [] : [foundOn(page, row, at, "shares", false)])
  );
  if (counts.length === 0 || (whole.length > 0 && counts.length > 1)) return null;
  return counts.length === 1 ? counts[0]! : sum(counts.map((found) => ({ found, sign: 1 })));
}

const DEBT =
  /\b(debt|borrowings?|commercial paper|loans payable|loans and notes payable|notes and loans payable|notes payable|(senior|subordinated) notes|convertible (senior )?notes|term loans?|bonds|mortgages|indebtedness)\b/i;
const NOT_DEBT =
  /accounts|receivable|securities|deferred|total (current |long-term )?liabilities|issuance|allowance|held|parenthetical|reserve|cash/i;

// All debt lines of the balance sheet together. A printed total of them is used by itself. Never sure: a balance sheet
// can keep a part of the debt in "other liabilities".
function findDebt(pages: Pages, period: Period): Found | null {
  const page = pages.balance;
  const at = page ? columnFor(page, { ...period, months: null }) : -1;
  if (!page || at < 0 || page.unit === 0) return null;
  const below = page.rows.findIndex((row) => /^total assets/i.test(row.label));
  const lines = page.rows.slice(below + 1).filter((row) =>
    !row.part && (row.unread || row.values[at] !== null) && DEBT.test(row.label) && !NOT_DEBT.test(row.label)
  );
  if (lines.length === 0 || lines.some((row) => row.unread)) return null;
  const totals = lines.filter((row) => /^total/i.test(row.label));
  const used = (totals.length > 0 ? totals : lines).map((row) => foundOn(page, row, at, "money", false));
  const isAllDebt = !used.some((found) => /lease|obligation/i.test(found.label));
  const found = used.length === 1
    ? used[0]!
    : { ...sum(used.map((one) => ({ found: one, sign: 1 }))), workedOut: false };
  return { ...found, atLeast: isAllDebt };
}

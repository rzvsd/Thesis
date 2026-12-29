// Reads what a company has at hand and what it owes from its printed balance sheet: every line of a part is put in one
// kind, and the lines have to add up to the printed total. The SEC's file gives the same amounts by name, but not which of
// them stand on the balance sheet: Target's short-term investments are inside its cash, Coca-Cola has two lines of them.
//
// One meaning for every company and year (DECISIONS D38):
//   cash      cash and cash equivalents; locked cash only where the report prints it in the same line
//   invested  every line of short-term investments or marketable securities among the current assets
//   debt      everything borrowed, on every line; finance leases only where the line holds them; no operating leases
import { columnFor } from "./find.ts";
import type { Page, Row } from "./page.ts";

export interface Amount {
  value: number;
  /** The printed lines it is the sum of. */
  lines: string[];
  tags: string[];
}

export interface Balance {
  cash?: Amount;
  /** 0 without a line: the report prints all its current assets and none of them is an investment. */
  invested?: Amount;
  debt?: Amount;
  /** The lines below the assets add up to what the company owes, so no line is missing. */
  isDebtTied: boolean;
  /** A line of the debt is due within a year. */
  hasDuePart: boolean;
  /** Printed without the parts "current" and "not current": a bank, an insurer, a landlord. */
  isUnsorted: boolean;
}

type Kind = "cash" | "invested" | "debt";

const CASH = /^(total )?(consolidated )?(unrestricted )?cash\b/i;
const NOT_CASH =
  /^cash (held|collateral|segregated|surrender|pledged|deposits?|deposited|and (securities|investments) (held|segregated)|restricted|overdraft|advances)|[-–—] ?(non-?current )?restricted|held for sale|discontinued|fiduciary|trust account|margin deposit|segregated|(customers|clients)\b/i;
const INVESTED =
  /\b(short-?\s?term|temporary|current|marketable|liquid) ([\w,&-]+ )*(investments?|securities|deposits|financial assets)\b|marketable|\b(investments?|securities),? \(?(current|short-?\s?term)|^(other )?(investments?|securities)( (at|in) .*)?$|^investments? in (marketable|debt|equity|short|u\.?s)|(time|term) deposits|certificates? of deposit|treasury (bills|securities)|available[- ]for[- ]sale|held[- ]to[- ]maturity|(debt|equity|trading|investment) securities/i;
const NOT_INVESTED =
  /restricted|held[- ]for[- ]sale|equity method|affiliate|unconsolidated|joint venture|prepaid|receivable|lease|deferred|derivative|customer|client|collateral|pledged|segregated|settlement|discontinued|long-?\s?term|non-?\s?current|repurchase|resale|trust|escrow|insurance|securitiz/i;
const INVESTED_TAG =
  /:(ShortTermInvestments|OtherShortTermInvestments|MarketableSecurities(Current)?|AvailableForSaleSecurities(DebtSecurities)?(Current)?|DebtSecuritiesCurrent|HeldToMaturitySecuritiesCurrent|EquitySecuritiesFvNi(Current)?|DebtSecuritiesAvailableForSaleExcludingAccruedInterestCurrent|TimeDepositsAtCarryingValue)$/;

const DEBT =
  /\b(debts?|borrowings?|borrowed|indebtedness|commercial paper|debentures?|bonds?|mortgages?|(term|bank|revolving|secured|unsecured|construction|short-term|long-term|related party|shareholder) loans?|loans?( and \w+)? payable|payables? (to|on) .*(bank|loan)|notes?( and \w+)*,? payable|(senior|subordinated|convertible|secured|unsecured|exchangeable|promissory|medium-term|term|floating[- ]rate|fixed[- ]rate) (\w+ )*notes?|^notes|credit (facility|facilities|agreement|line)|lines? of credit|revolv(er|ing)|capital securities)\b/i;
const NOT_DEBT =
  /receivable|operating lease|deferred|liabilities subject|total (current |long-?term |non-?current |other )*liabilities\b(?!.*debt)|accrued interest|interest payable|allowance|held for sale|discontinued|reserve|derivative|warrants?|embedded|conversion|accounts payable|trade|equity|stock|shares outstanding|payable to suppliers|guarantee|redeemable|commitments|income tax|parenthetical/i;
const DEBT_TAG =
  /:(LongTermDebt\w*|DebtCurrent|DebtLongtermAndShorttermCombinedAmount|ShortTermBorrowings|OtherShortTermBorrowings|CommercialPaper|NotesPayable\w*|LoansPayable\w*|(Senior|Secured|Unsecured|Convertible|Subordinated)\w*(Debt|Notes)\w*|LineOfCredit|LinesOfCreditCurrent|LongTermLineOfCredit|LongTermNotesPayable|LongTermNotesAndLoans|LongTermLoansPayable|DebtAndCapitalLeaseObligations|OtherLongTermDebt\w*|OtherLoansPayable\w*|BankLoans\w*|ConvertibleLongTermNotesPayable)$/;
const LEASE = /lease/i;
const SUBTOTAL =
  /^(total (current |non-?\s?current |long-?\s?term |other )?liabilities|liabilities, (non)?current)\b/i;

/** The words without remarks in brackets, of which "(current)" and "(short-term)" stay. */
const words = (label: string) =>
  label.replace(/\((?!current|short|non|restricted|loss)[^)]*\)/gi, "").replace(/\s+/g, " ").trim();

function kindOfAsset(row: Row): "cash" | "invested" | null {
  const label = words(row.label);
  if (CASH.test(label) && !NOT_CASH.test(label)) return "cash";
  if (NOT_INVESTED.test(label)) return null;
  return INVESTED.test(label) || INVESTED_TAG.test(row.tag) ? "invested" : null;
}

/** "Finance lease obligations" is no debt line; "long-term debt and finance lease obligations" is one. */
function isDebt(row: Row): boolean {
  const label = words(row.label);
  if (NOT_DEBT.test(label)) return false;
  if (DEBT.test(label)) return true;
  if (LEASE.test(label)) return false;
  return DEBT_TAG.test(row.tag);
}

interface Line {
  row: Row;
  at: number;
  value: number;
}

/** The lines of a part of the page without its subtotals: a line that is the sum of those right above it. */
export function withoutSums(lines: Line[]): { own: Line[]; sums: Map<Line, Line[]> } {
  const own: Line[] = [];
  const sums = new Map<Line, Line[]>();
  // Lines already inside a subtotal count once, as that subtotal.
  let open: Array<{ value: number; lines: Line[] }> = [];
  for (const line of lines) {
    let total = 0;
    let from = -1;
    for (let k = open.length - 1; k >= 0; k--) {
      total += open[k]!.value;
      const count = open.length - k;
      if (count >= 2 && line.value !== 0 && Math.abs(total - line.value) <= Math.min(count, 3) * 1.01) {
        from = k;
        break;
      }
    }
    const isNamed = /total|\b(cash|debt|borrowings).*\b(and|,)|^net /i.test(line.row.label);
    // Verizon: what customers owe, less what it does not expect to get, and then the rest.
    const [gross, less] = open.slice(-2);
    if (from < 0 && gross && less && gross.value > less.value && line.value > 0) {
      if (
        /allowance|^less/i.test(less.lines[0]!.row.label) &&
        Math.abs(gross.value - Math.abs(less.value) - line.value) <= 2.02
      ) {
        own.splice(own.indexOf(gross.lines[0]!), own.length);
        open = open.slice(0, -2);
      }
    }
    if (from >= 0 && (isNamed || line.value > 1000)) {
      const inside = open.slice(from).flatMap((one) => one.lines);
      sums.set(line, inside);
      open = [...open.slice(0, from), { value: line.value, lines: inside }];
      continue;
    }
    own.push(line);
    open.push({ value: line.value, lines: [line] });
  }
  return { own, sums };
}

const sumOf = (lines: Line[]) => lines.reduce((sum, line) => sum + line.value, 0);
/** A part of the current assets that a missing line may be without changing what the others say. */
const SMALL_GAP = 0.04;

/** Lines printed only by whose they are, below the statement, each with the sum of its parts: General Motors' debt is
 *  that of its cars and that of its bank, Dell's receivables are those of others and of a sister company. */
function onlyInParts(rows: Row[], at: number): Line[] {
  const whole = new Set(rows.filter((row) => !row.part && row.values[at] !== null).map((row) => row.tag));
  const sums = new Map<string, Line>();
  let last = "";
  rows.forEach((row, k) => {
    if (!row.part) return;
    const value = row.unread ? null : row.values[at];
    // One amount under two names stands twice (ConocoPhillips).
    const again = row.tag === last;
    last = row.tag;
    if (again || !row.tag || whole.has(row.tag) || value === null || value === undefined) return;
    const seen = sums.get(row.tag);
    if (seen) seen.value += value;
    else sums.set(row.tag, { row, at: k, value });
  });
  return [...sums.values()];
}

/** What belongs to the owners, from the lines below the debts: NaN when no line says it. */
function ownersPart(rows: Row[], at: number): number {
  const value = (label: RegExp, tag: RegExp) =>
    [...rows].reverse().find((row) =>
      !row.part && row.values[at] !== null && (tag.test(row.tag) || label.test(words(row.label)))
    )
      ?.values[at];
  const all = value(/^$/, /:StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest$/) ??
    value(/^total (?!liabilit).*(equity|deficit|investment)( \(deficit\))?$/i, /:StockholdersEquity$/);
  const early = rows.filter((row) =>
    !row.part && /redeemable|mezzanine|temporary/i.test(`${row.label} ${row.tag}`) &&
    /TemporaryEquity|RedeemableNoncontrolling/i.test(row.tag)
  ).reduce((sum, row) => sum + (row.values[at] ?? 0), 0);
  return (all ?? NaN) + early;
}

/** The one, two or three of these lines that add up to the gap. */
function fitting(lines: Line[], gap: number, room: number): Line[] | null {
  const few = lines.filter((line) => line.value !== 0).slice(0, 24);
  const search = (from: number, rest: number, left: number): Line[] | null => {
    if (Math.abs(rest) <= room) return [];
    if (left === 0) return null;
    for (let k = from; k < few.length; k++) {
      const more = search(k + 1, rest - few[k]!.value, left - 1);
      if (more) return [few[k]!, ...more];
    }
    return null;
  };
  return search(0, gap, 3);
}

const amount = (page: Page, lines: Line[]): Amount => ({
  value: lines.reduce((sum, line) => sum + line.value, 0) * page.unit,
  lines: lines.map((line) => line.row.label.slice(0, 120)),
  tags: lines.map((line) => line.row.tag),
});

/** null: no balance sheet of that day, or one we cannot read with certainty. */
export function readBalance(page: Page | undefined, end: string, currency: string): Balance | null {
  const at = page ? columnFor(page, { end, months: null, currency }) : -1;
  if (!page || at < 0 || page.unit === 0) return null;
  const rows = page.rows;
  // Some totals stand under other words than "total": Carnival's is "Assets".
  const isTotal = (row: Row, label: RegExp, tag: string) =>
    !row.part && row.values[at] !== null && (label.test(words(row.label)) || row.tag === `us-gaap:${tag}`);
  const assets = rows.findIndex((row) => isTotal(row, /^(total assets|assets,? total|total)$/i, "Assets"));
  if (assets < 0) return null;
  const currentAssets = rows.slice(0, assets).findIndex((row) =>
    isTotal(
      row,
      /^(total current assets(?! (of|before|other than))|current assets,? total)/i,
      "AssetsCurrent",
    )
  );
  const isUnsorted = currentAssets < 0;
  const lines = (from: number, to: number): Line[] | null => {
    const out: Line[] = [];
    for (const [k, row] of rows.slice(from, to).entries()) {
      if (row.part) continue;
      if (row.unread) return null;
      const value = row.values[at];
      if (value !== null && value !== undefined) out.push({ row, at: from + k, value });
    }
    return out;
  };
  const hidden = onlyInParts(rows, at);

  const out: Balance = { hasDuePart: false, isDebtTied: false, isUnsorted };
  if (isUnsorted) {
    const cash = withoutSums(lines(0, assets) ?? []).own.filter((line) => kindOfAsset(line.row) === "cash");
    // A bank has several lines of cash, "due from banks" among them, and none of them is what it has at hand.
    const isPlain = cash.length === 1 &&
      /^(total )?cash and (cash )?equivalents$/i.test(words(cash[0]!.row.label));
    if (isPlain) out.cash = amount(page, cash);
  }
  // Outside America the assets to keep often stand first.
  const heads = rows.slice(0, Math.max(currentAssets, 0)).map((row) =>
    /^(total )?non-?\s?current assets|^(total )?fixed assets$|^current assets:?$/i.test(words(row.label))
  );
  const start = heads.lastIndexOf(true);
  for (const from of isUnsorted ? [] : [...new Set([0, start + 1])]) {
    const near = lines(from, currentAssets);
    const total = rows[currentAssets]!.values[at];
    if (!near || typeof total !== "number") break;
    const { own } = withoutSums(near);
    const gap = total - sumOf(own);
    const room = Math.max(3, own.length);
    const added = Math.abs(gap) <= room ? [] : fitting(hidden, gap, room);
    const all = [...own, ...added ?? []];
    const of = (kind: Kind) => all.filter((line) => kindOfAsset(line.row) === kind);
    const cash = of("cash");
    // The SEC's page can lack a line, such as a small one of assets for sale (Kraft Heinz, 2025).
    if (!added && (gap < 0 || (cash.length > 0 && gap > total * SMALL_GAP))) continue;
    if (cash.length > 0) out.cash = amount(page, cash);
    if (added || cash.length > 0 || gap > 0) out.invested = amount(page, of("invested"));
    break;
  }

  const total = rows.findIndex((row, k) => k > assets && isTotal(row, /^total liabilities$/i, "Liabilities"));
  const owners = rows.findIndex((row, k) =>
    k > assets && !row.part &&
    /^total liabilities,? .*and .*(equity|deficit|capital)|^(total )?(stock|share)(holders|owners|owner|holder).{0,3} .*(equity|deficit|investment)|^(redeemable|temporary|mezzanine)|^(common|preferred|capital) (stock|shares)|^(equity|total equity|capital and reserves|deficit)\b/i
      .test(words(row.label))
  );
  const owed = total > 0 ? total : owners;
  const due = rows.findIndex((row, k) =>
    k > assets && isTotal(row, /^total current liabilities/i, "LiabilitiesCurrent")
  );
  const last = rows.findIndex((row, k) =>
    k > assets &&
    isTotal(row, /^total (liabilities|capitalization) and /i, "LiabilitiesAndStockholdersEquity")
  );
  const whole = rows[assets]!.values[at]!;
  // Without a printed total of what it owes: what the owners do not have of the whole. NextEra prints its owners and its
  // long-term debt together, before the rest: there the lines of both make the whole.
  const parts = [
    {
      to: owed,
      sum: total > 0 ? rows[total]!.values[at]! : whole - ownersPart(rows.slice(Math.max(owed, 0)), at),
    },
    { to: last, sum: whole },
  ];
  for (const { to, sum } of parts) {
    const below = to > assets + 1 ? lines(assets + 1, to) : null;
    if (!below || out.isDebtTied) continue;
    const { own: some, sums } = withoutSums(below);
    // A subtotal whose lines are not all on the page stays among the rest.
    const own = some.filter((line) => !SUBTOTAL.test(words(line.row.label)));
    // Kinder Morgan prints "Outstanding" and "Debt fair value adjustments" above its "Total long-term debt".
    const inDebt = new Set([...sums].flatMap(([line, inside]) => isDebt(line.row) ? inside : []));
    const room = Math.max(3, own.length);
    const gap = sum - sumOf(own);
    const added = Math.abs(gap) <= room ? [] : fitting(hidden, gap, room);
    if (!added && out.debt && out.debt.lines.length > 0) continue;
    out.isDebtTied = added !== null;
    const debt = [...own, ...added ?? hidden.filter((line) => !/affiliat|subsidiar/i.test(line.row.label))]
      .filter((line) => isDebt(line.row) || inDebt.has(line));
    out.debt = amount(page, debt);
    out.hasDuePart = debt.some((line) =>
      line.at < due && !line.row.part || line.row.part && /(?<!Non)Current|ShortTerm/i.test(line.row.tag)
    );
  }
  return out;
}

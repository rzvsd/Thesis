// The source each of the six AI texts is written from: the company's own numbers and words, as filed with the SEC.
// A section without a source gets no text: the AI is never asked to write from memory.
import type { CompanyFactsJson } from "../fact-pack/companyfacts";
import type { AnnualFacts, FactPack } from "../fact-pack/types";
import { keepPackFigures } from "./checked";
import type { FilingText } from "./filing-text";
import {
  readBalances,
  readQuarters,
  revenueIsWhole,
  type Balance,
  type Quarter,
  type QuarterFacts
} from "./quarters";
import { changeText, dayText, moneyText, percentText, perShareText, pointsText, shareOf } from "./words";

export interface SectionSource {
  /** Everything the AI may use for this section. */
  text: string;
  /** The line under the text that tells the reader where it comes from. */
  credit: string;
}

export interface SourceInput {
  pack: FactPack;
  companyFacts: CompanyFactsJson | null;
  filingText: FilingText | null;
}

type Values = Quarter["values"];

const YEARS_SHOWN = 5;

/** 8-K item numbers in plain words. 9.01 (attached files) says nothing on its own. */
const EVENT_ITEMS: Record<string, string> = {
  "1.01": "signed an important agreement",
  "1.02": "ended an important agreement",
  "1.03": "bankruptcy or receivership",
  "1.05": "important cybersecurity incident",
  "2.01": "completed buying or selling a business or other large assets",
  "2.02": "published results",
  "2.03": "took on an important debt or similar obligation",
  "2.04": "an event that makes a debt due sooner",
  "2.05": "costs of closing or restructuring activities",
  "2.06": "wrote down the value of assets",
  "3.01": "notice about its stock exchange listing",
  "3.02": "sold shares privately",
  "3.03": "changed the rights of shareholders",
  "4.01": "changed its auditor",
  "4.02": "earlier financial statements can no longer be relied on",
  "5.01": "change of control of the company",
  "5.02": "change among directors or top managers, or in their pay",
  "5.03": "changed its bylaws or fiscal year",
  "5.07": "results of a shareholder vote",
  "7.01": "shared information with investors",
  "8.01": "other event"
};

function amountLine(
  name: string,
  now: number | undefined,
  before: number | undefined,
  text: (value: number) => string
): string | undefined {
  if (now === undefined) return undefined;
  if (before === undefined) return `- ${name}: ${text(now)}`;
  const change = changeText(now, before);
  return `- ${name}: ${text(now)}, against ${text(before)}${change ? ` (${change})` : ""}`;
}

function marginLine(name: string, part: keyof Values, now: Values, before: Values): string | undefined {
  const latest = shareOf(now[part], now.revenue);
  const earlier = shareOf(before[part], before.revenue);
  if (latest === undefined) return undefined;
  if (earlier === undefined) return `- ${name}: ${percentText(latest)} of revenue`;
  return `- ${name}: ${percentText(latest)} of revenue, against ${percentText(earlier)} (${pointsText(latest, earlier)})`;
}

const present = (lines: Array<string | undefined>): string[] => lines.filter((line): line is string => Boolean(line));

function comparisonLines(now: Values, before: Values, currency: string): string[] {
  const money = (value: number) => moneyText(value, currency);
  return present([
    amountLine("Revenue", now.revenue, before.revenue, money),
    amountLine("Gross profit", now.gross_profit, before.gross_profit, money),
    amountLine("Operating income", now.operating_income, before.operating_income, money),
    amountLine("Net income", now.net_income, before.net_income, money),
    amountLine("Diluted earnings per share", now.eps_diluted, before.eps_diluted, (v) => perShareText(v, currency)),
    amountLine("Cash from operations", now.operating_cash_flow, before.operating_cash_flow, money),
    amountLine("Free cash flow", now.free_cash_flow, before.free_cash_flow, money),
    marginLine("Gross margin", "gross_profit", now, before),
    marginLine("Operating margin", "operating_income", now, before),
    marginLine("Net margin", "net_income", now, before)
  ]);
}

function lengthNote(now: Quarter, before: Quarter): string | undefined {
  const weeks = (quarter: Quarter) =>
    Math.round((Date.parse(quarter.end) - Date.parse(quarter.start)) / (7 * 86_400_000));
  const [latest, earlier] = [weeks(now), weeks(before)];
  return latest === earlier
    ? undefined
    : `The two periods are not equally long: ${latest} weeks against ${earlier} weeks. That alone changes the amounts.`;
}

const WORKED_OUT =
  "Some of these quarterly amounts are worked out from the reports: a longer period minus the part before it.";

function quarterBlock(title: string, now: Quarter, before: Quarter, currency: string): string | undefined {
  const lines = comparisonLines(now.values, before.values, currency);
  if (lines.length === 0) return undefined;
  return [
    `${title}: the quarter that ended ${dayText(now.end)} against the quarter that ended ${dayText(before.end)}.`,
    ...lines,
    ...present([lengthNote(now, before), now.derived || before.derived ? WORKED_OUT : undefined])
  ].join("\n");
}

function yearBlock(now: AnnualFacts, before: AnnualFacts, currency: string): string | undefined {
  const lines = comparisonLines(now, before, currency);
  return lines.length === 0
    ? undefined
    : [
        `Full fiscal year ${now.fiscal_year} (ended ${dayText(now.period_end)}) against fiscal year ${before.fiscal_year}.`,
        ...lines
      ].join("\n");
}

function yearsTable(annual: AnnualFacts[], currency: string): string | undefined {
  const rows = annual.slice(-YEARS_SHOWN).flatMap((year, position, shown) => {
    if (year.revenue === undefined) return [];
    const before = shown[position - 1];
    const change = before?.revenue === undefined ? undefined : changeText(year.revenue, before.revenue);
    const margin = (name: string, part: number | undefined) => {
      const share = shareOf(part, year.revenue);
      return share === undefined ? undefined : `${name} ${percentText(share)}`;
    };
    return [
      `- Fiscal year ${year.fiscal_year}: ` +
        present([
          `revenue ${moneyText(year.revenue, currency)}${change ? ` (${change})` : ""}`,
          margin("gross margin", year.gross_profit),
          margin("operating margin", year.operating_income),
          margin("net margin", year.net_income)
        ]).join(", ")
    ];
  });
  return rows.length === 0 ? undefined : ["Revenue and margins by fiscal year, oldest first:", ...rows].join("\n");
}

function balanceBlock(latest: Balance, before: Balance | undefined, currency: string): string | undefined {
  const money = (value: number) => moneyText(value, currency);
  const holdings = (balance: Balance | undefined) => {
    if (balance?.cash === undefined) return undefined;
    return balance.cash + (balance.short_term_investments ?? 0) + (balance.long_term_investments ?? 0);
  };
  const hasInvestments = latest.short_term_investments !== undefined || latest.long_term_investments !== undefined;
  const owned = holdings(latest);
  // The same parts on both days, or the two sums do not belong together.
  const sameParts =
    (latest.short_term_investments === undefined) === (before?.short_term_investments === undefined) &&
    (latest.long_term_investments === undefined) === (before?.long_term_investments === undefined);
  const net = owned !== undefined && latest.debt_total !== undefined ? owned - latest.debt_total : undefined;
  const ratio =
    latest.current_assets !== undefined && latest.current_liabilities
      ? latest.current_assets / latest.current_liabilities
      : undefined;
  const lines = present([
    amountLine("Cash", latest.cash, before?.cash, money),
    amountLine("Short-term investments", latest.short_term_investments, before?.short_term_investments, money),
    amountLine("Long-term investments that can be sold", latest.long_term_investments, before?.long_term_investments, money),
    hasInvestments
      ? amountLine("Cash and these investments together", owned, sameParts ? holdings(before) : undefined, money)
      : undefined,
    amountLine("Borrowings (without leases)", latest.debt_total, before?.debt_total, money),
    net === undefined
      ? undefined
      : net < 0
        ? `- Borrowings are ${money(-net)} more than cash and these investments`
        : `- Cash and these investments are ${money(net)} more than borrowings`,
    amountLine("Due to come in or be used within a year (current assets)", latest.current_assets, before?.current_assets, money),
    amountLine("Due to be paid within a year (current liabilities)", latest.current_liabilities, before?.current_liabilities, money),
    ratio === undefined ? undefined : `- Current assets divided by current liabilities: ${ratio.toFixed(2)}`,
    amountLine("Equity", latest.equity, before?.equity, money)
  ]);
  if (lines.length === 0) return undefined;
  return [
    `Balance sheet on ${dayText(latest.end)}${before ? `, against ${dayText(before.end)}` : ""}:`,
    ...lines
  ].join("\n");
}

function cashBlock(annual: AnnualFacts[], currency: string): string | undefined {
  const rows = annual.slice(-3).flatMap((year) => {
    const part = (name: string, value: number | undefined) =>
      value === undefined ? undefined : `${name} ${moneyText(value, currency)}`;
    const parts = present([
      part("cash from operations", year.operating_cash_flow),
      part("spent on buildings and equipment", year.capex),
      part("free cash flow", year.free_cash_flow),
      part("paid for its own shares", year.buybacks),
      part("paid as dividends", year.dividends)
    ]);
    return parts.length === 0 ? [] : [`- Fiscal year ${year.fiscal_year}: ${parts.join(", ")}`];
  });
  return rows.length === 0 ? undefined : ["Cash by fiscal year, oldest first:", ...rows].join("\n");
}

function eventsBlock(pack: FactPack): string | undefined {
  const reports = pack.filings.filter((filing) => /^8-K/.test(filing.form));
  if (pack.filings.length === 0) return undefined;
  const from = pack.filings[pack.filings.length - 1]!.filing_date;
  const until = pack.filings[0]!.filing_date;
  const rows = reports.flatMap((filing) => {
    const words = (filing.items ?? "")
      .split(",")
      .flatMap((item) => EVENT_ITEMS[item.trim()] ?? []);
    return words.length === 0 ? [] : [`- ${dayText(filing.filing_date)}: ${words.join("; ")}`];
  });
  const items = reports.flatMap((filing) => (filing.items ?? "").split(",").map((item) => item.trim()));
  const window = `between ${dayText(from)} and ${dayText(until)}`;
  if (rows.length === 0) return `The company filed no event report (form 8-K) ${window}.`;
  return [
    `Event reports (form 8-K) that the company filed ${window}. The form gives only the kind of event, no details:`,
    ...rows,
    ...(items.includes("2.01") ? [] : ["None of them reports a completed purchase or sale of a business."])
  ].join("\n");
}

function quoted(title: string, text: string | undefined): string | undefined {
  return text ? `${title}\n"""\n${text}\n"""` : undefined;
}

/** The source of each section, by section id. A section that is not in the map has none. */
export function buildSectionSources({ pack, companyFacts, filingText }: SourceInput): Map<string, SectionSource> {
  const { currency } = pack;
  const lastYear = pack.annual[pack.annual.length - 1];
  const wholeRevenue = Boolean(companyFacts && lastYear && revenueIsWhole(companyFacts, currency, lastYear));
  const annual = pack.annual.map((year) => (wholeRevenue ? year : { ...year, revenue: undefined, gross_profit: undefined }));
  const quarters = companyFacts && withoutRevenue(readQuarters(companyFacts, currency), wholeRevenue);
  const balances = companyFacts && readBalances(companyFacts, currency, annual.map((year) => year.period_end));
  for (const quarter of [quarters?.latest, quarters?.previous, quarters?.yearAgo]) {
    if (quarter) keepPackFigures(pack, quarter.end, quarter.values);
  }
  for (const balance of [balances?.latest, balances?.before]) if (balance) keepPackFigures(pack, balance.end, balance);
  const [yearBefore, year] = annual.slice(-2).length === 2 ? annual.slice(-2) : [undefined, annual[annual.length - 1]];

  const filing = pack.latest_filing;
  const report = filing ? `its ${filing.form} filed on ${dayText(filing.filing_date)}` : undefined;
  const header = [
    `Company: ${pack.entity_name} (${pack.ticker}).`,
    `All amounts are in ${currency}, from the company's reports to the SEC${report ? `. The newest one is ${report}` : ""}.`
  ].join("\n");
  const numbersCredit = `Source: the company's reports to the SEC${report ? `, up to ${report}` : ""}.`;
  const words = (what: string) => `From the company's own discussion of its results (${report ?? "its newest report"}), ${what}:`;

  const sources = new Map<string, SectionSource>();
  const add = (id: string, blocks: Array<string | undefined>, credit = numbersCredit) => {
    const text = present(blocks);
    if (text.length > 0) sources.set(id, { text: [header, ...text].join("\n\n"), credit });
  };

  if (quarters?.previous) {
    add("quarter_over_quarter_changes", [
      quarterBlock("Newest quarter against the one before", quarters.latest, quarters.previous, currency)
    ]);
  }
  const compared = present([
    quarters?.yearAgo &&
      quarterBlock("Newest quarter against the same quarter a year earlier", quarters.latest, quarters.yearAgo, currency),
    year && yearBefore && yearBlock(year, yearBefore, currency)
  ]);
  const discussion = quoted(words("shortened"), filingText?.discussion);
  if (compared.length > 0) add("year_over_year_changes", [...compared, discussion]);

  const table = yearsTable(annual, currency);
  if (table) {
    const margins =
      quarters?.yearAgo &&
      present([
        amountLine("Revenue", quarters.latest.values.revenue, quarters.yearAgo.values.revenue, (v) => moneyText(v, currency)),
        marginLine("Gross margin", "gross_profit", quarters.latest.values, quarters.yearAgo.values),
        marginLine("Operating margin", "operating_income", quarters.latest.values, quarters.yearAgo.values),
        marginLine("Net margin", "net_income", quarters.latest.values, quarters.yearAgo.values)
      ]);
    add("revenue_margin_analysis", [
      table,
      margins && margins.length > 0
        ? [
            `The quarter that ended ${dayText(quarters!.latest.end)} against the same quarter a year earlier:`,
            ...margins
          ].join("\n")
        : undefined,
      discussion
    ]);
  }

  const balance = balances && balanceBlock(balances.latest, balances.before, currency);
  if (balance) {
    add("debt_liquidity", [
      balance,
      cashBlock(annual, currency),
      quoted(words("the part on cash and debt, shortened"), filingText?.liquidity)
    ]);
  }

  const events = eventsBlock(pack);
  if (events) {
    add("acquisitions_major_events", [
      events,
      quoted(
        `Sentences about deals, restructuring or write-downs in ${report ?? "the newest report"}:`,
        filingText?.events.map((sentence) => `- ${sentence}`).join("\n")
      )
    ]);
  }
  if (discussion) {
    add("management_commentary", [discussion], `Source: the company's own words in ${report ?? "its newest report"}.`);
  }
  return sources;
}

function withoutRevenue(quarters: QuarterFacts | null, wholeRevenue: boolean): QuarterFacts | null {
  if (!quarters || wholeRevenue) return quarters;
  for (const quarter of [quarters.latest, quarters.previous, quarters.yearAgo]) {
    delete quarter?.values.revenue;
    delete quarter?.values.gross_profit;
  }
  return quarters;
}

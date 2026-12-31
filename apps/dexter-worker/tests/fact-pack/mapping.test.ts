import assert from "node:assert/strict";
import test from "node:test";

import { type CompanyFactsJson, FactIndex, isCountedLate, mapAnnualFacts } from "../../src/fact-pack/companyfacts";
import {
  filingsWindow,
  fiscalPeriodOf,
  latestPeriodicFiling,
  periodLabel,
  recentFilings
} from "../../src/fact-pack/submissions";
import { partOfOthers } from "../../src/fact-pack/fields";
import { findCik, normalizeSecTicker } from "../../src/fact-pack/ticker-cik";
import { A22, A23, A24, CIK, TICKERS, acmeFacts, acmeSubmissions, euroFacts, realReport } from "./sec-samples";

const B = 1_000_000_000;

function acmeYear(year: number) {
  const row = mapAnnualFacts(acmeFacts()).annual.find((entry) => entry.fiscal_year === year);
  assert.ok(row, `expected FY${year}`);
  return row;
}

test("annual rows: one per fiscal year by period end, oldest first, with fiscal years from the reports", () => {
  const mapping = mapAnnualFacts(acmeFacts());
  assert.equal(mapping.taxonomy, "us-gaap");
  assert.equal(mapping.currency, "USD");
  assert.deepEqual(
    mapping.annual.map((row) => [row.fiscal_year, row.period_end]),
    [
      [2021, "2021-09-25"],
      [2022, "2022-09-24"],
      [2023, "2023-09-30"],
      [2024, "2024-09-28"]
    ]
  );
});

test("duplicate comparative columns in later 10-Ks do not move a year's value or its filing", () => {
  const fy2022 = acmeYear(2022);
  assert.equal(fy2022.revenue, 394 * B);
  // The 10-K that first reported FY2022, not the later ones that repeat it.
  assert.equal(fy2022.accession, A22);
  assert.equal(fy2022.filing_date, "2022-10-28");
  assert.equal(fy2022.form, "10-K");
  // Quarter and Q4 columns are never read as a year.
  assert.equal(acmeYear(2024).revenue, 391 * B);
});

test("a restated year takes the latest filed value and the restatement is recorded", () => {
  const mapping = mapAnnualFacts(acmeFacts());
  const fy2023 = mapping.annual.find((row) => row.fiscal_year === 2023)!;
  assert.equal(fy2023.net_income, 96.5 * B);
  assert.equal(fy2023.accession, A23);
  assert.equal(fy2023.filing_date, "2023-11-03");
  assert.deepEqual(mapping.restatements, [
    {
      fiscal_year: 2023,
      field: "net_income",
      concept: "us-gaap:NetIncomeLoss",
      first_value: 97 * B,
      value: 96.5 * B,
      accession: A24,
      form: "10-K",
      filed: "2024-11-01"
    }
  ]);
});

test("per-share values stay as first reported (no split adjustment from a later filing)", () => {
  assert.equal(acmeYear(2022).eps_diluted, 6.11);
  assert.equal(acmeYear(2024).eps_diluted, 6.08);
});

test("revenue concept priority works per year and records the concept used", () => {
  assert.equal(acmeYear(2021).revenue, 365 * B);
  assert.equal(acmeYear(2021).concepts?.revenue, "us-gaap:SalesRevenueNet");
  assert.equal(
    acmeYear(2024).concepts?.revenue,
    "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax"
  );
});

test("gross profit: GrossProfit, else revenue minus cost of revenue, else missing", () => {
  assert.equal(acmeYear(2024).gross_profit, 180 * B);
  assert.equal(acmeYear(2023).gross_profit, (383 - 214) * B);
  assert.match(acmeYear(2023).concepts?.gross_profit ?? "", /- us-gaap:CostOfRevenue$/);
  assert.equal(acmeYear(2022).gross_profit, undefined);
});

test("gross profit: the cost of goods beside another big cost is not the whole cost", () => {
  const sales = "RevenueFromContractWithCustomerExcludingAssessedTax";
  const goods = (more: Record<string, number>) =>
    real({ [sales]: 400_298, CostOfGoodsAndServicesSold: 46_714, ...more }).gross_profit;
  // UnitedHealth, 2024: without the care it pays for, its gross margin would be 88%.
  assert.equal(goods({ PolicyholderBenefitsAndClaimsIncurredNet: 264_185 }), undefined);
  assert.equal(goods({ PolicyholderBenefitsAndClaimsIncurredNet: 264_185, CostOfRevenue: 310_879 }), 89_419 * M);
  assert.equal(goods({}), 353_584 * M);
  // Chevron, a utility, and a company that lets out buildings.
  for (const beside of ["OperatingCostsAndExpenses", "RegulatedOperatingRevenue", "RealEstateGrossAtCarryingValue"]) {
    assert.equal(goods({ [beside]: 5000 }), undefined, beside);
  }
  // More gross profit than sales is never shown.
  assert.equal(real({ [sales]: 2900, GrossProfit: 4600 }).gross_profit, undefined);
});

test("gross profit: none is worked out where the write-off of bought patents stands apart (Abbott, 2025)", () => {
  const abbott = {
    RevenueFromContractWithCustomerExcludingAssessedTax: 44_328, CostOfGoodsAndServicesSold: 19_319,
    AmortizationOfIntangibleAssets: 1682, ResearchAndDevelopmentExpense: 2900,
    SellingGeneralAndAdministrativeExpense: 12_300, OperatingIncomeLoss: 8053
  };
  assert.equal(real(abbott).gross_profit, undefined);
  // The company's own gross profit stays, and so does one whose cost already holds the write-off.
  assert.equal(real({ ...abbott, GrossProfit: 23_327 }).gross_profit, 23_327 * M);
  assert.equal(real({ ...abbott, OperatingIncomeLoss: 9809 }).gross_profit, 25_009 * M);
  assert.equal(real({ ...abbott, AmortizationOfIntangibleAssets: 300 }).gross_profit, 25_009 * M);
});

test("capex fallback order, never the accrued capex note, and free cash flow", () => {
  assert.equal(acmeYear(2023).capex, 11 * B);
  assert.equal(acmeYear(2023).concepts?.capex, "us-gaap:PaymentsToAcquirePropertyPlantAndEquipment");
  assert.equal(acmeYear(2024).capex, 9.4 * B);
  assert.equal(acmeYear(2024).concepts?.capex, "us-gaap:PaymentsToAcquireProductiveAssets");
  assert.equal(acmeYear(2024).free_cash_flow, 118 * B - 9.4 * B);
  assert.equal(acmeYear(2021).free_cash_flow, undefined);
});

test("debt composition: LongTermDebt + CP; noncurrent + current + CP; DebtCurrent already holds borrowings", () => {
  assert.equal(acmeYear(2023).debt_total, 117 * B);
  assert.equal(acmeYear(2023).concepts?.debt_total, "us-gaap:LongTermDebt + us-gaap:CommercialPaper");
  assert.equal(acmeYear(2024).debt_total, 105 * B);
  assert.equal(acmeYear(2022).debt_total, 120 * B);
  assert.equal(acmeYear(2021).debt_total, undefined);
});

test("shares outstanding: the 10-K cover count, else the balance sheet count; missing concepts stay undefined", () => {
  assert.equal(acmeYear(2024).shares_outstanding, 15.1 * B);
  assert.equal(acmeYear(2024).concepts?.shares_outstanding, "dei:EntityCommonStockSharesOutstanding");
  assert.equal(acmeYear(2023).shares_outstanding, 15.5 * B);
  assert.equal(acmeYear(2022).shares_outstanding, 16 * B);
  assert.equal(acmeYear(2024).buybacks, undefined);
  assert.equal(acmeYear(2024).pretax_income, undefined);
  assert.equal(acmeYear(2024).dividends, 15.2 * B);
});

test("IFRS filer: plain equivalents in the filing currency, payments positive, gaps listed", () => {
  const mapping = mapAnnualFacts(euroFacts());
  assert.equal(mapping.taxonomy, "ifrs-full");
  assert.equal(mapping.currency, "EUR");
  const last = mapping.annual[mapping.annual.length - 1]!;
  assert.equal(last.fiscal_year, 2024);
  assert.equal(last.revenue, 22 * B);
  assert.equal(last.net_income, 2.5 * B);
  assert.equal(last.capex, 1.5 * B);
  assert.equal(last.free_cash_flow, 2.5 * B);
  assert.equal(last.eps_diluted, 1.25);
  assert.ok(mapping.unmapped.includes("debt_total"));
});

test("no usable facts: empty mapping instead of an error", () => {
  const mapping = mapAnnualFacts({ cik: 1, entityName: "Empty", facts: {} });
  assert.equal(mapping.taxonomy, null);
  assert.deepEqual(mapping.annual, []);
});

test("ticker map: class tickers in any spelling, unknown tickers", () => {
  assert.equal(normalizeSecTicker(" brk.b "), "BRK-B");
  for (const spelling of ["BRK.B", "brk/b", "BRK-B", "BRKB", "BRK"]) {
    assert.equal(findCik(TICKERS, spelling)?.cik, "0001067983", spelling);
  }
  assert.equal(findCik(TICKERS, "BRK.A")?.secTicker, "BRK-A");
  assert.equal(findCik(TICKERS, "acme")?.cik, CIK);
  assert.equal(findCik(TICKERS, "ZZZZ"), null);
  assert.equal(findCik(TICKERS, ""), null);
});

test("latest filing: the newest 10-Q/10-K (not an amendment), fiscal period from its own facts", () => {
  const facts = acmeFacts();
  const mapping = mapAnnualFacts(facts);
  const filings = recentFilings(acmeSubmissions(), CIK);
  const latest = latestPeriodicFiling(filings, new FactIndex(facts), mapping.annual);
  assert.ok(latest);
  assert.equal(latest.form, "10-Q");
  assert.equal(latest.period_end, "2024-12-28");
  assert.equal(latest.fiscal_year, 2025);
  assert.equal(latest.fiscal_period, "Q1");
  assert.equal(latest.period_label, "2025-Q1");
  assert.equal(
    latest.url,
    "https://www.sec.gov/Archives/edgar/data/320193/000032019325000008/acme-20241228.htm"
  );

  const window = filingsWindow(filings, latest);
  assert.deepEqual(
    window.map((filing) => [filing.form, filing.filing_date]),
    [
      ["10-Q", "2025-01-31"],
      ["8-K", "2025-01-30"],
      ["10-K", "2024-11-01"],
      ["10-Q", "2024-08-02"]
    ]
  );
  assert.equal(window[1]?.items, "2.02,9.01");
});

test("period label: 10-K is YYYY-FY; without own facts the period is counted from the last year end", () => {
  const facts = acmeFacts();
  const mapping = mapAnnualFacts(facts);
  const index = new FactIndex(facts);
  const tenK = recentFilings(acmeSubmissions(), CIK).find((filing) => filing.accession === A24)!;
  const annual = fiscalPeriodOf(tenK, index, mapping.annual);
  assert.deepEqual(annual, { fiscal_year: 2024, fiscal_period: "FY" });
  assert.equal(periodLabel(2024, "FY"), "2024-FY");

  // A 10-Q that company facts do not list yet (SEC updates them a little later).
  const fresh = { form: "10-Q", filing_date: "2025-05-02", period_end: "2025-03-29", accession: "x" };
  assert.deepEqual(fiscalPeriodOf(fresh, index, mapping.annual), { fiscal_year: 2025, fiscal_period: "Q2" });
  // A 10-K newer than every annual row.
  const nextK = { form: "10-K", filing_date: "2025-10-31", period_end: "2025-09-27", accession: "y" };
  assert.deepEqual(fiscalPeriodOf(nextK, index, mapping.annual), { fiscal_year: 2025, fiscal_period: "FY" });
  // With no facts and no annual rows a 10-Q has no known period.
  assert.deepEqual(fiscalPeriodOf(fresh, null, []), null);
});

// Small hand-made company facts for the edge cases below. Values are plain numbers.
type Fact = Parameters<typeof mapAnnualFacts>[0]["facts"][string][string]["units"][string][number];
const tenK = (fact: Partial<Fact> & Pick<Fact, "end" | "val" | "accn" | "filed">): Fact => ({
  fp: "FY",
  form: "10-K",
  ...fact
});
const year = (y: number) => ({ start: `${y}-01-01`, end: `${y}-12-31` });
const money = (...facts: Fact[]) => ({ units: { USD: facts } });

test("a later 10-K that re-tags a year under another concept wins over concept priority (ASC 606)", () => {
  const mapping = mapAnnualFacts({
    cik: 1,
    entityName: "Switch",
    facts: {
      "us-gaap": {
        Revenues: money(
          tenK({ ...year(2016), val: 1000, accn: "K16", fy: 2016, filed: "2017-02-20" }),
          tenK({ ...year(2016), val: 1000, accn: "K17", fy: 2017, filed: "2018-02-20" }),
          tenK({ ...year(2017), val: 1100, accn: "K17", fy: 2017, filed: "2018-02-20" })
        ),
        RevenueFromContractWithCustomerExcludingAssessedTax: money(
          tenK({ ...year(2016), val: 950, accn: "K18", fy: 2018, filed: "2019-02-20" }),
          tenK({ ...year(2017), val: 1040, accn: "K18", fy: 2018, filed: "2019-02-20" }),
          tenK({ ...year(2018), val: 1200, accn: "K18", fy: 2018, filed: "2019-02-20" })
        )
      }
    }
  });
  assert.deepEqual(
    mapping.annual.map((row) => [row.fiscal_year, row.revenue, row.accession]),
    [
      [2016, 950, "K16"],
      [2017, 1040, "K17"],
      [2018, 1200, "K18"]
    ]
  );
  assert.equal(
    mapping.annual[1]?.concepts?.revenue,
    "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax"
  );
  assert.deepEqual(mapping.restatements[1], {
    fiscal_year: 2017,
    field: "revenue",
    concept: "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax",
    first_concept: "us-gaap:Revenues",
    first_value: 1100,
    value: 1040,
    accession: "K18",
    form: "10-K",
    filed: "2019-02-20"
  });
  assert.equal(mapping.restatements.length, 2);
});

test("a 10-K/A of the same year updates EPS with net income; a later year's 10-K only shows the split", () => {
  const mapping = mapAnnualFacts({
    cik: 1,
    entityName: "Amend",
    facts: {
      "us-gaap": {
        NetIncomeLoss: money(
          tenK({ ...year(2024), val: 60, accn: "K24", fy: 2024, filed: "2025-02-20" }),
          tenK({ ...year(2024), val: 40, accn: "K24A", fy: 2024, form: "10-K/A", filed: "2025-06-01" }),
          tenK({ ...year(2025), val: 70, accn: "K25", fy: 2025, filed: "2026-02-20" })
        ),
        EarningsPerShareDiluted: {
          units: {
            "USD/shares": [
              tenK({ ...year(2024), val: 0.6, accn: "K24", fy: 2024, filed: "2025-02-20" }),
              tenK({ ...year(2024), val: 0.4, accn: "K24A", fy: 2024, form: "10-K/A", filed: "2025-06-01" }),
              // After a 2-for-1 split the FY2025 10-K shows FY2024 at half.
              tenK({ ...year(2024), val: 0.2, accn: "K25", fy: 2025, filed: "2026-02-20" }),
              tenK({ ...year(2025), val: 0.35, accn: "K25", fy: 2025, filed: "2026-02-20" })
            ]
          }
        }
      }
    }
  });
  const fy2024 = mapping.annual.find((row) => row.fiscal_year === 2024)!;
  assert.equal(fy2024.net_income, 40);
  // The amendment's 0.4 is the reported value (the 0.6 to 0.4 change moved with net income, so it is no split);
  // the FY2025 10-K's 0.2 is evidence of a 2-for-1 split, so FY2024 is shown on the FY2025 basis.
  assert.equal(fy2024.eps_diluted, 0.2);
  assert.deepEqual(fy2024.as_reported, { eps_diluted: 0.4 });
  assert.deepEqual(
    mapping.splits.map((split) => [split.ratio, split.effective_fiscal_year, split.evidence]),
    [[2, 2025, "restatement"]]
  );
  assert.deepEqual(
    mapping.restatements.filter((change) => change.fiscal_year === 2024).map((change) => [change.field, change.value]),
    [
      ["net_income", 40],
      ["eps_diluted", 0.4]
    ]
  );
});

test("a mis-tagged fy (10-K for 2025 tagged 2024) never gives two rows with one fiscal year", () => {
  const revenue = [2021, 2022, 2023, 2024].map((y) =>
    tenK({ ...year(y), val: y, accn: `K${y}`, fy: y, filed: `${y + 1}-02-20` })
  );
  revenue.push(tenK({ ...year(2025), val: 2025, accn: "K2025", fy: 2024, filed: "2026-02-20" }));
  const facts = { cik: 1, entityName: "Mistag", facts: { "us-gaap": { Revenues: money(...revenue) } } };
  const mapping = mapAnnualFacts(facts);
  assert.deepEqual(
    mapping.annual.map((row) => [row.fiscal_year, row.period_end]),
    [2021, 2022, 2023, 2024, 2025].map((y) => [y, `${y}-12-31`])
  );
  // The latest filing label follows the annual row, not the mis-tagged fy.
  const filing = { form: "10-K", filing_date: "2026-02-20", period_end: "2025-12-31", accession: "K2025" };
  assert.deepEqual(fiscalPeriodOf(filing, new FactIndex(facts), mapping.annual), {
    fiscal_year: 2025,
    fiscal_period: "FY"
  });

  // Only two years, one of them mis-tagged: no majority, but fiscal years still go up.
  const two = mapAnnualFacts({
    cik: 1,
    entityName: "Two",
    facts: { "us-gaap": { Revenues: money(revenue[3]!, revenue[4]!) } }
  });
  assert.deepEqual(two.annual.map((row) => row.fiscal_year), [2024, 2025]);
});

test("twelve months that end between two fiscal years are not a fiscal year (JBT)", () => {
  const facts = acmeFacts();
  const income = facts.facts!["us-gaap"]!.NetIncomeLoss!.units!.USD!;
  const original = income.find((fact) => fact.accn === A24)!;
  income.push({ ...original, start: "2022-04-01", end: "2023-03-31", val: 1 * B });
  assert.deepEqual(
    mapAnnualFacts(facts).annual.map((row) => [row.fiscal_year, row.period_end]),
    [[2021, "2021-09-25"], [2022, "2022-09-24"], [2023, "2023-09-30"], [2024, "2024-09-28"]]
  );
});

test("a year that ends in the first days of January belongs to the year before (Cheesecake Factory)", () => {
  // Tagged fy 2023 although its 53 weeks ended on 3 January 2023.
  const years: Array<[string, string, number]> = [
    ["2020-12-30", "2021-12-28", 2021], ["2021-12-29", "2023-01-03", 2023], ["2023-01-04", "2024-01-02", 2023],
    ["2024-01-03", "2024-12-31", 2024], ["2025-01-01", "2025-12-30", 2025]
  ];
  const revenue = years.map(([start, end, fy]) =>
    tenK({ start, end, val: fy, accn: `K${end}`, fy, filed: `${Number(end.slice(0, 4)) + 1}-02-20` })
  );
  const facts = { cik: 1, entityName: "Weeks", facts: { "us-gaap": { Revenues: money(...revenue) } } };
  assert.deepEqual(mapAnnualFacts(facts).annual.map((row) => row.fiscal_year), [2021, 2022, 2023, 2024, 2025]);
});

test("one odd year does not move the names of the years after it", () => {
  const labels = (years: Array<[start: string, end: string, fy: number, report?: string]>) => {
    const revenue = years.map(([start, end, fy, report = end]) =>
      tenK({ start, end, val: fy, accn: `K${report}`, fy, filed: report })
    );
    const facts = { cik: 1, entityName: "Odd", facts: { "us-gaap": { Revenues: money(...revenue) } } };
    return mapAnnualFacts(facts).annual.map((row) => `${row.fiscal_year} ${row.period_end}`);
  };
  // Tecnoglass: the year of the empty company it was merged into. The year 2025 was called 2026.
  assert.deepEqual(
    labels([
      ["2012-01-01", "2012-12-31", 2013, "2013-12-31"], ["2012-03-01", "2013-02-28", 2012],
      ["2013-01-01", "2013-12-31", 2013],
      ["2014-01-01", "2014-12-31", 2014], ["2015-01-01", "2015-12-31", 2015]
    ]),
    ["2011 2012-12-31", "2012 2013-02-28", "2013 2013-12-31", "2014 2014-12-31", "2015 2015-12-31"]
  );
  // RBC Bearings: a report with the accounts of the company it had bought.
  assert.deepEqual(
    labels([["2021-04-04", "2022-04-02", 2022], ["2021-05-01", "2022-04-30", 2022], ["2022-04-03", "2023-04-01", 2023]]),
    ["2022 2022-04-02", "2023 2023-04-01"]
  );
  // Constellation: one report has the wrong year, and the right one is free.
  assert.deepEqual(
    labels([
      ["2017-03-01", "2018-02-28", 2018], ["2018-03-01", "2019-02-28", 2018], ["2019-03-01", "2020-02-29", 2020],
      ["2016-03-01", "2017-02-28", 2016]
    ]),
    ["2016 2017-02-28", "2018 2018-02-28", "2019 2019-02-28", "2020 2020-02-29"]
  );
  // No company names its year after the next one.
  assert.deepEqual(labels([["2024-01-01", "2024-12-31", 2025]]), ["2024 2024-12-31"]);
});

test("20-F cover share count dated at the period end is used", () => {
  const mapping = mapAnnualFacts({
    cik: 1,
    entityName: "Foreign",
    facts: {
      "ifrs-full": {
        Revenue: { units: { EUR: [tenK({ ...year(2024), val: 5, accn: "F24", fy: 2024, form: "20-F", filed: "2025-03-20" })] } }
      },
      dei: {
        EntityCommonStockSharesOutstanding: {
          units: { shares: [tenK({ end: "2024-12-31", val: 77, accn: "F24", fy: 2024, form: "20-F", filed: "2025-03-20" })] }
        }
      }
    }
  });
  assert.equal(mapping.annual[0]?.shares_outstanding, 77);
});

test("a filer that moved from US GAAP to IFRS is read in IFRS", () => {
  const ifrs = [2020, 2021, 2022].map((y) =>
    tenK({ ...year(y), val: y, accn: `F${y}`, fy: y, form: "20-F", filed: `${y + 1}-04-01` })
  );
  const mapping = mapAnnualFacts({
    cik: 1,
    entityName: "Mover",
    facts: {
      "us-gaap": { Revenues: money(tenK({ ...year(2019), val: 1, accn: "K19", fy: 2019, filed: "2020-03-01" })) },
      "ifrs-full": { Revenue: { units: { EUR: ifrs } } }
    }
  });
  assert.equal(mapping.taxonomy, "ifrs-full");
  assert.deepEqual(mapping.annual.map((row) => row.fiscal_year), [2020, 2021, 2022]);
});

test("debt: short-term borrowings, else commercial paper (never both); restated debt is recorded", () => {
  const at = (val: number, accn: string, filed: string) => tenK({ end: "2024-12-31", val, accn, fy: 2024, filed });
  const facts = (extra: Record<string, ReturnType<typeof money>>) => ({
    cik: 1,
    entityName: "Debt",
    facts: {
      "us-gaap": {
        Revenues: money(tenK({ ...year(2024), val: 1, accn: "K24", fy: 2024, filed: "2025-02-20" })),
        LongTermDebtNoncurrent: money(at(700, "K24", "2025-02-20"), at(690, "K25", "2026-02-20")),
        LongTermDebtCurrent: money(at(30, "K24", "2025-02-20")),
        CommercialPaper: money(at(10, "K24", "2025-02-20")),
        ...extra
      }
    }
  });
  const both = mapAnnualFacts(facts({ ShortTermBorrowings: money(at(15, "K24", "2025-02-20")) }));
  assert.equal(both.annual[0]?.debt_total, 690 + 30 + 15);
  assert.equal(
    both.annual[0]?.concepts?.debt_total,
    "us-gaap:LongTermDebtNoncurrent + us-gaap:LongTermDebtCurrent + us-gaap:ShortTermBorrowings"
  );
  assert.deepEqual(
    both.restatements.map((change) => [change.field, change.concept, change.first_value, change.value]),
    [["debt_total", "us-gaap:LongTermDebtNoncurrent", 700, 690]]
  );
  const paperOnly = mapAnnualFacts(facts({}));
  assert.equal(paperOnly.annual[0]?.debt_total, 690 + 30 + 10);
});

test("short-term investments missing from the annual report come from a quarterly report's copy of that year end", () => {
  // NVIDIA, fiscal 2026: the 10-K gives no total, the next 10-Q prints the year end again as DebtSecuritiesCurrent.
  const facts = acmeFacts();
  const gaap = facts.facts["us-gaap"]!;
  for (const name of ["MarketableSecuritiesCurrent", "ShortTermInvestments", "AvailableForSaleSecuritiesDebtSecuritiesCurrent"]) {
    delete gaap[name];
  }
  const cash = mapAnnualFacts(facts).annual.at(-1)!.cash;
  const quarterly = { end: "2024-09-28", val: 39 * B, accn: "0000000001-25-000009", fy: 2025, fp: "Q1", form: "10-Q", filed: "2025-01-31" };
  gaap.DebtSecuritiesCurrent = { units: { USD: [quarterly, { ...quarterly, end: "2024-12-28", val: 50 * B }] } };
  const annual = mapAnnualFacts(facts).annual;
  assert.equal(annual.at(-1)!.short_term_investments, 39 * B);
  assert.equal(annual.at(-1)!.concepts?.short_term_investments, "us-gaap:DebtSecuritiesCurrent");
  assert.equal(annual.at(-1)!.cash, cash);
  assert.equal(annual.at(-2)!.short_term_investments, undefined);
});

test("debt under other names: the long-term part counts, and short-term debt alone is never the whole debt", () => {
  const facts = acmeFacts();
  const gaap = facts.facts["us-gaap"]!;
  const base = { end: "2024-09-28", accn: A24, fy: 2024, fp: "FY", form: "10-K", filed: "2024-11-01" };
  const usd = (val: number) => ({ units: { USD: [{ ...base, val }] } });
  const latest = () => mapAnnualFacts(facts).annual.at(-1)!;
  for (const name of ["LongTermDebt", "LongTermDebtNoncurrent", "LongTermDebtCurrent", "DebtCurrent"]) delete gaap[name];
  // Only the commercial paper is left: unknown, not small.
  assert.equal(latest().debt_total, undefined);
  // Oracle gives one total as well.
  gaap.DebtLongtermAndShorttermCombinedAmount = usd(100 * B);
  assert.equal(latest().debt_total, 100 * B);
  // Coca-Cola's names, next to 10 of commercial paper.
  gaap.LongTermDebtAndCapitalLeaseObligations = usd(42 * B);
  gaap.LongTermDebtAndCapitalLeaseObligationsCurrent = usd(1 * B);
  assert.equal(latest().debt_total, 53 * B);
});

const real = (values: Record<string, number>, taxonomy?: string) =>
  mapAnnualFacts(realReport(values, taxonomy)).annual.at(-1)!;
const M = 1_000_000;

test("debt as the balance sheet prints it: real reports for 2025, in millions", () => {
  const printed: Array<[string, number, Record<string, number>]> = [
    // LongTermDebt leaves out the commercial paper that DebtCurrent holds.
    ["PepsiCo", 49_182, { DebtCurrent: 6861, LongTermDebt: 46_351, LongTermDebtNoncurrent: 42_321 }],
    ["Johnson & Johnson", 47_938, {
      DebtCurrent: 8500, ShortTermBorrowings: 8495, LongTermDebtCurrent: 2000, LongTermDebt: 41_438,
      LongTermDebtNoncurrent: 39_438
    }],
    ["Exxon Mobil", 43_537, {
      DebtCurrent: 9296, LongTermDebtAndCapitalLeaseObligations: 34_241, LongTermDebtCurrent: 6200, CommercialPaper: 3059
    }],
    ["Coca-Cola", 45_492, {
      LongTermDebtAndCapitalLeaseObligations: 42_119, LongTermDebtAndCapitalLeaseObligationsCurrent: 1822,
      CommercialPaper: 1495, OtherShortTermBorrowings: 56
    }],
    ["Boeing", 54_098, { DebtCurrent: 8461, LongTermDebtAndCapitalLeaseObligations: 45_637, LongTermDebt: 53_848 }],
    // LongTermDebt is only the long-term part here. Leases (223) are not in it.
    ["Tesla", 8153, { DebtCurrent: 1569, LongTermDebt: 6584, DebtInstrumentCarryingAmount: 8177 }],
    // Its notes stand beside the loans that carry the usual name.
    ["Host Hotels", 5077, {
      LongTermDebt: 1274, DebtAndCapitalLeaseObligations: 5077, DebtInstrumentCarryingAmount: 5144, SeniorNotes: 3986
    }],
    // One amount under two names.
    ["AMD", 3222, { LongTermDebtNoncurrent: 2348, LongTermDebtCurrent: 874, ShortTermBorrowings: 874 }],
    ["PG&E", 60_883, {
      LongTermDebt: 57_387, LongTermDebtNoncurrent: 57_387, LongTermDebtCurrent: 821, ShortTermBorrowings: 2675
    }],
    // Short-term debt is the part due this year plus a little paper (their reports for 2024 and 2023).
    ["IBM", 54_973, {
      LongTermDebtNoncurrent: 49_884, LongTermDebtAndCapitalLeaseObligationsCurrent: 5059, ShortTermBorrowings: 5089
    }],
    ["GE HealthCare", 9442, {
      LongTermDebt: 9442, LongTermDebtNoncurrent: 8436, LongTermDebtCurrent: 1002, ShortTermBorrowings: 1006
    }],
    // A bank that prints 5,240 of other borrowings, and 1,076 of subordinated debt on a line of its own.
    ["Western Alliance", 6316, {
      LongTermDebt: 1392, ShortTermBorrowings: 3848, OtherBorrowings: 5240, SubordinatedLongTermDebt: 990,
      JuniorSubordinatedDebentureOwedToUnconsolidatedSubsidiaryTrust: 86
    }],
    // Its report for November 2026.
    ["Oracle, a quarter", 134_851, { LongTermNotesAndLoans: 124_927, NotesPayableCurrent: 9924 }],
    // Notes to suppliers are no debt (2025, in yuan).
    ["Li Auto", 9517, {
      LongTermDebtNoncurrent: 3299, ShortTermBorrowings: 6218, NotesPayableCurrent: 16_865,
      AccountsPayableTradeCurrent: 23_714
    }],
    // A stray zero (its report for 2022).
    ["Oracle", 75_859, { LongTermDebt: 0, LongTermNotesPayable: 72_110, DebtCurrent: 3749 }]
  ];
  for (const [company, debt, values] of printed) {
    assert.equal(real(values).debt_total, debt * M, company);
  }
});

test("debt: a part due within a year that only a note shows is added when the two are all it has to repay", () => {
  const paypal = {
    LongTermDebtNoncurrent: 9987, LongTermDebtMaturitiesRepaymentsOfPrincipalInNextTwelveMonths: 1397,
    LongTermDebtMaturitiesRepaymentsOfPrincipalInYearTwo: 1075,
    LongTermDebtMaturitiesRepaymentsOfPrincipalInYearThree: 1137,
    LongTermDebtMaturitiesRepaymentsOfPrincipalInYearFour: 1500,
    LongTermDebtMaturitiesRepaymentsOfPrincipalInYearFive: 1000,
    LongTermDebtMaturitiesRepaymentsOfPrincipalAfterYearFive: 5350
  };
  // Its 10-Qs of 2026 give 1,396 for that part.
  assert.equal(real(paypal).debt_total, 11_384_000_000);
  // More to repay than the two together: something else is missing.
  const more = { ...paypal, LongTermDebtMaturitiesRepaymentsOfPrincipalAfterYearFive: 9000 };
  assert.equal(real(more).debt_total, undefined);
});

test("debt stays unknown when the names cannot show what the balance sheet prints", () => {
  const unclear: Array<[string, Record<string, number>]> = [
    // Prints 43,330: 7,120 due within a year has no name of its own.
    ["Caterpillar", {
      LongTermDebtNoncurrent: 30_696, ShortTermBorrowings: 5514,
      LongTermDebtMaturitiesRepaymentsOfPrincipalInNextTwelveMonths: 7120
    }],
    // Prints 39,973: the commercial paper is already in it.
    ["McDonald's", {
      LongTermDebt: 39_973, LongTermDebtNoncurrent: 39_973, LongTermDebtCurrent: 725, CommercialPaper: 798,
      LongTermDebtMaturitiesRepaymentsOfPrincipalInNextTwelveMonths: 0
    }],
    // Prints 40,758: most of DebtCurrent is shown as long-term.
    ["Chevron", {
      LongTermDebtAndCapitalLeaseObligations: 39_781, DebtCurrent: 10_918, LongTermDebtCurrent: 2345,
      ShortTermBorrowings: 977, CommercialPaper: 4642
    }],
    // 2019, printed 26,973: here the paper seems to explain DebtCurrent, by chance.
    ["Chevron 2019", {
      LongTermDebtAndCapitalLeaseObligations: 23_691, DebtCurrent: 13_032, LongTermDebtCurrent: 5054,
      LongTermDebt: 18_730, ShortTermBorrowings: 3282, CommercialPaper: 4654
    }],
    ["Bank of America", { LongTermDebt: 317_816, CommercialPaper: 20_400, OtherShortTermBorrowings: 48_088 }],
    ["Schwab", {
      LongTermDebtAndCapitalLeaseObligations: 22_199, ShortTermBorrowings: 6913, AdvancesFromFederalHomeLoanBanks: 1850
    }]
  ];
  for (const [company, values] of unclear) assert.equal(real(values).debt_total, undefined, company);
});

test("sales: a bank's fees and one part of a utility's sales are not the sales", () => {
  const contracts = "RevenueFromContractWithCustomerExcludingAssessedTax";
  const sales = (values: Record<string, number>) => real(values).revenue;
  // American Express and NextEra for 2025; Cullen/Frost without its total.
  assert.equal(sales({ [contracts]: 41_304, RevenuesNetOfInterestExpense: 72_229 }), 72_229 * M);
  assert.equal(sales({ [contracts]: 25_800, RegulatedAndUnregulatedOperatingRevenue: 27_412 }), 27_412 * M);
  assert.equal(sales({ [contracts]: 122, InterestAndDividendIncomeOperating: 2421, NoninterestIncome: 499 }), undefined);
  // NextEra in 2022: losses on power contracts make the total the smaller one.
  assert.equal(sales({ [contracts]: 23_000, RegulatedAndUnregulatedOperatingRevenue: 20_956 }), 20_956 * M);
  // Portland General names only a corner of its sales that way.
  assert.equal(sales({ [contracts]: 3555, RegulatedAndUnregulatedOperatingRevenue: 88 }), 3555 * M);
  // NiSource, 2025: what customers pay, and a little more. DTE without its total: a part.
  assert.equal(sales({ [contracts]: 6522.8, RegulatedOperatingRevenue: 6642.2 }), 6642.2 * M);
  assert.equal(sales({ [contracts]: 9337, RegulatedOperatingRevenue: 9301 }), 9337 * M);
  // Plexus, 2026: one name in dollars, the other in thousands.
  assert.equal(
    sales({ [contracts]: 1.304778, RevenueFromContractWithCustomerIncludingAssessedTax: 1304.778 }), 1304.778 * M
  );
  // `Revenues` as the name for a part: Autohome 2025 (in yuan), Zions 2025 and NetApp 2026. NetApp's gross profit and
  // costs add up to its sales from contracts.
  assert.equal(sales({ [contracts]: 6452, Revenues: 326 }), 6452 * M);
  assert.equal(sales({ Revenues: 662, InterestAndDividendIncomeOperating: 3900 }), undefined);
  const netapp = { [contracts]: 6925, Revenues: 6237, CostOfRevenue: 2026 };
  assert.equal(sales({ ...netapp, GrossProfit: 4899 }), 6925 * M);
  assert.equal(sales(netapp), 6237 * M);
  // Flowserve's empty total, CleanSpark's zero beside its costs, and Plug Power's real loss on its sales.
  assert.equal(sales({ [contracts]: 4729, Revenues: 0 }), 4729 * M);
  assert.equal(sales({ Revenues: 0, CostOfRevenue: 342 }), undefined);
  assert.equal(sales({ [contracts]: 230, Revenues: -93 }), -93 * M);
  // Hasbro, 2025: `Revenues` also counts sales between its own parts. Its costs and its profit show which is right.
  const hasbro = { [contracts]: 4701.3, Revenues: 5365.9, OperatingIncomeLoss: 11.1 };
  assert.equal(sales({ ...hasbro, CostsAndExpenses: 4690.2 }), 4701.3 * M);
  assert.equal(sales(hasbro), 5365.9 * M);
  // A shop with a little interest on its cash.
  assert.equal(sales({ [contracts]: 5000, InterestAndDividendIncomeOperating: 40 }), 5000 * M);
});

test("sales of a bank: the interest it keeps and its other income, as its income statement adds up", () => {
  const pretax = "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest";
  // U.S. Bancorp, 2025: its total counts tax-free interest as if it were taxed.
  const bank = {
    Revenues: 28_656, InterestIncomeExpenseNet: 16_649, InterestIncomeExpenseAfterProvisionForLoanLoss: 14_463,
    NoninterestIncome: 11_891, NoninterestExpense: 16_837, [pretax]: 9517
  };
  assert.equal(real(bank).revenue, 28_540 * M);
  // First BanCorp's name for its sales is after what it expects to lose on loans.
  const first = {
    Revenues: 915.9, InterestIncomeExpenseNet: 729.9, InterestIncomeExpenseAfterProvisionForLoanLoss: 794.7,
    NoninterestIncome: 121.2, NoninterestExpense: 488.1, [pretax]: 427.8
  };
  assert.equal(real(first).revenue, 851.1 * M);
  // State Street has income beside the two, so the costs do not add up: its total stands.
  assert.equal(real({ ...bank, [pretax]: 9633 }).revenue, 28_656 * M);
  // Raymond James prints two totals.
  assert.equal(real({ ...bank, RevenuesNetOfInterestExpense: 28_540 }).revenue, 28_656 * M);
});

test("money spent on plants: the name for 'other' plants counts only when it is the whole", () => {
  const other = "PaymentsToAcquireOtherPropertyPlantAndEquipment";
  const lilly = real({ NetCashProvidedByUsedInOperatingActivities: 16_813, [other]: 7841 });
  assert.deepEqual([lilly.capex, lilly.free_cash_flow], [7841 * M, 8972 * M]);
  // EOG spends most of it on oil fields.
  const eog = real({
    NetCashProvidedByUsedInOperatingActivities: 11_000, [other]: 479, PaymentsToAcquireOilAndGasPropertyAndEquipment: 6115
  });
  assert.deepEqual([eog.capex, eog.free_cash_flow], [undefined, undefined]);
  // Verizon's whole amount stands under "other productive assets"; for a chain of restaurants that is a part.
  const productive = { NetCashProvidedByUsedInOperatingActivities: 37_137, PaymentsToAcquireOtherProductiveAssets: 17_011 };
  assert.equal(real(productive).free_cash_flow, 20_126 * M);
  assert.equal(real({ ...productive, PaymentsToAcquireMachineryAndEquipment: 734 }).capex, undefined);
  // SAP: plants and software on one line.
  const sap =
    "PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets";
  assert.equal(real({ [sap]: 739 }, "ifrs-full").capex, 739 * M);
});

test("operating income from a note is left out, dividends and profit before tax under other names are found", () => {
  const pretax = "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest";
  // MetLife goes from its sales less all costs to the profit before tax. UnitedHealth prints operating income.
  const metlife = { Revenues: 77_084, BenefitsLossesAndExpenses: 72_423, [pretax]: 4661, OperatingIncomeLoss: 6137 };
  assert.equal(real(metlife).operating_income, undefined);
  const united = { Revenues: 447_567, BenefitsLossesAndExpenses: 428_603, [pretax]: 14_697, OperatingIncomeLoss: 18_964 };
  assert.equal(real(united).operating_income, 18_964 * M);
  // A fund of Blackstone that lets out buildings: its "operating" profit leaves out most of the costs.
  const fund = { Revenues: 7962, CostsAndExpenses: 8873, OperatingIncomeLoss: 4034 };
  assert.equal(real(fund).operating_income, undefined);

  assert.equal(real({ PaymentsOfOrdinaryDividends: 12_381 }).dividends, 12_381 * M);

  // Oracle, 2026. Without a tax that confirms the sum there is none.
  const before = "IncomeLossFromContinuingOperationsBeforeIncomeTaxes";
  const oracle = { NetIncomeLoss: 17_087, [`${before}Domestic`]: 8693, [`${before}Foreign`]: 10_861 };
  assert.equal(real({ ...oracle, IncomeTaxExpenseBenefit: 2467 }).pretax_income, 19_554 * M);
  assert.equal(real(oracle).pretax_income, undefined);
});

test("a share count given in millions without saying so is left out", () => {
  const shares = (count: number) =>
    real({ NetIncomeLoss: 8563, EarningsPerShareDiluted: 11.95, WeightedAverageNumberOfDilutedSharesOutstanding: count })
      .shares_diluted;
  assert.equal(shares(716.4), undefined);
  assert.equal(shares(716_400_000), 716_400_000);
});

test("net income is the company's own part, also when only the name for common shares gives it", () => {
  const common = "NetIncomeLossAvailableToCommonStockholdersBasic";
  const others = "NetIncomeLossAttributableToNoncontrollingInterest";
  const profit = (values: Record<string, number>) => {
    const facts = realReport({ Revenues: 1, ...values });
    delete facts.facts["us-gaap"]!.NetIncomeLoss;
    return mapAnnualFacts(facts).annual.at(-1)!.net_income;
  };
  // Tenet and Simon Property, 2025.
  assert.equal(profit({ ProfitLoss: 2367, [others]: 960, [common]: 1407 }), 1407 * M);
  assert.equal(profit({ ProfitLoss: 5364.1, [others]: 736.5, [common]: 4624.3 }), 4624.3 * M);
  // PG&E: the difference is dividends on preferred shares, or not explained.
  assert.equal(profit({ ProfitLoss: 2703, [common]: 2593 }), 2703 * M);
  assert.equal(profit({ ProfitLoss: 2703, [others]: 14, [common]: 2593 }), 2689 * M);
  // Estée Lauder, 2024: a zero under the usual name for the part of the others.
  const redeemable = "NetIncomeLossAttributableToRedeemableNoncontrollingInterest";
  assert.equal(profit({ ProfitLoss: 409, [others]: 0, [redeemable]: 19, [common]: 390 }), 390 * M);
  // Two parts under two names (APA, 2021).
  const rest = "NetIncomeLossAttributableToNonredeemableNoncontrollingInterest";
  assert.equal(profit({ ProfitLoss: 1313, [redeemable]: 162, [rest]: 178, [common]: 973 }), 973 * M);
  // PNC, 2024: the part of the others is taken off. Mastercard, 2020: its profit is already without it, as 6.37 a share
  // for 1,006 million shares tells.
  const perShare = (eps: number, shares: number) => ({
    EarningsPerShareDiluted: eps,
    WeightedAverageNumberOfDilutedSharesOutstanding: shares * M
  });
  assert.equal(profit({ ProfitLoss: 5953, [others]: 64, ...perShare(13.74, 400) }), 5889 * M);
  assert.equal(profit({ ProfitLoss: 6411, [others]: -73, ...perShare(6.37, 1006) }), 6411 * M);
  // So small that a rounded profit per share cannot tell: only preferred dividends do (Truist, 2020).
  assert.equal(profit({ ProfitLoss: 3263, [others]: 4, ...perShare(3.53, 925) }), 3263 * M);
  assert.equal(profit({ ProfitLoss: 4492, [others]: 10, ...perShare(3.08, 1358) }), 4482 * M);
  // Booking has no other name for it. The profit before tax less the tax shows that it is all of it.
  const pretax = "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest";
  const booking = { [pretax]: 6832, IncomeTaxExpenseBenefit: 1428 };
  assert.equal(profit({ ...booking, [common]: 5404 }), 5404 * M);
  assert.equal(profit({ ...booking, [common]: 5100 }), undefined);
});

test("profit per share under the name for what goes on is all of it when nothing was sold", () => {
  const going = "IncomeLossFromContinuingOperationsPerDilutedShare";
  const airbnb = { NetIncomeLoss: 2511, WeightedAverageNumberOfDilutedSharesOutstanding: 623_000_000, [going]: 4.03 };
  assert.equal(real(airbnb).eps_diluted, 4.03);
  assert.equal(real({ ...airbnb, [going]: 3.5 }).eps_diluted, undefined, "the profit and the shares give another amount");
  assert.equal(real({ ...airbnb, EarningsPerShareDiluted: 4.4 }).eps_diluted, 4.4);
  // Freeport, 2025: its own profit stands only under the name for the common shares, beside all of it.
  const common = { NetIncomeLossAvailableToCommonStockholdersBasic: 2204, ProfitLoss: 4152, [going]: 1.52 };
  const freeport = realReport({ ...common, WeightedAverageNumberOfDilutedSharesOutstanding: 1_443_000_000 });
  delete freeport.facts["us-gaap"]!.NetIncomeLoss;
  assert.equal(mapAnnualFacts(freeport).annual.at(-1)!.eps_diluted, 1.52);
  // Dell sold VMware that year: the amount for the common shares is without it.
  const dell = {
    NetIncomeLoss: 5563,
    NetIncomeLossAvailableToCommonStockholdersBasic: 4948,
    IncomeLossFromDiscontinuedOperationsNetOfTax: 765,
    WeightedAverageNumberOfDilutedSharesOutstanding: 791_000_000
  };
  assert.equal(real({ ...dell, [going]: 6.26 }).eps_diluted, undefined);
  // Carrier's fourth quarter gives only this name, beside a part it sold: nothing shows that it is all of it.
  assert.equal(real({ NetIncomeLoss: 2551, [going]: -0.05 }).eps_diluted, undefined);
  const both = "WeightedAverageNumberOfShareOutstandingBasicAndDiluted";
  const small = { NetIncomeLoss: -12, [both]: 10_000_000 };
  assert.equal(real({ ...small, EarningsPerShareBasicAndDiluted: -1.2 }).eps_diluted, -1.2);
  assert.equal(real({ ...small, EarningsPerShareBasicAndDiluted: 1.2 }).eps_diluted, undefined, "a loss");
  // Liberty Global, 2019: its own report has only the part that goes on, the next one has all of it.
  const later = twoReports({ ...small, EarningsPerShareBasicAndDiluted: -1.2 }, { EarningsPerShareDiluted: 16.32 });
  assert.equal(later.annual[0]!.eps_diluted, 16.32);
});

test("a foreign company's sales, profit and profit per share under the names it uses", () => {
  const own = (values: Record<string, number>) => real(values, "ifrs-full");
  // TotalEnergies, Sanofi and UBS.
  assert.equal(own({ RevenueFromContractsWithCustomers: 201_196 }).revenue, 201_196 * M);
  assert.equal(own({ RevenueFromSaleOfGoods: 43_626 }).revenue, 43_626 * M);
  // Eni's royalties are a cost. Suncor's are still in its sales, and its list of costs leaves them out.
  const royalty = { RevenueFromContractsWithCustomers: 54_881, RoyaltyExpense: 4192 };
  assert.equal(own({ ...royalty, RawMaterialsAndConsumablesUsed: 2244 }).revenue, 54_881 * M);
  assert.equal(own({ ...royalty, ExpenseByNature: 42_947 }).revenue, undefined);
  assert.equal(own({ RevenueAndOperatingIncome: 48_611, InterestRevenueExpense: 7108 }).revenue, 48_611 * M);
  // The printed total comes first, and a part is not all of it: a bank's fees, or goods next to services.
  assert.equal(own({ Revenue: 900, RevenueFromSaleOfGoods: 700 }).revenue, 900 * M);
  assert.equal(own({ RevenueAndOperatingIncome: 269, InterestRevenueExpense: 25_267 }).revenue, undefined);
  assert.equal(own({ RevenueFromSaleOfGoods: 5000, RevenueFromRenderingOfServices: 3000 }).revenue, undefined);

  const others = "ProfitLossAttributableToNoncontrollingInterests";
  const common = "ProfitLossAttributableToOrdinaryEquityHoldersOfParentEntity";
  assert.equal(own({ ProfitLoss: 24_999, [others]: 1020, [common]: 22_917 }).net_income, 23_979 * M, "HSBC");
  // What is left after the dividends on preferred shares is not the net income.
  assert.equal(own({ ProfitLoss: 20_538, [common]: 19_973 }).net_income, 20_538 * M, "Toronto-Dominion");
  // IAMGOLD's newer report says only of what goes on how much is not its own.
  const goingOn = "ProfitLossFromContinuingOperationsAttributableToNoncontrollingInterests";
  assert.equal(own({ ProfitLoss: 847.8, [goingOn]: 28.2, [common]: 819.6 }).net_income, 819.6 * M);

  const going = "DilutedEarningsLossPerShareFromContinuingOperations";
  const shell = { ProfitLossAttributableToOwnersOfParent: 17_837, AdjustedWeightedAverageShares: 5_948_600_000 };
  assert.equal(own({ ...shell, [going]: 3 }).eps_diluted, 3);
  assert.equal(own({ ...shell, [going]: 2.4 }).eps_diluted, undefined);
  assert.equal(own({ [going]: 3 }).eps_diluted, undefined);
});

/** Two yearly reports on 2024: the year's own, and the next one that gives it again. */
function twoReports(then: Record<string, number>, later: Record<string, number>, taxonomy = "us-gaap") {
  const facts = realReport(then, taxonomy);
  const next = realReport(later, taxonomy);
  for (const [name, concept] of Object.entries(next.facts[taxonomy]!)) {
    for (const [unit, [again]] of Object.entries(concept.units)) {
      const list = (facts.facts[taxonomy]![name] ??= { units: { [unit]: [] } }).units[unit]!;
      const report = { accn: "0000000001-27-000001", fy: 2026, filed: "2027-02-20" };
      // Its own year is another amount: the same one twice would be a slip of the pen.
      const own = { ...again!, ...report, start: "2026-01-01", end: "2026-12-31", val: again!.val + (unit === "USD" ? 1 : 0) };
      list.push({ ...again!, ...report }, own);
    }
  }
  return mapAnnualFacts(facts);
}

test("a profit that a later report counts anew takes its profit per share with it", () => {
  const eps = "EarningsPerShareDiluted";
  // General Electric's 2022: a loss for each share in its own report, a profit in the next.
  const count = { WeightedAverageNumberOfDilutedSharesOutstanding: 1_095_000_000 };
  const ge = twoReports({ ...count, NetIncomeLoss: 225, [eps]: -0.05 }, { ...count, NetIncomeLoss: 339, [eps]: 0.05 });
  assert.deepEqual([ge.annual[0]!.net_income, ge.annual[0]!.eps_diluted], [339 * M, 0.05]);
  assert.ok(ge.restatements.some((change) => change.field === "eps_diluted" && change.first_value === -0.05));
  // The same profit: the later amount per share is on other shares.
  const same = twoReports({ NetIncomeLoss: 225, [eps]: 4 }, { NetIncomeLoss: 225, [eps]: 1.3 });
  assert.equal(same.annual[0]!.eps_diluted, 4);
  // Sirius XM after its merger: another profit, and a tenth of the shares. The first amount does not go with the new
  // profit, and the second one not with the number of shares.
  const siri = twoReports(
    { NetIncomeLoss: 1213, WeightedAverageNumberOfDilutedSharesOutstanding: 3_990_000_000, [eps]: 0.31 },
    { NetIncomeLoss: 1010, WeightedAverageNumberOfDilutedSharesOutstanding: 341_000_000, [eps]: 2.96 }
  );
  assert.equal(siri.annual[0]!.eps_diluted, undefined);
  // Paccar's shares after a split of three for two are the same shares.
  const paccar = twoReports(
    { NetIncomeLoss: 1852.1, WeightedAverageNumberOfDilutedSharesOutstanding: 348_400_000, [eps]: 5.32 },
    { NetIncomeLoss: 1865.5, WeightedAverageNumberOfDilutedSharesOutstanding: 522_700_000, [eps]: 3.57 }
  );
  assert.equal(paccar.annual[0]!.eps_diluted, 3.57);
});

test("profit per share given in pence under the name for pounds: another report says it right", () => {
  const eps = "DilutedEarningsLossPerShare";
  const barclays = twoReports({ [eps]: 9.2 }, { [eps]: 0.092 }, "ifrs-full");
  assert.equal(barclays.annual[0]!.eps_diluted, 0.092);
  // Pearson's 2020 stands in pence in every report: then there is no number.
  const pearson = { ProfitLossAttributableToOwnersOfParent: 330, AdjustedWeightedAverageShares: 755_000_000 };
  assert.equal(real({ ...pearson, [eps]: 43.7 }, "ifrs-full").eps_diluted, undefined);
  assert.equal(real({ ...pearson, [eps]: 0.437 }, "ifrs-full").eps_diluted, 0.437);
});

test("cash and short-term investments are the printed lines, not a part of them", () => {
  const total = "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents";
  // American Airlines, 2025: 102 of the total is locked away. MKS, 2022: `Cash` leaves out its cash equivalents.
  assert.equal(real({ Cash: 954, [total]: 1056, RestrictedCashCurrent: 102 }).cash, 954 * M);
  assert.equal(real({ Cash: 849, [total]: 909 }).cash, 909 * M);
  assert.equal(real({ Cash: 12.4 }).cash, 12.4 * M);
  // Progressive and Chevron, 2025: the total holds locked cash, the printed line does not. A bank prints the total.
  assert.equal(real({ Cash: 125, [total]: 138, RestrictedCashAndCashEquivalents: 13 }).cash, 125 * M);
  const locked = { RestrictedCashCurrent: 174, RestrictedCashNoncurrent: 818 };
  assert.equal(real({ [total]: 7285, ...locked }).cash, 6293 * M);
  assert.equal(real({ [total]: 7285, ...locked, CashAndDueFromBanks: 700 }).cash, 7285 * M);

  assert.equal(
    real({ DebtSecuritiesAvailableForSaleExcludingAccruedInterestCurrent: 1464 }).short_term_investments, 1464 * M, "Nike"
  );
  const cola = { CashAndCashEquivalentsAtCarryingValue: 10_270, OtherShortTermInvestments: 3602 };
  assert.equal(real({ ...cola, CashCashEquivalentsAndShortTermInvestments: 13_872 }).short_term_investments, 3602 * M);
  assert.equal(real(cola).short_term_investments, undefined);
});

test("a later report that repeats only the wider total does not replace the printed line", () => {
  // Two years on, a report gives cash only with the locked cash in it, and equity only with the part of other owners.
  const twice = (printed: Record<string, number>, later: Record<string, number>) => {
    const report = realReport(printed);
    for (const [name, val] of Object.entries(later)) {
      const concept = (report.facts["us-gaap"]![name] ??= { units: { USD: [] } });
      concept.units!["USD"]!.push({
        end: "2025-12-31", val: val * M, accn: "0000000001-28-000001", fy: 2027, fp: "FY", form: "10-K", filed: "2028-02-20"
      });
    }
    return mapAnnualFacts(report).annual.find((row) => row.fiscal_year === 2025)!;
  };
  const total = "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents";
  const all = "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest";
  const apple = twice({ CashAndCashEquivalentsAtCarryingValue: 34_940, [total]: 35_929 }, { [total]: 35_929 });
  assert.equal(apple.cash, 34_940 * M);
  const exxon = twice({ StockholdersEquity: 204_802, [all]: 212_538 }, { [all]: 212_538 });
  assert.equal(exxon.equity, 204_802 * M);
  assert.equal(twice({ [all]: 500 }, { [all]: 510 }).equity, 510 * M, "the only name a company uses");
  const chevron = twice({ [total]: 9275, RestrictedCashCurrent: 275, RestrictedCashNoncurrent: 822 }, { [total]: 9275 });
  assert.equal(chevron.cash, 8178 * M, "the locked part comes from the earlier report");
  const corrected = twice({ [total]: 110, RestrictedCash: 10 }, { [total]: 120, RestrictedCash: 20 });
  assert.equal(corrected.cash, 100 * M, "a report's own locked part comes first");
});

test("dividends of a foreign company leave out what its subsidiaries pay to others", () => {
  const all = "DividendsPaidClassifiedAsFinancingActivities";
  const own = "DividendsPaidToEquityHoldersOfParentClassifiedAsFinancingActivities";
  assert.equal(real({ [all]: 1_259_560, [own]: 1_132_329 }, "ifrs-full").dividends, 1_132_329 * M, "Toyota");
  assert.equal(real({ [all]: 900 }, "ifrs-full").dividends, 900 * M);
});

test("sales: years that only an older report gives say that the company has counted its sales anew since", () => {
  // Becton Dickinson: its report for 2026 leaves out a part it sold, also in 2025 and 2024.
  const report = (year: number) => ({ accn: `0000010795-${year - 1999}-000001`, form: "10-K", fy: year, fp: "FY", filed: `${year}-11-25` });
  const year = (own: number, end: number, value: number) => ({
    start: `${end - 1}-10-01`, end: `${end}-09-30`, val: value * M, ...report(own)
  });
  const json: CompanyFactsJson = {
    cik: 10795,
    entityName: "Two Parts Inc.",
    facts: {
      "us-gaap": {
        Revenues: {
          units: {
            USD: [
              year(2024, 2022, 18_870), year(2024, 2023, 19_372), year(2024, 2024, 20_178),
              year(2025, 2023, 19_372), year(2025, 2024, 20_178), year(2025, 2025, 21_840),
              year(2026, 2024, 16_820), year(2026, 2025, 18_544), year(2026, 2026, 19_457)
            ]
          }
        }
      }
    }
  };
  assert.deepEqual(
    mapAnnualFacts(json).annual.map((row) => [row.fiscal_year, row.revenue! / M, row.recounted_since ?? 0]),
    [[2022, 18_870, 1], [2023, 19_372, 1], [2024, 16_820, 0], [2025, 18_544, 0], [2026, 19_457, 0]]
  );
});

test("a partnership's profit per unit is its profit per share", () => {
  const perUnit = "NetIncomeLossNetOfTaxPerOutstandingLimitedPartnershipUnitDiluted";
  assert.equal(real({ Revenues: 1, NetIncomeLoss: 4807, [perUnit]: 1.28 }).eps_diluted, 1.28);
});

test("a report that repeats the profit of another year for this one is not a correction", () => {
  // Burlington: three reports give 408.8 million for 2021, the fourth repeats the 230.1 million of 2022.
  const profits: Array<[number, number, number]> = [
    // year of the figure, year of the report, value
    [2021, 2021, 408_839_000],
    [2021, 2022, 408_839_000],
    [2022, 2022, 230_123_000],
    [2022, 2023, 230_123_000],
    [2023, 2023, 339_649_000],
    [2021, 2024, 230_123_000],
    [2022, 2024, 230_123_000],
    [2023, 2024, 339_649_000],
    [2024, 2024, 503_639_000]
  ];
  const facts = (rows: Array<[number, number, number]>) => ({
    USD: rows.map(([year, report, val]) => ({
      start: `${year}-01-01`,
      end: `${year}-12-31`,
      val,
      accn: `0000000001-${report}`,
      fy: report,
      fp: "FY",
      form: "10-K",
      filed: `${report + 1}-03-01`
    }))
  });
  const read = (rows: Array<[number, number, number]>) =>
    mapAnnualFacts({ cik: 1, entityName: "Burlington", facts: { "us-gaap": { NetIncomeLoss: { units: facts(rows) } } } })
      .annual.map((row) => row.net_income);
  assert.deepEqual(read(profits), [408_839_000, 230_123_000, 339_649_000, 503_639_000]);
  // A real correction, and a zero that is no better answer (Leidos), keep the newest report's value.
  const swap = (from: number, to: number) =>
    profits.map(([y, r, v]): [number, number, number] => [y, r, v === from ? to : v]);
  assert.equal(
    read(profits.map(([y, r, v]) => [y, r, y === 2021 && r === 2024 ? 400_000_000 : v]))[0],
    400_000_000
  );
  assert.equal(read(swap(408_839_000, 0))[0], 230_123_000);
});

test("the cover of a report counts shares given out after the year ended: the count of the last day is used", () => {
  // Skyworks took over Qorvo three days after its year.
  assert.equal(isCountedLate(234.9, 149.1, 151), true);
  assert.equal(isCountedLate(149.9, 149.1, 151), false);
  // One class of two on the balance sheet, shares bought back counted in, and a company listed after its year ended.
  assert.equal(isCountedLate(840, 424.4, 866.3), false);
  assert.equal(isCountedLate(763.8, 891.4, 765.6), false);
  assert.equal(isCountedLate(37.3, 0.75, 0.75), false);
  assert.equal(isCountedLate(234.9, 149.1, undefined), false);

  const counts = (years: Array<[cover: number, lastDay: number]>) => {
    const reports = years.map(([cover, lastDay], i) => ({ cover, lastDay, year: 2020 + i }));
    const of = (year: number) => ({ accn: `0000000001-${year}`, fy: year, fp: "FY", form: "10-K", filed: `${year + 1}-02-20` });
    const flow = (year: number) => ({ start: `${year}-01-01`, end: `${year}-12-31`, ...of(year) });
    return mapAnnualFacts({
      cik: 1,
      entityName: "Counts",
      facts: {
        "us-gaap": {
          NetIncomeLoss: { units: { USD: reports.map((r) => ({ ...flow(r.year), val: 500 * M })) } },
          WeightedAverageNumberOfDilutedSharesOutstanding: {
            units: { shares: reports.map((r) => ({ ...flow(r.year), val: r.lastDay * M })) }
          },
          CommonStockSharesOutstanding: {
            units: { shares: reports.map((r) => ({ end: `${r.year}-12-31`, ...of(r.year), val: r.lastDay * M })) }
          }
        },
        dei: {
          EntityCommonStockSharesOutstanding: {
            units: { shares: reports.map((r) => ({ end: `${r.year + 1}-02-10`, ...of(r.year), val: r.cover * M })) }
          }
        }
      }
    }).annual.map((row) => row.shares_outstanding! / M);
  };
  assert.deepEqual(counts([[150, 150], [149, 149], [235, 149]]), [150, 149, 149]);
  // Year after year, and then no more: no takeover, but another way to count. All stay on the cover (Piper Sandler).
  assert.deepEqual(counts([[15.2, 12.4], [15.2, 12.9], [14.6, 13], [18.2, 17.8]]), [15.2, 15.2, 14.6, 18.2]);
});

// The company's own profit where others own units of its partnership.
const said = (given: Record<string, number>) => (name: string) => given[name];

test("the part of the unit holders is taken off where the report confirms it", () => {
  // American Homes 4 Rent, 2025: all 513, others 60, preferred dividends 14, common 439.
  const homes = {
    IncomeLossAttributableToNoncontrollingInterest: 60.418 * M,
    PreferredStockDividendsIncomeStatementImpact: 13.944 * M,
    NetIncomeLossAvailableToCommonStockholdersBasic: 439.03 * M
  };
  assert.equal(partOfOthers(513.392 * M, "ProfitLoss", said(homes)), 60.418 * M);
  // Equity LifeStyle gives all of the profit under both names.
  const parks = {
    ProfitLoss: 402.061 * M,
    NoncontrollingInterestInNetIncomeLossOperatingPartnershipsRedeemable: 15.553 * M,
    RedeemablePreferredStockDividends: 0.016 * M,
    NetIncomeLossAvailableToCommonStockholdersBasic: 386.492 * M
  };
  assert.equal(partOfOthers(402.061 * M, "NetIncomeLoss", said(parks)), 15.553 * M);
});

test("it is not taken off where the amounts do not add up, or the profit is already the company's own", () => {
  // CubeSmart, 2024: one part alone comes close (0.4%), both together are it.
  const cube = {
    NoncontrollingInterestInNetIncomeLossOperatingPartnershipsRedeemable: 2.159 * M,
    NoncontrollingInterestInNetIncomeLossOtherNoncontrollingInterestsRedeemable: -1.454 * M,
    NetIncomeLossAvailableToCommonStockholdersBasic: 391.18 * M
  };
  assert.ok(Math.abs(partOfOthers(391.885 * M, "ProfitLoss", said(cube)) - 0.705 * M) < 1);
  assert.equal(
    partOfOthers(391.885 * M, "ProfitLoss", said({ ...cube, NetIncomeLossAvailableToCommonStockholdersBasic: 390 * M })),
    0
  );
  // The difference to the common shares is something else.
  const other = {
    IncomeLossAttributableToNoncontrollingInterest: 60 * M,
    NetIncomeLossAvailableToCommonStockholdersBasic: 500 * M
  };
  assert.equal(partOfOthers(513 * M, "ProfitLoss", said(other)), 0);
  // The net income is less than all of the profit: the part of others is out of it already.
  const own = {
    ProfitLoss: 540 * M,
    NoncontrollingInterestInNetIncomeLossOperatingPartnershipsRedeemable: 7 * M,
    NetIncomeLossAvailableToCommonStockholdersBasic: 513 * M
  };
  assert.equal(partOfOthers(527 * M, "NetIncomeLoss", said(own)), 0);
  // A bank with preferred dividends only: its net income is its own.
  const bank = { ProfitLoss: 100 * M, DividendsPreferredStock: 5 * M, NetIncomeLossAvailableToCommonStockholdersBasic: 95 * M };
  assert.equal(partOfOthers(100 * M, "NetIncomeLoss", said(bank)), 0);
});

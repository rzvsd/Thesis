// A Pulse built from official numbers only, as the daily job sends it in live mode (jobs/data/market_tape.py).
import type { MarketPulseReport, MarketTapePack } from "./contracts.ts";
import { type BuildMarketPulseOptions, buildMarketPulseReport } from "./report_builder.ts";

type Row = [value: number, previous: number, period: string];

const SOURCES = {
  DGS10: ["Treasury 10Y", "rates", "percent", "treasury", "U.S. Treasury 10Y yield"],
  DGS2: ["Treasury 2Y", "rates", "percent", "treasury", "U.S. Treasury 2Y yield"],
  DTWEXBGS: ["Nominal Broad Dollar Index", "currency", "index", "federal_reserve", "Federal Reserve Board"],
  OFRFSI: ["Financial stress index", "stress", "index", "ofr", "Office of Financial Research"],
} as const;

export type Rows = Partial<Record<keyof typeof SOURCES, Row>>;

export const ROWS: Required<Rows> = {
  DGS10: [5.02, 5.02, "2026-12-22"],
  DGS2: [4.85, 4.86, "2026-12-22"],
  DTWEXBGS: [121.45, 121.1, "2026-12-18"],
  OFRFSI: [-1.29, -1.32, "2026-12-21"],
};

export function officialTape(rows: Rows): MarketTapePack {
  const moves = Object.entries(rows).map(([id, [value, previous, period]]) => {
    const [label, family, unit, source_family, source_name] = SOURCES[id as keyof typeof SOURCES];
    const change = Number((value - previous).toFixed(4));
    return {
      instrument_id: id,
      label,
      family,
      period,
      value,
      previous_value: previous,
      daily_change: change,
      ...(family === "stress" ? {} : { daily_change_pct: (change / previous) * 100 }),
      unit,
      direction: change > 0 ? "up" : change < 0 ? "down" : "flat",
      retrieval: {
        source: {
          source_id: id,
          source_family,
          source_name,
          source_url: `https://example.gov/${id}`,
          agency: "x",
        },
        retrieved_at: "2026-12-23T12:00:00.000Z",
        retrieval_status: "fresh",
      },
      missing_fields: [],
    };
  });
  return {
    as_of: "2026-12-23",
    coverage_state: "full",
    summary:
      "The 10-year US government yield is 5.02%, unchanged; the 2-year is 4.85%, down 0.01 points. The dollar rose.",
    indices: [],
    cross_asset: moves,
    retrievals: moves.map((move) => move.retrieval),
    omissions: [{
      omission_id: "prices-without-licence",
      family: "registry",
      reason_code: "source_unavailable",
      reason_text: "Share indices are left out, because Thesis has no licence to show them.",
      blocking: false,
    }],
  } as unknown as MarketTapePack;
}

const FUNDS = {
  SPY: ["SPY, 500 large US companies", "core_index"],
  QQQ: ["QQQ, mostly technology", "core_index"],
  GLD: ["GLD, gold", "commodity"],
  USO: ["USO, oil", "commodity"],
  XLE: ["XLE, energy", "sector"],
  XLU: ["XLU, utilities", "sector"],
} as const;

/** The tape above with IEX's fund prices added, as jobs/data/fund_tape.py does it. */
export function fundTape(funds: Partial<Record<keyof typeof FUNDS, Row>>, rows: Rows = ROWS): MarketTapePack {
  const tape = officialTape(rows);
  const moves = Object.entries(funds).map(([id, [value, previous, period]]) => {
    const [label, family] = FUNDS[id as keyof typeof FUNDS];
    const change = Number((value - previous).toFixed(4));
    return {
      ...tape.cross_asset[0],
      instrument_id: id,
      label,
      family,
      period,
      value,
      previous_value: previous,
      daily_change: change,
      daily_change_pct: (change / previous) * 100,
      unit: "usd",
      direction: change > 0 ? "up" : change < 0 ? "down" : "flat",
      retrieval: {
        source: {
          source_id: "IEX_HIST",
          source_family: "iex",
          source_name: "Data provided for free by IEX",
          source_url: "https://www.iex.io/legal/hist-data-terms",
          agency: "Investors Exchange (IEX)",
        },
        retrieved_at: "2026-12-23T12:00:00.000Z",
        retrieval_status: "fresh",
      },
    };
  }) as MarketTapePack["indices"];
  const of = (family: string) => moves.filter((move) => move.family === family);
  return {
    ...tape,
    summary: "SPY, a fund of 500 large US companies, moved on 22 December. " +
      "Of the 11 sector funds, energy (XLE) did best and utilities (XLU) did worst. " + tape.summary,
    indices: of("core_index"),
    cross_asset: [...tape.cross_asset, ...of("commodity")],
    retrievals: [...tape.retrievals, ...moves.map((move) => move.retrieval!)],
    sector_leadership: {
      basket_id: "sector_funds",
      leaders: of("sector").slice(0, 1),
      laggards: of("sector").slice(1),
      notable: false,
    },
  };
}

/** The made-up tape of the test mode, which names FRED. */
export function testTape(): MarketTapePack {
  const tape = structuredClone(officialTape(ROWS));
  const spx = {
    ...tape.cross_asset[0],
    instrument_id: "SP500",
    label: "S&P 500",
    family: "core_index" as const,
  };
  spx.retrieval = { ...spx.retrieval, source: { ...spx.retrieval.source, source_family: "fred" } };
  return { ...tape, indices: [spx] };
}

const observation = (registry_id: string, value: number | undefined, unit: string, period: string) => ({
  registry_id,
  value,
  unit,
  period,
});

export const MACRO = {
  observations: [
    observation("TREASURY_DAILY_10Y", 5.02, "percent", "2026-12-22"),
    observation("TREASURY_DAILY_2Y", 4.85, "percent", "2026-12-22"),
    observation("BLS_CPI_U_ALL_ITEMS", 3.7, "percent_yoy", "2026-11"),
    observation("BLS_UNEMPLOYMENT_RATE", 4, "percent", "2026-11"),
    observation("UNEMPLOYMENT_RISE", -0.1, "percentage_points", "2026-11"),
    observation("MARKET_STRESS", -2.015, "index", "2026-12-21"),
    observation("DOLLAR_OVER_A_YEAR", undefined, "percent_yoy", "2026-12-18"),
  ],
};

export function filing(ticker: string, form: string, day: string, accession = "0001950047-26-012600") {
  return {
    ticker,
    canonical_events: [{
      id: `official-company-${ticker}-${accession}`,
      family: "filing_posted",
      subject_type: "ticker",
      subject_id: ticker,
      title: `${ticker} latest SEC filing`,
      occurred_at: `${day}T00:00:00.000Z`,
      retrieved_at: "2026-12-23T12:00:00.000Z",
      source_state: "official",
      metadata: { cik: "0000320193", accession_number: accession, latest_form: form },
    }],
  };
}

const ok = (data: unknown) => ({ ok: true, data });

export function officialIssue(
  input: {
    rows?: Rows;
    tape?: MarketTapePack;
    companies?: Record<string, unknown>;
    day?: string;
    previous?: MarketPulseReport;
  } & Partial<BuildMarketPulseOptions> = {},
): MarketPulseReport {
  const { rows, tape, companies, day = "2026-12-23", previous, ...rest } = input;
  const start = new Date(Date.parse(`${day}T11:30:00Z`) - 86_400_000).toISOString();
  const read = companies ?? { AAPL: filing("AAPL", "4", "2026-12-01") };
  return buildMarketPulseReport({
    cycleStart: start,
    cycleEnd: `${day}T14:10:00.000Z`,
    schemaVersion: "1.0.0",
    tickers: Object.keys(read),
    inputs: {
      market_tape: ok(tape ?? officialTape(rows ?? ROWS)),
      macro: ok(MACRO),
      companies: Object.fromEntries(Object.entries(read).map(([ticker, data]) => [ticker, ok(data)])),
      first_party: { AAPL: ok({ context_items: [] }) },
    },
    previousReport: previous,
    calendarFetchState: "data_unavailable",
    headlineItems: [],
    macroNewsFetchState: "complete",
    ...rest,
  });
}

// Which kind of market numbers a Pulse issue holds.
// Until 23 December 2026 the daily job ran on test numbers, so every stored issue before that is made up. Those tapes
// name FRED as their source, which the real tape never does. A real issue is never compared with a made-up one.
import type { MarketPulseReport, StructuralContextPack as Loose } from "../reports/types.ts";

type Tape = MarketPulseReport["market_tape"];

const familyOf = (entry: Loose): string => entry?.retrieval?.source?.source_family ?? "";

/** The made-up tape of the test mode. */
export function isTestTape(tape: Tape): boolean {
  const rows: Loose[] = [...(tape?.indices ?? []), ...(tape?.cross_asset ?? [])];
  return rows.some((row) => familyOf(row) === "fred");
}

/**
 * The tape read from official sources. It has no share indices, because Thesis has no licence to show them: only funds
 * that hold their shares, with prices from IEX (_lib/store/fund_prices.ts).
 */
export function isOfficialTape(tape: Tape): boolean {
  return Boolean(tape) && !isTestTape(tape) && (tape.indices ?? []).every(isFundRow);
}

/** A fund priced from IEX's free files. */
export function isFundRow(row: Loose): boolean {
  return familyOf(row) === "iex";
}

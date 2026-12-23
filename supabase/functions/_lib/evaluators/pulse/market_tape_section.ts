// Copied from apps/product-api/src/pulse/market-tape-section.ts (keep tested logic). Only imports changed.
import type { EvidenceItem, MarketTapePack, ReportSection } from "./contracts.ts";
import { isOfficialTape } from "../../pulse/official_tape.ts";
import { dayWords } from "./official_editorial.ts";

// A row of the official tape as a source quotes it: the level, how far it moved and the day it is from.
function officialExcerpt(entry: MarketTapePack["cross_asset"][number]): string {
  const [dollars, percent] = entry.unit === "usd" ? ["$", ""] : ["", entry.unit === "percent" ? "%" : ""];
  const step = (entry.family === "currency" || dollars) && typeof entry.daily_change_pct === "number"
    ? `${Math.abs(entry.daily_change_pct).toFixed(2)}%`
    : `${Math.abs(entry.daily_change ?? 0).toFixed(2)}${percent ? " points" : ""}`;
  const moved = entry.direction === "flat" ? "unchanged" : `${entry.direction} ${step}`;
  return `${entry.label}: ${dollars}${entry.value?.toFixed(2)}${percent}, ${moved} (${
    dayWords(entry.period)
  })`;
}

export function summarizeMarketTape(pack: MarketTapePack): string {
  if (isOfficialTape(pack)) return pack.summary;
  const omissionNote = pack.omissions[0]?.reason_text;
  const parts = [pack.summary];
  if (pack.sector_leadership) {
    const leaders = pack.sector_leadership.leaders.slice(0, 3).map((entry) => entry.label).join(", ");
    const laggards = pack.sector_leadership.laggards.slice(0, 3).map((entry) => entry.label).join(", ");
    if (leaders && laggards) {
      parts.push(`Sector leaders: ${leaders}. Sector laggards: ${laggards}.`);
    }
  }
  if (omissionNote) {
    parts.push(`Coverage note: ${omissionNote}`);
  }
  return parts.join(" ");
}

export function marketTapeEvidence(pack: MarketTapePack, generatedAt: string): EvidenceItem[] {
  const official = isOfficialTape(pack);
  const rows = [
    ...pack.indices,
    ...pack.cross_asset,
    ...(pack.sector_leadership?.leaders ?? []),
    ...(pack.sector_leadership?.laggards ?? []),
  ];
  return rows.slice(0, 10).map((entry) => ({
    evidence_id: crypto.randomUUID(),
    source_type: "financial_data",
    source_name: entry.retrieval?.source?.source_name ?? "market_tape",
    excerpt: official
      ? officialExcerpt(entry)
      : `${entry.label}: ${entry.daily_change_pct ?? entry.daily_change ?? "n/a"} ${entry.unit ?? ""}`.trim(),
    retrieved_at: entry.retrieval?.retrieved_at ?? generatedAt,
    ...(entry.retrieval?.source?.source_url ? { url: entry.retrieval.source.source_url } : {}),
  }));
}

export function marketTapeStatus(
  result: { ok: true; data: MarketTapePack } | { ok: false; errorMessage: string },
): ReportSection["status"] {
  if (!result.ok) {
    return "data_unavailable";
  }
  if (result.data.coverage_state === "full") {
    return "complete";
  }
  return "data_incomplete";
}

export function marketTapeNoMaterialChange(pack: MarketTapePack | undefined): boolean {
  if (!pack) {
    return false;
  }
  const coreIndices = pack.indices.filter((entry) => entry.family === "core_index");
  if (coreIndices.length === 0) {
    return false;
  }
  return coreIndices.every((entry) => Math.abs(entry.daily_change_pct ?? 0) < 0.35);
}

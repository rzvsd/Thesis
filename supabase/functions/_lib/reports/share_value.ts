// Deep Dives give no value per share (DECISIONS D37): the model behind it was wrong for most companies. Stored reports
// still hold the number of the time they were made, so it leaves here, before anybody reads a report.
const VALUE_PANELS = ["range_band", "valuation_bridge"];

export function withoutShareValue<T>(report: T): T {
  if (typeof report !== "object" || report === null) return report;
  const { valuation: _, ...rest } = report as Record<string, unknown>;
  if (Array.isArray(rest.visual_panels)) {
    rest.visual_panels = rest.visual_panels.filter((panel) => !VALUE_PANELS.includes(panel?.type));
  }
  return rest as T;
}

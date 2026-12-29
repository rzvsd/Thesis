// Deep Dives give no value per share (DECISIONS D37): the model behind it was wrong for most companies. Stored reports
// still hold the number of the time they were made, so it leaves here, before anybody reads a report.
const VALUE_PANELS = ["range_band", "valuation_bridge"];

// The older Deep Dives, written by AI, also argue from that value in a chapter of their own.
const withoutValueChapter = (part: unknown) => {
  if (typeof part !== "object" || part === null) return part;
  const rest = Object.fromEntries(Object.entries(part).filter(([name]) => !name.startsWith("valuation")));
  if (!Array.isArray(rest.sections)) return rest;
  const sections = rest.sections.filter((one) => !String(one?.section_id ?? "").startsWith("valuation"));
  return { ...rest, sections };
};

export function withoutShareValue<T>(report: T): T {
  if (typeof report !== "object" || report === null) return report;
  const { valuation: _, ...rest } = report as Record<string, unknown>;
  if (Array.isArray(rest.visual_panels)) {
    rest.visual_panels = rest.visual_panels.filter((panel) => !VALUE_PANELS.includes(panel?.type));
  }
  for (const part of ["due_diligence", "investment_memo"]) {
    if (part in rest) rest[part] = withoutValueChapter(rest[part]);
  }
  return rest as T;
}

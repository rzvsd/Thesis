// The PDF of an issue made of official numbers only (pulse/official_tape.ts). The sentences in plan_copy.ts are about
// share indices and the VIX, so here the PDF prints the words of the issue itself.
import { isFundRow, isOfficialTape } from "../../pulse/official_tape.ts";
import { IEX_TERMS_URL } from "../../store/fund_prices.ts";
import type { Loose, MarketPulseReport } from "../../reports/types.ts";
import type { PulseBriefPlan } from "./plan_types.ts";
import { joinCopy } from "./plan_util.ts";

const bodies = (items: Loose[] | undefined): string => (items ?? []).map((item) => item.body).join(" ");

export function isOfficialIssue(report: MarketPulseReport): boolean {
  return isOfficialTape(report.market_tape) && Boolean(report.editorial_issue);
}

export function officialPlan(report: MarketPulseReport, plan: PulseBriefPlan): PulseBriefPlan {
  const issue = report.editorial_issue;
  const changed: Loose[] = (issue.what_changed ?? []).filter((item: Loose) =>
    item.freshness_state !== "unchanged"
  );
  const big = changed.some((item) => item.importance === "high") || report.macro_news?.state === "shock";
  const noise = (issue.signal_vs_noise ?? []).find((item: Loose) => item.title === "Noise")?.body;
  const names = plan.fact_pack.user_names;
  return {
    fact_pack: {
      ...plan.fact_pack,
      mode: big ? "event" : "normal",
      omissions: [],
      official: {
        notes: [
          ...(issue.coverage_notes ?? []),
          // The app links the terms; on paper the address is written out.
          ...(report.market_tape.indices.some(isFundRow) ? [`IEX's terms: ${IEX_TERMS_URL}`] : []),
        ],
      },
    },
    copy: {
      the_read: issue.headline,
      morning_story: issue.lead,
      tape_color: "Markets",
      tape_narrative: report.market_tape.summary,
      what_changed_summary: bodies(issue.what_changed),
      one_thing: issue.why_it_matters?.[0]?.body ?? issue.dek,
      why_it_matters: bodies(issue.why_it_matters),
      smart_comment: joinCopy([issue.why_it_matters?.[1]?.body, noise]) ?? issue.dek,
      calendar_narrative:
        "Dates from the calendars of the Fed, the US statistics offices and the New York exchange.",
      headlines_narrative: "The titles as the source published them. The full text is on its site.",
      ...(names ? { names_narrative: "How the companies you follow moved, for context." } : {}),
      mood: "calm",
    },
  };
}

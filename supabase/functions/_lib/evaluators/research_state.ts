// POST /internal/research-state/refresh. Copied from apps/product-api/src/research-state.ts.
// Body: { as_of?, user_ids?, dry_run?, limit?, cursor? }. A user_ids list limits the run to those users
// (empty means nobody), as before. Paged by user.
// Retry safe: one row per (user, as_of) is upserted; a rerun keeps the row's state_id.
// A day on which nothing changed gets no row: readers take the newest row up to their day, and that one still says it all.
// Older days must stay readable, because every issue of Morning markets shows the state of its own day.
// Report bodies come through the report reader; while it is disabled each name with a Deep Dive gets the
// old "deep_dive_artifact_unavailable" omission and the summary falls back to the monitor snapshot.
import { appendAudit } from "./audit.ts";
import type { EvaluatorDeps } from "./deps.ts";
import { extractThesisStatement, isAnalysisReport } from "./journal.ts";
import { type EvalMeta, type EvalResult, ok } from "./result.ts";
import type {
  AnalysisReportLike,
  CalendarEventRecord,
  MarketPulseLike,
  ReportMeta,
  ThesisMonitorSnapshotRecord,
  UserResearchDailyDelta,
  UserResearchEvidenceRef,
  UserResearchHolding,
  UserResearchHoldingRecord,
  UserResearchNameState,
  UserResearchOmission,
  UserResearchState,
} from "./types.ts";
import {
  addDaysToIsoDate,
  createId,
  cursorValue,
  dateInTimeZone,
  isPlainRecord,
  nextCursor,
  normalizeDateInput,
  pageLimit,
  stringList,
} from "./util.ts";

export const researchStatePageSize = 100;

function reportEvidence(report: ReportMeta, ticker?: string): UserResearchEvidenceRef {
  return {
    kind: report.type === "market_pulse" ? "pulse" : "report",
    ref_id: report.id,
    label: report.type === "market_pulse" ? "Morning markets" : "Deep Dive",
    ticker,
    captured_at: report.createdAt,
  };
}

function monitorEvidence(s: ThesisMonitorSnapshotRecord): UserResearchEvidenceRef {
  return {
    kind: "monitor_snapshot",
    ref_id: `${s.userId}:${s.ticker}`,
    label: s.freshnessState,
    ticker: s.ticker,
    captured_at: s.updatedAt,
  };
}

function holdingView(h: UserResearchHoldingRecord): UserResearchHolding {
  return {
    ticker: h.ticker,
    ...(h.quantity !== undefined ? { quantity: h.quantity } : {}),
    ...(h.costBasis !== undefined ? { cost_basis: h.costBasis } : {}),
    ...(h.label ? { label: h.label } : {}),
    ...(h.notes ? { notes: h.notes } : {}),
    updated_at: h.updatedAt,
  };
}

function thesisSummary(
  report: AnalysisReportLike | undefined,
  snapshot: ThesisMonitorSnapshotRecord | undefined,
) {
  const statement = report ? extractThesisStatement(report) : undefined;
  if (statement) return statement;
  if (snapshot?.reason.trim()) return snapshot.reason.trim();
  return "No Deep Dive yet.";
}

function buildDelta(input: {
  ticker: string;
  previous?: UserResearchNameState;
  report?: ReportMeta;
  snapshot?: ThesisMonitorSnapshotRecord;
  calendarEvents: CalendarEventRecord[];
  newCanonicalEvents: number;
  pulse?: MarketPulseLike;
  omissions: UserResearchOmission[];
  evidenceRefs: UserResearchEvidenceRef[];
}): UserResearchDailyDelta {
  const d = (state: string, title: string, body: string) => ({
    state,
    title,
    body,
    evidence_refs: input.evidenceRefs,
  });
  const t = input.ticker;
  if (!input.report) {
    return d(
      "needs_deep_dive_refresh",
      "No Deep Dive yet",
      `${t} has no Deep Dive yet.`,
    );
  }
  if (!input.previous) {
    return d(
      "unchanged",
      "New on your list",
      `From now on you see here what changes at ${t}.`,
    );
  }
  if (
    input.snapshot && input.previous.freshness_state &&
    input.snapshot.freshnessState !== input.previous.freshness_state
  ) {
    return d(
      "thesis_freshness_changed",
      "How recent the Deep Dive is",
      `The ${t} Deep Dive is now ${freshnessWord(input.snapshot.freshnessState)}. It was ${
        freshnessWord(input.previous.freshness_state)
      }.`,
    );
  }
  if (input.calendarEvents.length > 0 || input.newCanonicalEvents > 0) {
    return input.calendarEvents.length > 0
      ? d("new_event", "Results are coming", `${t} shows its results in the next 7 days.`)
      : d("new_event", "Something new", `There is something new about ${t}.`);
  }
  if (input.pulse?.macro_news && input.pulse.macro_news.state !== "calm") {
    return d(
      "macro_context_changed",
      "News in the markets",
      `${t} has nothing new itself, but there is news in the markets.`,
    );
  }
  if (input.omissions.length !== input.previous.omissions.length) {
    return d(
      "coverage_changed",
      "Other facts than last time",
      `${t}: Thesis has other facts about it than last time.`,
    );
  }
  return d(
    "unchanged",
    "Nothing new",
    `${t} has nothing new since the last issue.`,
  );
}

async function readBody(deps: EvaluatorDeps, key: string): Promise<unknown> {
  if (!deps.reports.enabled) throw new Error("reader disabled");
  return await deps.reports.read(key);
}

async function latestReport(deps: EvaluatorDeps, reports: ReportMeta[], ticker: string) {
  const metadata = reports.find((r) => r.ticker?.trim().toUpperCase() === ticker);
  if (!metadata) {
    return {
      omission: {
        family: "deep_dive",
        code: "deep_dive_missing",
        ticker,
        reason: "No Deep Dive yet for this company.",
      } as UserResearchOmission,
    };
  }
  try {
    const report = await readBody(deps, metadata.artifactKey);
    if (isAnalysisReport(report) && report.type === "deep_dive") return { metadata, report };
    return {
      metadata,
      omission: {
        family: "deep_dive",
        code: "deep_dive_unreadable",
        ticker,
        reason: "The latest Deep Dive can’t be opened.",
      },
    };
  } catch {
    return {
      metadata,
      omission: {
        family: "deep_dive",
        code: "deep_dive_artifact_unavailable",
        ticker,
        reason: "The latest Deep Dive could not be loaded.",
      },
    };
  }
}

async function latestPulse(
  deps: EvaluatorDeps,
  asOf: string,
): Promise<{ metadata?: ReportMeta; report?: MarketPulseLike; omission?: UserResearchOmission }> {
  const metadata = await deps.store.getPulseReportByDate(asOf);
  if (!metadata) {
    return {
      omission: {
        family: "pulse",
        code: "pulse_missing",
        reason: "There is no Morning markets for that day.",
      },
    };
  }
  try {
    const report = await readBody(deps, metadata.artifactKey);
    if (isPlainRecord(report) && typeof report.report_id === "string" && "sections" in report) {
      return { metadata, report: report as unknown as MarketPulseLike };
    }
    return {
      metadata,
      omission: {
        family: "pulse",
        code: "pulse_unreadable",
        reason: "The latest Morning markets can’t be opened.",
      },
    };
  } catch {
    return {
      metadata,
      omission: {
        family: "pulse",
        code: "pulse_artifact_unavailable",
        reason: "The latest Morning markets could not be loaded.",
      },
    };
  }
}

// Whether two states say the same to a person. Ids, times and the issue of the day do not count.
function saysTheSame(a: UserResearchState, b: UserResearchState): boolean {
  const said = ({ watchlist_tickers, holdings, names, omissions }: UserResearchState) =>
    JSON.stringify(
      sorted({ watchlist_tickers, holdings, names, omissions }),
      (key, value) => key === "captured_at" || key === "latest_pulse_id" ? undefined : value,
    );
  return said(a) === said(b);
}

// jsonb gives the keys back in an order of its own.
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (!isPlainRecord(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]));
}

export async function refreshResearchState(
  deps: EvaluatorDeps,
  body: Record<string, unknown>,
  meta: EvalMeta,
): Promise<EvalResult> {
  const today = dateInTimeZone(deps.now(), deps.timeZone);
  const asOf = normalizeDateInput(body.as_of ?? today) ?? today;
  const dryRun = body.dry_run === true;
  const filter = Array.isArray(body.user_ids) ? new Set(stringList(body.user_ids)) : undefined;
  const limit = pageLimit(body.limit, researchStatePageSize);
  const page = await deps.store.listUsersWithResearchUniverse({
    afterUserId: cursorValue(body.cursor),
    limit,
  });
  const generatedAt = deps.now().toISOString();
  const pulse = await latestPulse(deps, asOf);
  const states: UserResearchState[] = [];
  let names = 0;
  let omissions = 0;
  let created = 0;
  let updated = 0;
  let unchanged = 0;

  for (const user of page) {
    if (filter && !filter.has(user.userId)) continue;
    const holdings = await deps.store.listUserResearchHoldings(user.userId);
    const holdingsByTicker = new Map(holdings.map((h) => [h.ticker, h]));
    const universe = [
      ...new Set([...user.watchlistTickers, ...user.holdingTickers].map((t) => t.trim().toUpperCase())),
    ].filter(Boolean).sort();
    if (universe.length === 0) continue;

    const prior = await deps.store.getLatestUserResearchState({
      userId: user.userId,
      asOf: addDaysToIsoDate(asOf, -1),
    });
    const reports = (await deps.store.listCurrentDeepDivesByUser(user.userId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const snapshots = new Map(
      (await deps.store.listThesisMonitorSnapshotsByUser(user.userId)).map((s) => [s.ticker, s]),
    );
    const priorNames = new Map((prior?.state.names ?? []).map((n) => [n.ticker, n]));
    const stateOmissions: UserResearchOmission[] = pulse.omission ? [pulse.omission] : [];
    const nameStates: UserResearchNameState[] = [];

    for (const ticker of universe) {
      const holding = holdingsByTicker.get(ticker);
      const snapshot = snapshots.get(ticker);
      const latest = await latestReport(deps, reports, ticker);
      const previous = priorNames.get(ticker);
      const calendarEvents = await deps.store.listCalendarEvents({
        tickers: [ticker],
        fromDate: asOf,
        toDate: addDaysToIsoDate(asOf, 7),
        eventType: "earnings",
      });
      const canonical =
        (await deps.store.listCanonicalEvents({ subjectType: "ticker", subjectId: ticker, limit: 25 }))
          .filter((e) => e.occurred_at.slice(0, 10) <= asOf);
      const priorIds = new Set(
        (previous?.evidence_refs ?? []).filter((r) => r.kind === "canonical_event").map((r) => r.ref_id),
      );
      const newCanonicalEvents = previous ? canonical.filter((e) => !priorIds.has(e.id)).length : 0;
      const tickerOmissions: UserResearchOmission[] = latest.omission ? [latest.omission] : [];
      if (!snapshot) {
        tickerOmissions.push({
          family: "monitor_snapshot",
          code: "monitor_snapshot_missing",
          ticker,
          reason: "There is no thesis check for this company yet.",
        });
      }
      const evidenceRefs: UserResearchEvidenceRef[] = [
        ...(latest.metadata ? [reportEvidence(latest.metadata, ticker)] : []),
        ...(snapshot ? [monitorEvidence(snapshot)] : []),
        ...(holding
          ? [{
            kind: "holding",
            ref_id: `${user.userId}:${ticker}`,
            label: holding.label ?? "Manual holding",
            ticker,
            captured_at: holding.updatedAt,
          }]
          : []),
        ...canonical.slice(0, 3).map((e) => ({
          kind: "canonical_event",
          ref_id: e.id,
          label: e.title,
          ticker,
          captured_at: e.retrieved_at,
        })),
      ];
      const delta = buildDelta({
        ticker,
        previous,
        report: latest.metadata,
        snapshot,
        calendarEvents,
        newCanonicalEvents,
        pulse: pulse.report,
        omissions: tickerOmissions,
        evidenceRefs,
      });
      const report = "report" in latest ? latest.report : undefined;
      nameStates.push({
        ticker,
        ...(report?.issuer?.name ? { company_name: report.issuer.name } : {}),
        in_watchlist: user.watchlistTickers.includes(ticker),
        ...(holding ? { holding: holdingView(holding) } : {}),
        ...(snapshot?.state ? { monitor_state: snapshot.state } : {}),
        ...(snapshot?.freshnessState ? { freshness_state: snapshot.freshnessState } : {}),
        ...(latest.metadata?.id ? { latest_report_id: latest.metadata.id } : {}),
        ...(report?.generated_at ? { latest_report_generated_at: report.generated_at } : {}),
        ...(pulse.metadata?.id ? { latest_pulse_id: pulse.metadata.id } : {}),
        daily_delta: delta,
        summary: thesisSummary(report, snapshot),
        what_changed: delta.body,
        why_it_matters: latest.metadata
          ? `${ticker} has a Deep Dive. It says what the story of the company depends on.`
          : `${ticker} has no Deep Dive yet, so Thesis can say little about it.`,
        what_to_watch: calendarEvents.length > 0
          ? `${ticker} shows its results in the next 7 days.`
          : `Thesis knows of no results day for ${ticker} in the next 7 days.`,
        evidence_refs: evidenceRefs,
        omissions: tickerOmissions,
      });
      stateOmissions.push(...tickerOmissions);
    }

    const existing = await deps.store.getLatestUserResearchState({ userId: user.userId, asOf });
    const sameDay = existing?.asOf === asOf ? existing : undefined;
    const state: UserResearchState = {
      state_id: sameDay?.stateId ?? createId(),
      user_id: user.userId,
      as_of: asOf,
      generated_at: generatedAt,
      ...(prior?.stateId ? { prior_state_id: prior.stateId } : {}),
      watchlist_tickers: [...user.watchlistTickers],
      holdings: holdings.map(holdingView),
      names: nameStates,
      omissions: stateOmissions,
      evidence_refs: pulse.metadata ? [reportEvidence(pulse.metadata)] : [],
    };
    names += nameStates.length;
    omissions += stateOmissions.length;
    if (!dryRun && !sameDay && prior && saysTheSame(prior.state, state)) unchanged += 1;
    else if (!dryRun) {
      await deps.store.upsertUserResearchState({
        stateId: state.state_id,
        userId: user.userId,
        asOf,
        generatedAt,
        state,
      });
      if (sameDay) updated += 1;
      else created += 1;
    }
    states.push(state);
  }

  const counts = { users: states.length, names, created, updated, unchanged, omissions, dry_run: dryRun };
  await appendAudit(deps.store, "research_state.refreshed", {
    request_id: meta.requestId,
    route: meta.route,
    as_of: asOf,
    ...counts,
  });
  return ok({
    status: "ok",
    as_of: asOf,
    ...counts,
    ...(dryRun ? { states } : {}),
    next_cursor: nextCursor(page.map((u) => u.userId), limit),
  });
}

/** Reader words for a thesis freshness state, as the app's Companies page says them (NamesCopy.freshnessWord). */
function freshnessWord(state: string | undefined | null): string {
  switch (state?.trim().toLowerCase()) {
    case "current":
    case "fresh":
      return "up to date";
    case "aging":
      return "getting old";
    case "stale":
      return "out of date";
    case "triggered":
      return "in need of a look";
    default:
      return state ?? "unknown";
  }
}

// The words of a Pulse issue that is made of official numbers only: US government yields, the dollar, the stress index
// and, when IEX's free prices are in it, a few funds (official_funds.ts). editorial_issue.ts reads share indices, sectors and the VIX, which such an issue does not have, so it would
// say things like "the tape is thin". Everything here comes from fixed rules: a number is news when it passes the
// line in NEWS, everything else is called normal daily movement.
import { CALENDAR, type CalendarRow } from "../../today/calendar_data.ts";
import { instantIn } from "../../today/calendar.ts";
import { isFundRow, isOfficialTape, isTestTape } from "../../pulse/official_tape.ts";
import { toEvidence } from "./common.ts";
import { isMarketWide, plainTitle } from "./market_headlines.ts";
import { fundNews, fundQuiet, fundSmallSteps, IEX_NOTE, isFundNews } from "./official_funds.ts";
import type {
  EvidenceItem,
  MacroStressInput,
  MacroStressSnapshot,
  MarketPulseCatalystItem,
  MarketPulseEditorialImportance,
  MarketPulseEditorialIssue,
  MarketPulseEditorialItem,
  MarketPulseHeadlineItem,
  MarketPulseReport,
  MarketPulseWatchItem,
  MarketTapePack,
} from "./contracts.ts";

type Move = MarketTapePack["cross_asset"][number];

/** From here a change counts as news: yields in points, the dollar in percent, the stress index in its own points. */
export const NEWS = { rates: 0.05, currency: 0.5, stress: 0.25 } as const;
const WATCH_DAYS = 14;
const MAX_DATES = 5;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const PLACES: Record<string, string> = { "Europe/Berlin": "Frankfurt" };

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** "22 December", or "November" for a month ("2026-11"). */
export function dayWords(iso: string | undefined): string {
  const [, month, day] = /^\d{4}-(\d{2})(?:-(\d{2}))?$/.exec(iso ?? "") ?? [];
  const name = MONTHS[Number(month) - 1];
  if (!name) return iso ?? "";
  return day ? `${Number(day)} ${name}` : name;
}

/** "Wed 30 December, 14:00 in New York". */
export function dateWords(row: CalendarRow): string {
  const date = row.end ?? row.date;
  const day = `${WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]} ${dayWords(date)}`;
  return row.time ? `${day}, ${row.time} in ${PLACES[row.zone ?? ""] ?? "New York"}` : day;
}

/** What happens on it. A closed market says why: "US market closed (Christmas Day)". */
function dateTitle(row: CalendarRow): string {
  const why = /^No trading in New York: ([^.]+)\./.exec(row.text)?.[1];
  return why ? `${row.title} (${why})` : row.title;
}

const isAhead = (row: CalendarRow, cycleEnd: string): boolean =>
  row.time
    ? Date.parse(instantIn(row.zone ?? "America/New_York", row.end ?? row.date, row.time)) >
      Date.parse(cycleEnd)
    : (row.end ?? row.date) >= cycleEnd.slice(0, 10);

/** The economy and market dates that are still to come when the issue is made. */
export function datesAhead(cycleEnd: string, days = WATCH_DAYS): CalendarRow[] {
  const from = cycleEnd.slice(0, 10);
  const until = new Date(Date.parse(`${from}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  return CALENDAR
    .filter((row) => row.kind !== "world" && row.date <= until && isAhead(row, cycleEnd))
    .slice(0, MAX_DATES);
}

/** A reading in words: "5.02%", "up 3.7% over 12 months", "$61.20 a barrel". */
export function readingWords(value: number, unit: string | undefined): string {
  switch (unit?.trim()) {
    case "percent":
      return `${value}%`;
    case "percent_yoy":
      return value < 0 ? `down ${Math.abs(value)}% over 12 months` : `up ${value}% over 12 months`;
    case "annualized_percent":
      return `${value}% a year`;
    case "usd_per_barrel":
      return `$${value.toFixed(2)} a barrel`;
    default:
      return unit?.trim() ? `${value} ${unit.trim()}` : `${value}`;
  }
}

/** One line for every official reading that came in. The dollar and market stress have their own rows in the issue. */
export function macroReadingLines(inputs: MacroStressInput[]): string {
  return inputs
    .filter((input) =>
      typeof input.value === "number" && input.category !== "stress" && input.category !== "dollar" &&
      input.registry_id !== "UNEMPLOYMENT_RISE"
    )
    .map((input) => {
      const period = input.period?.trim() ? ` (${input.period.trim()})` : "";
      return `${input.label}: ${readingWords(input.value as number, input.unit)}${period}.`;
    })
    .join(" ");
}

export interface Change {
  move: Move;
  /** Since the last issue, or since the day before when there is no issue to compare with. */
  by: number;
  /** In percent of the level before; the dollar and the funds are read this way. */
  percent: number;
  before: number;
}

const inFamily = (tape: MarketTapePack | undefined, family: Move["family"]): Move[] =>
  (tape?.cross_asset ?? []).filter((move) => move.family === family);

const rowsOf = (tape: MarketTapePack | undefined): Move[] => [
  ...(tape?.indices ?? []),
  ...(tape?.cross_asset ?? []),
];

/** The numbers that are newer than in the last issue, each with how far it moved. */
function changesOf(tape: MarketTapePack, previous: MarketTapePack | undefined): Change[] {
  const old = new Map(rowsOf(previous).map((move) => [move.instrument_id, move]));
  return rowsOf(tape).flatMap((move): Change[] => {
    if (typeof move.value !== "number") return [];
    const last = old.get(move.instrument_id);
    if (last && last.period >= move.period) return [];
    const before = typeof last?.value === "number" ? last.value : move.previous_value;
    if (typeof before !== "number") return [];
    const by = round(move.value - before, 4);
    return [{ move, by, before, percent: before === 0 ? 0 : (by / before) * 100 }];
  });
}

const verb = (by: number) => by > 0 ? "rose" : "fell";
const yieldName = (move: Move) => /10/.test(move.label) ? "10-year" : "2-year";
const yieldStep = ({ move, by }: Change) =>
  `the ${yieldName(move)} by ${Math.abs(by).toFixed(2)} points to ${move.value?.toFixed(2)}%`;

function isNews(change: Change): boolean {
  const { move, by, percent, before } = change;
  if (isFundRow(move)) return isFundNews(change);
  if (move.family === "rates") return Math.abs(by) >= NEWS.rates - 1e-9;
  if (move.family === "currency") return Math.abs(percent) >= NEWS.currency;
  if (move.family !== "stress") return false;
  return Math.abs(by) >= NEWS.stress || Math.sign(before) !== Math.sign(move.value ?? 0);
}

export interface NewsItem {
  headline: string;
  body: string;
  title: string;
  kind: MarketPulseEditorialItem["kind"];
  importance: MarketPulseEditorialImportance;
  ids: string[];
}

function newsItems(news: Change[]): NewsItem[] {
  const items: NewsItem[] = [];
  const yields = news.filter((change) => change.move.family === "rates");
  if (yields.length === 1) {
    const { move, by } = yields[0];
    const name = `The ${yieldName(move)} US government yield ${verb(by)}`;
    items.push({
      kind: "market_tape",
      title: "US government yields",
      headline: `${name} to ${move.value?.toFixed(2)}%`,
      body: `${name} ${Math.abs(by).toFixed(2)} points to ${move.value?.toFixed(2)}%.`,
      importance: "high",
      ids: [move.instrument_id],
    });
  } else if (yields.length > 1) {
    const same = yields.every((change) => Math.sign(change.by) === Math.sign(yields[0].by));
    items.push({
      kind: "market_tape",
      title: "US government yields",
      headline: same ? `US government yields ${verb(yields[0].by)}` : "US government yields moved apart",
      body: same
        ? `US government yields ${verb(yields[0].by)}: ${yields.map(yieldStep).join(", ")}.`
        : `US government yields moved apart: ${
          yields.map((change) =>
            `the ${yieldName(change.move)} ${verb(change.by)} ${Math.abs(change.by).toFixed(2)} points to ${
              change.move.value?.toFixed(2)
            }%`
          ).join(", ")
        }.`,
      importance: "high",
      ids: yields.map((change) => change.move.instrument_id),
    });
  }
  for (const change of news) {
    if (change.move.family === "currency") {
      items.push({
        kind: "market_tape",
        title: "The dollar",
        headline: `The dollar ${verb(change.by)} ${Math.abs(change.percent).toFixed(1)}%`,
        body: `The dollar ${verb(change.by)} ${
          Math.abs(change.percent).toFixed(1)
        }% against the currencies the US trades with most.`,
        importance: "medium",
        ids: [change.move.instrument_id],
      });
    }
    if (change.move.family === "stress") {
      const value = change.move.value ?? 0;
      const crossed = Math.sign(change.before) !== Math.sign(value);
      const what = crossed
        ? `Stress in financial markets is now ${value > 0 ? "above" : "below"} normal`
        : `Stress in financial markets ${verb(change.by)}`;
      items.push({
        kind: "market_tape",
        title: "Market stress",
        headline: what,
        body: `${what}: the index went from ${change.before.toFixed(2)} to ${
          value.toFixed(2)
        }, and 0 is normal.`,
        importance: crossed || Math.abs(change.by) >= 2 * NEWS.stress ? "high" : "medium",
        ids: [change.move.instrument_id],
      });
    }
  }
  return items;
}

/** "yields, the dollar and market stress" */
function listWords(words: string[]): string {
  return words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** "the 2-year yield 0.01 points, the dollar 0.1%" */
function smallSteps(small: Change[]): string {
  return small.map(({ move, by, percent }) =>
    move.family === "rates"
      ? `the ${yieldName(move)} yield ${Math.abs(by).toFixed(2)} points`
      : move.family === "currency"
      ? `the dollar ${Math.abs(percent).toFixed(1)}%`
      : `the stress index ${Math.abs(by).toFixed(2)}`
  ).join(", ");
}

const PRESSURE_FROM = "yields, prices, jobs, market stress and the dollar";
const PRESSURE: Record<string, string> = { elevated: "high", mixed: "normal", stable: "low" };

function economyWords(macro: MacroStressSnapshot): string {
  const value = (id: string) => macro.inputs.find((input) => input.registry_id === id)?.value;
  const prices = value("BLS_CPI_U_ALL_ITEMS");
  const jobs = value("BLS_UNEMPLOYMENT_RATE");
  const yoy = macro.inputs.some((input) =>
    input.registry_id === "BLS_CPI_U_ALL_ITEMS" && input.unit === "percent_yoy"
  );
  const facts = [
    prices !== undefined && yoy ? `prices are ${readingWords(prices, "percent_yoy")}` : undefined,
    jobs !== undefined ? `${jobs.toFixed(1)}% of workers are without a job` : undefined,
  ].filter((fact) => fact !== undefined);
  const level = PRESSURE[macro.state];
  const reading = level
    ? `Thesis reads the pressure from ${PRESSURE_FROM} as ${level}.`
    : "Too few numbers came in to say how much pressure the economy puts on companies.";
  return facts.length > 0 ? `In the US, ${facts.join(" and ")}. ${reading}` : reading;
}

export interface OfficialEditorialInput {
  reportId: string;
  cycleEnd: string;
  marketTape: MarketTapePack;
  previousReport: MarketPulseReport | undefined;
  macroStress: MacroStressSnapshot;
  headlineItems: MarketPulseHeadlineItem[] | undefined;
  tapeEvidence: EvidenceItem[];
  macroEvidence: EvidenceItem[];
}

export function buildOfficialEditorial(input: OfficialEditorialInput): MarketPulseEditorialIssue {
  const { marketTape: tape, macroStress: macro } = input;
  // An issue with test numbers, or with no numbers at all, is nothing to compare with.
  const previous = isOfficialTape(input.previousReport?.market_tape) ? input.previousReport : undefined;
  const changes = changesOf(tape, previous?.market_tape);
  const funds = changes.filter((change) => isFundRow(change.move));
  const official = changes.filter((change) => !isFundRow(change.move));
  const { shares, goods } = fundNews(funds);
  const news = [...shares, ...newsItems(official.filter(isNews)), ...goods];
  const small = official.filter((change) => !isNews(change) && Math.abs(change.by) > 0);
  const evidenceOf = (ids: string[]) => {
    const labels = rowsOf(tape).filter((move) => ids.includes(move.instrument_id)).map((move) => move.label);
    return input.tapeEvidence.filter((item) => labels.some((label) => item.excerpt.startsWith(`${label}: `)));
  };

  // An issue from before the five parts (D32) measured something else: the difference to it is ours, not the economy's.
  const comparable = previous?.macro_stress.inputs.some((i) => typeof i.points === "number");
  const before = previous && comparable ? PRESSURE[previous.macro_stress.state] : undefined;
  const now = PRESSURE[macro.state];
  if (before && now && before !== now) {
    news.push({
      kind: "macro",
      title: "The economy",
      headline: `Pressure from the economy is now ${now}`,
      body: `Pressure from ${PRESSURE_FROM} went from ${before} to ${now}.`,
      importance: "high",
      ids: [],
    });
  }

  const what: MarketPulseEditorialItem[] = news.map((item) => ({
    kind: item.kind,
    title: item.title,
    body: item.body,
    freshness_state: "updated",
    importance: item.importance,
    evidence: item.kind === "macro" ? input.macroEvidence : evidenceOf(item.ids),
  }));
  // A company's own filing or news for everybody; court cases and speeches stay out.
  const report = (input.headlineItems ?? []).find((item) =>
    item.source_name === "SEC EDGAR" || isMarketWide(item)
  );
  if (report) {
    // Our own SEC headlines already say who published what: "Apple Inc. published its quarterly report (10-Q)".
    const headline = plainTitle(report.headline);
    what.push({
      kind: "context",
      title: "New from official sources",
      body: report.source_name === "SEC EDGAR"
        ? `${headline}.`
        : `${report.source_name} published: ${headline}.`,
      freshness_state: "new",
      importance: "medium",
      evidence: report.evidence,
    });
  }

  const subjects = listWords([
    ...(inFamily(tape, "rates").length > 0 ? ["yields"] : []),
    ...(inFamily(tape, "currency").length > 0 ? ["the dollar"] : []),
    ...(inFamily(tape, "stress").length > 0 ? ["market stress"] : []),
  ]);
  const quietFunds = fundQuiet(funds);
  const quietHeadline = quietFunds
    ? `A normal day for US shares${subjects && ` and a quiet one for ${subjects}`}`
    : subjects === ""
    ? "The market numbers are missing today"
    : changes.length === 0
    ? "No new market numbers since the last issue"
    : `A quiet day for ${subjects}`;
  const quietOfficial = subjects === ""
    ? "The official market numbers could not be read for this issue."
    : official.length === 0
    ? `No new numbers for ${subjects} came out since the last issue.`
    : `${subjects[0].toUpperCase()}${subjects.slice(1)} barely moved.`;
  const quiet = [quietFunds, quietOfficial].filter(Boolean).join(" ");
  if (news.length === 0) {
    what.unshift({
      kind: "market_tape",
      title: "Quiet numbers",
      body: quiet,
      freshness_state: "unchanged",
      importance: "low",
      evidence: input.tapeEvidence,
    });
  }
  if (!previous) {
    what.unshift({
      kind: "market_tape",
      title: "Nothing to compare with yet",
      body: isTestTape(input.previousReport?.market_tape)
        ? "This is the first issue made of real numbers only. The next one will say what changed since this one."
        : "There is no earlier issue to compare with. The next one will say what changed since this one.",
      freshness_state: "baseline",
      importance: "medium",
      evidence: input.tapeEvidence,
    });
  }

  const ten = inFamily(tape, "rates").find((move) => yieldName(move) === "10-year")?.value;
  const why: MarketPulseEditorialItem[] = [
    {
      kind: "market_tape",
      title: "Yields and companies",
      body:
        `The 10-year yield sets the price of long loans${
          ten === undefined ? "" : `, and it is ${ten.toFixed(2)}% now`
        }. ` +
        "When it goes up, companies pay more to borrow and investors pay less for profits that are years away. " +
        "Young, fast-growing companies feel that first.",
      freshness_state: "unchanged",
      importance: "high",
      evidence: input.tapeEvidence,
    },
    {
      kind: "macro",
      title: "The economy",
      body: economyWords(macro),
      freshness_state: before && before !== now ? "updated" : "unchanged",
      importance: "medium",
      evidence: input.macroEvidence,
    },
  ];

  const ahead = datesAhead(input.cycleEnd);
  const watch: MarketPulseWatchItem[] = ahead.map((row) => ({
    kind: "calendar",
    title: dateTitle(row),
    body: `${dateWords(row)}. ${row.text}`,
    watch_date: row.end ?? row.date,
    freshness_state: "new",
    importance: row.weight >= 0.6 ? "high" : "medium",
    evidence: [],
  }));

  const signal = news.length > 0 ? news.map((item) => item.body).join(" ") : quiet;
  const noise = [
    small.length > 0
      ? `Small steps are normal and say little on their own: ${smallSteps(small)}.`
      : "One day is not a trend. The next issues will show if these numbers keep going the same way.",
    fundSmallSteps(funds.filter((change) => !isNews(change))),
  ].filter(Boolean).join(" ");

  const headline = news[0]?.headline ?? quietHeadline;
  const lead = [
    ...what.map((item) => item.body),
    ahead[0] ? `Next on the calendar: ${dateTitle(ahead[0])}, ${dateWords(ahead[0])}.` : undefined,
  ].filter((line) => line !== undefined).join(" ");

  return {
    issue_id: `pulse-editorial-${input.reportId}`,
    headline,
    dek: firstSentence(tape.summary),
    lead,
    ...(previous ? { prior_cycle_end: previous.cycle_end } : {}),
    freshness_state: !previous ? "baseline" : news.length > 0 || report ? "updated" : "unchanged",
    in_this_issue: [
      "Markets",
      "What changed",
      ...(ahead.length > 0 ? ["What to watch"] : []),
      "Signal and noise",
    ],
    what_changed: what,
    why_it_matters: why,
    what_to_watch: watch,
    signal_vs_noise: [
      {
        kind: "market_tape",
        title: "Signal",
        body: signal,
        freshness_state: news.length > 0 ? "updated" : "unchanged",
        importance: "high",
        evidence: input.tapeEvidence,
      },
      {
        kind: "context",
        title: "Noise",
        body: noise,
        freshness_state: "unchanged",
        importance: "medium",
        evidence: input.tapeEvidence,
      },
    ],
    coverage_notes: officialCoverage(tape),
    evidence: [...input.tapeEvidence, ...input.macroEvidence].slice(0, 10),
  };
}

/** The first sentence; a point inside a number ("5.02%") does not end it. */
function firstSentence(text: string): string {
  return /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
}

/** What the issue does without: the prices Thesis may not show, then what could not be read today. */
export function officialCoverage(tape: MarketTapePack): string[] {
  const missing = tape.omissions.filter((entry) => entry.reason_code === "not_reported");
  const licence = tape.omissions.find((entry) => entry.omission_id === "prices-without-licence");
  return [
    ...[...(licence ? [licence] : []), ...missing].map((entry) => entry.reason_text).slice(0, 6),
    ...(rowsOf(tape).some(isFundRow) ? [IEX_NOTE] : []),
  ];
}

/** The app reads a numbered list as rows, one for each date. */
export function watchLines(cycleEnd: string): string | undefined {
  const lines = datesAhead(cycleEnd).map((row) => `${dateWords(row)}: ${dateTitle(row)}.`);
  if (lines.length === 0) return undefined;
  return lines.length === 1 ? lines[0] : lines.map((line, index) => `${index + 1}. ${line}`).join(" ");
}

/** The dates of the next week, for the PDF. Only a big date on the day itself makes the issue an "event" issue. */
export function officialCatalysts(cycleEnd: string, generatedAt: string): MarketPulseCatalystItem[] {
  return datesAhead(cycleEnd, 7).map((row) => ({
    time_label: `${WEEKDAYS[new Date(`${row.end ?? row.date}T12:00:00Z`).getUTCDay()]} ${
      dayWords(row.end ?? row.date).replace(/^(\d+ \w{3})\w*$/, "$1")
    }${row.time ? `, ${row.time}` : ""}`,
    title: dateTitle(row),
    category: row.kind === "market" ? "market" : /^fed/.test(row.id) ? "fed" : "macro",
    impact: row.weight < 0.6 ? "low" : (row.end ?? row.date) === cycleEnd.slice(0, 10) ? "high" : "medium",
    evidence: [
      toEvidence("macro_data", "Official calendars", `${dateTitle(row)}, ${dateWords(row)}`, generatedAt),
    ],
  }));
}

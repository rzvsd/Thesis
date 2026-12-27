// What a company told the SEC in between its reports (Form 8-K), after a day. Only the kinds that change something for an
// owner, in plain words. An ended contract (1.02) is left out: mostly it is an old loan that a new one replaced.
//  The form says what kind of news it was, never how bad: that is in the linked page.

export interface CompanyEvent {
  on: string;
  title: string;
  url: string;
  // How many of the same kind, the newest is linked.
  times: number;
}

export interface Events {
  list: CompanyEvent[];
  // The list of filings does not reach back to the purchase: it holds only news since this day.
  since: string | null;
}

// Item numbers of Form 8-K, the ones that matter most first.
const KINDS: Array<[item: string, title: string]> = [
  ["1.03", "It went to a bankruptcy court"],
  ["4.02", "It said that older accounts can no longer be relied on"],
  ["3.01", "It got a warning from its stock exchange, or moved to another one"],
  ["2.04", "A debt came due earlier, or grew"],
  ["2.06", "It wrote down the value of something it owns"],
  ["2.05", "It started a plan that costs money now, such as closing places or cutting jobs"],
  ["1.05", "It reported a cyber attack"],
  ["5.01", "Somebody else took control of it"],
  ["4.01", "It changed the firm that checks its accounts"],
  ["2.01", "It finished buying or selling a part of a business"],
  ["5.02", "News about its directors or top managers"],
];
const MAX_EVENTS = 8;

export function eventsSince(submissions: unknown, cik10: string, day: string): Events {
  const recent =
    (submissions as { filings?: { recent?: Record<string, unknown[]>; files?: unknown[] } } | null)
      ?.filings;
  const rows = recent?.recent ?? {};
  const text = (name: string, i: number) => typeof rows[name]?.[i] === "string" ? String(rows[name][i]) : "";
  const total = rows.accessionNumber?.length ?? 0;
  const found = new Map<string, CompanyEvent>();
  for (let i = 0; i < total; i++) {
    const on = text("filingDate", i);
    const accession = text("accessionNumber", i);
    // A corrected 8-K tells the same news again.
    if (text("form", i) !== "8-K" || on < day || !/^\d{10}-\d{2}-\d{6}$/.test(accession)) continue;
    const items = text("items", i).split(",").map((item) => item.trim());
    // One filing is one piece of news: the kind that matters most.
    const kind = KINDS.find(([item]) => items.includes(item));
    if (!kind) continue;
    const before = found.get(kind[0]);
    const folder = `${Number(text("cik", i) || cik10)}/${accession.replaceAll("-", "")}`;
    const url = `https://www.sec.gov/Archives/edgar/data/${folder}/${
      text("primaryDocument", i) || `${accession}-index.htm`
    }`;
    const isNewer = !before || on > before.on;
    found.set(kind[0], {
      title: kind[1],
      on: isNewer ? on : before.on,
      url: isNewer ? url : before.url,
      times: (before?.times ?? 0) + 1,
    });
  }
  const list = KINDS.flatMap(([item]) => found.get(item) ?? []).slice(0, MAX_EVENTS);
  const oldest = total > 0 ? text("filingDate", total - 1) : "";
  const goesOn = (recent?.files?.length ?? 0) > 0;
  return { list, since: goesOn && oldest > day ? oldest : null };
}

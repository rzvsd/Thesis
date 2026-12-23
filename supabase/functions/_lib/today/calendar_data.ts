// The dates on the Today calendar that are not about one company. Kept by hand: these schedules change about once a
// year, and none has a free feed that covers them all. Every date was checked on 2026-12-22 at its source:
//   Fed   https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm (notes come three weeks after a meeting)
//   BLS   https://www.bls.gov/schedule/2027/   BEA https://www.bea.gov/news/schedule/next-year
//   ECB   https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html
//   NYSE  https://www.nyse.com/trade/hours-calendars
//   Davos https://www.weforum.org   CES https://www.ces.tech   MWC https://www.mwcbarcelona.com
// To add dates: append rows and move CALENDAR_UNTIL. The app tells people where the list ends.

export const CALENDAR_UNTIL = "2027-06-30";

export type EventKind = "economy" | "world" | "market";

export interface Figure {
  label: string;
  value: number;
  shown: string;
  // A forecast, drawn as an outline.
  guess?: boolean;
}

export interface CalendarRow {
  id: string;
  kind: EventKind;
  date: string;
  end?: string;
  time?: string; // "08:30" in `zone`, on the last day when there are more
  zone?: string; // New York unless given
  short: string;
  title: string;
  text: string;
  weight: number; // 0 to 1: how much it matters next to the others (a company's results: 0.95)
  tag?: string; // its name on the picture, in a word or two; without one it is too small to name there
  figures?: { title: string; rows: Figure[] };
  points?: { title: string; items: string[] };
}

type Row = Omit<CalendarRow, "id" | "kind" | "date">;
const row = (kind: EventKind, name: string, date: string, rest: Row): CalendarRow => ({
  id: `${name}:${date}`,
  kind,
  date,
  ...rest,
});

const jobs = (date: string, month: string) =>
  row("economy", "jobs", date, {
    time: "08:30",
    weight: 0.7,
    tag: "Jobs",
    short: "Jobs report",
    title: "US jobs report",
    text:
      `How many jobs were added in ${month} and how many people are out of work. It often moves markets, because the US central bank, the Fed, looks at it when it sets interest rates.`,
  });
const openings = (date: string, month: string) =>
  row("economy", "openings", date, {
    time: "10:00",
    weight: 0.4,
    short: "Job openings",
    title: "US job openings",
    text:
      `How many jobs companies were trying to fill in ${month}. Fewer openings usually mean companies are being careful.`,
  });
const prices = (date: string, month: string) =>
  row("economy", "cpi", date, {
    time: "08:30",
    weight: 0.66,
    tag: "Inflation",
    short: "Consumer prices",
    title: "US consumer prices",
    text: `How much more people paid in ${month} for food, rent, fuel and everything else.`,
  });
const factory = (date: string, month: string) =>
  row("economy", "ppi", date, {
    time: "08:30",
    weight: 0.4,
    short: "Producer prices",
    title: "US producer prices",
    text:
      `What companies were paid for their goods and services in ${month}. It can show where shop prices go next.`,
  });
const spending = (date: string, month: string) =>
  row("economy", "pce", date, {
    time: "08:30",
    weight: 0.62,
    tag: "Inflation",
    short: "US prices",
    title: "US prices and spending",
    text:
      `How fast prices rose in ${month}, and how much people spent. The US central bank, the Fed, watches this number closely when it sets interest rates.`,
  });
const growth = (date: string, period: string, month: string) =>
  row("economy", "gdp", date, {
    time: "08:30",
    weight: 0.55,
    short: "US growth",
    title: "US growth, prices and spending",
    text: `How much the US economy grew in ${period}, and how fast prices rose in ${month}.`,
  });
const fed = (first: string, date: string, extra: Partial<Row> = {}) => ({
  ...row("economy", "fed", first, {
    end: date,
    time: "14:00",
    weight: 1,
    tag: "Fed",
    short: "Fed decides on rates",
    title: "Fed decides on interest rates",
    text:
      "The US central bank, the Fed, meets for two days. The decision comes on the second day at 14:00 New York time. Higher rates make loans dearer for people and companies.",
    ...extra,
  }),
});
const notes = (date: string, meeting: string, extra: Partial<Row> = {}) =>
  row("economy", "fed-notes", date, {
    time: "14:00",
    weight: 0.6,
    tag: "Fed notes",
    short: "Fed notes",
    title: "Fed meeting notes",
    text:
      `What the members of the US central bank, the Fed, said at their meeting of ${meeting}. The notes can hint at what they do next with interest rates.`,
    ...extra,
  });
const ecb = (date: string) =>
  row("economy", "ecb", date, {
    time: "14:15",
    zone: "Europe/Berlin",
    weight: 0.6,
    tag: "ECB",
    short: "ECB decides on rates",
    title: "European Central Bank decides on interest rates",
    text:
      "The decision for the countries that use the euro. It also moves loans and savings in the rest of Europe.",
  });
const closed = (date: string, why: string, opens: string) =>
  row("market", "closed", date, {
    weight: 0.16,
    short: "Market closed",
    title: "US market closed",
    text: `No trading in New York: ${why}. It opens again on ${opens}.`,
  });

export const CALENDAR: CalendarRow[] = [
  spending("2026-12-23", "November"),
  row("market", "early-close", "2026-12-24", {
    time: "13:00",
    weight: 0.16,
    short: "Market shuts early",
    title: "US market closes early",
    text: "New York stops trading three hours before its usual time.",
  }),
  closed("2026-12-25", "Christmas Day", "Monday 28 December"),
  notes("2026-12-30", "8 and 9 December", {
    text:
      "The US central bank, the Fed, raised its interest rate on 9 December. These notes show what its members said there, and can hint at the next decision on 27 January.",
    figures: {
      title: "The Fed’s interest rate, top of its range",
      rows: [
        { label: "Before 9 December", value: 4, shown: "4.00%" },
        { label: "After", value: 4.25, shown: "4.25%" },
      ],
    },
  }),
  closed("2027-01-01", "New Year’s Day", "Monday 4 January"),
  openings("2027-01-05", "November"),
  row("world", "ces", "2027-01-06", {
    end: "2027-01-09",
    weight: 0.75,
    tag: "CES",
    short: "CES tech show",
    title: "CES, the big technology show",
    text: "Technology companies from all over the world show their new products in Las Vegas.",
  }),
  jobs("2027-01-08", "December"),
  prices("2027-01-13", "December"),
  factory("2027-01-14", "December"),
  closed("2027-01-18", "Martin Luther King Day", "Tuesday 19 January"),
  row("world", "davos", "2027-01-18", {
    end: "2027-01-22",
    weight: 0.9,
    tag: "Davos",
    short: "Davos",
    title: "Davos, the World Economic Forum",
    text:
      "Heads of state and of large companies meet in Switzerland for a week. What they say about trade and AI can touch your companies.",
    points: {
      title: "What they will talk about",
      items: [
        "Growth and jobs that reach more people",
        "Staying in control as AI spreads",
        "Energy and infrastructure",
        "Climate and nature",
        "Trade in a more divided world",
      ],
    },
  }),
  fed("2027-01-26", "2027-01-27"),
  growth("2027-01-28", "the last three months of 2026", "December"),
  openings("2027-02-02", "December"),
  ecb("2027-02-04"),
  jobs("2027-02-05", "January"),
  prices("2027-02-11", "January"),
  factory("2027-02-12", "January"),
  closed("2027-02-15", "Presidents’ Day", "Tuesday 16 February"),
  notes("2027-02-17", "26 and 27 January"),
  growth("2027-02-25", "the last three months of 2026, counted again with more data", "January"),
  row("world", "mwc", "2027-03-01", {
    end: "2027-03-04",
    weight: 0.75,
    tag: "MWC",
    short: "Mobile phone show",
    title: "Mobile World Congress",
    text: "Phone makers and network companies show their new products in Barcelona.",
  }),
  jobs("2027-03-05", "February"),
  openings("2027-03-09", "January"),
  prices("2027-03-10", "February"),
  factory("2027-03-12", "February"),
  fed("2027-03-16", "2027-03-17"),
  ecb("2027-03-18"),
  closed("2027-03-26", "Good Friday", "Monday 29 March"),
  openings("2027-03-30", "February"),
  growth("2027-03-31", "the last three months of 2026, final count", "February"),
  jobs("2027-04-02", "March"),
  notes("2027-04-07", "16 and 17 March"),
  prices("2027-04-13", "March"),
  factory("2027-04-14", "March"),
  fed("2027-04-27", "2027-04-28"),
  growth("2027-04-29", "the first three months of 2027", "March"),
  ecb("2027-04-29"),
  openings("2027-05-04", "March"),
  jobs("2027-05-07", "April"),
  prices("2027-05-12", "April"),
  factory("2027-05-13", "April"),
  notes("2027-05-19", "27 and 28 April"),
  growth("2027-05-27", "the first three months of 2027, counted again with more data", "April"),
  closed("2027-05-31", "Memorial Day", "Tuesday 1 June"),
  openings("2027-06-02", "April"),
  jobs("2027-06-04", "May"),
  fed("2027-06-08", "2027-06-09"),
  prices("2027-06-10", "May"),
  ecb("2027-06-10"),
  factory("2027-06-11", "May"),
  closed("2027-06-18", "the Juneteenth holiday", "Monday 21 June"),
  growth("2027-06-25", "the first three months of 2027, final count", "May"),
  openings("2027-06-29", "May"),
  notes("2027-06-30", "8 and 9 June"),
];

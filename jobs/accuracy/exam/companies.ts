// The 60 companies of the exam (DECISIONS D37), chosen to be of every kind. Chosen before the new engine was written, so
// that nobody could pick the easy ones. "strange" had large one-time events or big changes of the company itself.
export const KINDS: Record<string, string[]> = {
  steady: "KO PEP PG WMT COST MCD HD TGT JNJ LMT HSY MSFT AAPL WDFC".split(" "),
  growing: "NVDA META LLY CRWD PLTR CELH NFLX SHOP".split(" "),
  building: "AMZN GOOGL ORCL TSLA INTC".split(" "),
  cyclical: "XOM CVX MU NUE FCX CAT DAL CCL F DOW CALM".split(" "),
  losing: "RIVN SNOW MRNA BA PLUG BYND".split(" "),
  property: "AMT PLD O".split(" "),
  utility: "NEE DUK".split(" "),
  bank: "JPM GS PGR".split(" "),
  strange: "GE MMM KHC PFE T CVS ABT BRID".split(" "),
};

export const EXAM = Object.values(KINDS).flat();

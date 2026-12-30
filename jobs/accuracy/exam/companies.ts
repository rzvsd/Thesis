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

/** Every company the last reader ever stopped, up to 30 December 2026 (D41). A change is measured on all of them, in two runs. */
export const STOPPED =
  ("CVS BA KO INTC KHC JNJ BYND NKE MCD GE F CMCSA SNOW SHOP BKNG T " +
    "PYPL PFE NEE HD ABT LOW DUK XOM WMT WM VZ TMUS MMM LMT JPM IBM").split(
      " ",
    );

/** The companies a word on the command line stands for. */
export function named(word: string): string[] {
  const half = STOPPED.length / 2;
  if (word === "exam") return EXAM;
  if (word === "stopped") return STOPPED;
  if (word === "stopped:1") return STOPPED.slice(0, half);
  if (word === "stopped:2") return STOPPED.slice(half);
  return [word];
}

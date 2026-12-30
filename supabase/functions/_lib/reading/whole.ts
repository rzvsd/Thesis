// The whole reading of a Deep Dive (DECISIONS D39 to D41): the one-time events and the company's own reasons first, then
// the finished page with them in it is held against the newest yearly and the newest quarterly report. The runner and the exam both
// use this, so the exam tests what a customer gets.
import { floorOf, nameOf, type PackReading, type ReadablePack, type Reader, readPack } from "./pack.ts";
import { type Conclusions, type Review, reviewConclusions } from "./review.ts";

/** The sentences of the finished page that judge, on the years and on the newest quarter (deep_dive_v2/conclusions.ts).
 *  Handed in by the caller, so that the worker does not need the page. */
export type Conclude = (
  pack: ReadablePack & { reading: PackReading },
) => { year: Conclusions; quarter: Conclusions };

/** Null when the reports could not be read. Without `review` nobody could hold the conclusions against the report. */
export async function readAndReview(
  pack: ReadablePack,
  reader: Reader,
  conclude: Conclude | undefined,
): Promise<PackReading | null> {
  const texts = new Map<string, string>();
  const reading = await readPack(pack, {
    ...reader,
    textOf: async (accession) => {
      const page = await reader.textOf(accession);
      if (page) texts.set(accession, page.text);
      return page;
    },
  });
  if (!reading) return null;
  if (!conclude) return reading;
  const said = conclude({ ...pack, reading });
  const floor = floorOf(pack.annual.slice(-3));
  const { quarter } = reading;
  const reviews: Array<Review | null> = await Promise.all([
    reviewConclusions(
      nameOf(pack),
      said.year,
      texts.get(reading.reports[0]!.accession)!,
      floor,
      reader.ask,
      reading.events,
    ),
    // A page on a quarter whose report nobody could read is not reviewed; a fourth quarter has no report of its own.
    said.quarter.length === 0 || pack.latest_filing?.fiscal_period === "FY"
      ? { objections: [], dropped: [] }
      : quarter
      ? reviewConclusions(
        nameOf(pack),
        said.quarter,
        texts.get(quarter.report.accession)!,
        Math.max(floor / 4, 1e6),
        reader.ask,
        [],
        "quarter",
      )
      : null,
  ]);
  if (reviews.some((one) => one === null)) return reading;
  return {
    ...reading,
    review: {
      objections: reviews.flatMap((one) => one!.objections),
      dropped: reviews.flatMap((one) => one!.dropped),
    },
  };
}

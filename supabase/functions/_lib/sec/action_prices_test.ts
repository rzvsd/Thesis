import { assertEquals } from "jsr:@std/assert@1.0.13";
import { actionPrices } from "./action_prices.ts";
import type { DayPrices, MonthPrice } from "./month_prices.ts";
import { sessionsTo } from "./price_month.ts";

const stored = (days: MonthPrice[], splits: DayPrices["splits"] = []): DayPrices => ({
  points: [],
  splits,
  days: days.map(([on, price], i) =>
    `${i ? (Date.parse(on) - Date.parse(days[i - 1][0])) / 86_400_000 : on} ${price}`
  ).join(";"),
});
const LATER = new Date("2027-06-01");

Deno.test("every day of the month before the report, one a month before that, nothing from the report on", () => {
  const got = actionPrices(
    stored([
      ["2025-09-30", 1],
      ["2025-10-02", 2],
      ["2025-10-31", 3],
      ["2026-08-03", 4],
      ["2026-08-31", 5],
      ["2026-10-01", 6],
      ["2026-10-02", 7],
      ["2026-10-28", 8],
      ["2026-10-29", 9],
      ["2026-11-02", 10],
    ]),
    "2026-10-29",
    LATER,
  );
  assertEquals(got.end, "2026-10-28");
  assertEquals(got.days.map(([, price]) => price), [3, 5, 6, 7, 8]);
});

Deno.test("on the share count of the report's day", () => {
  const days: MonthPrice[] = [["2026-10-27", 10], ["2026-10-28", 11]];
  assertEquals(actionPrices(stored(days, [["2026-12-01", 4]]), "2026-10-29", LATER).days[1][1], 44);
  assertEquals(actionPrices(stored(days, [["2026-10-01", 4]]), "2026-10-29", LATER).days[1][1], 11);
});

Deno.test("waiting only while prices can still come and the month is not known", () => {
  const month = sessionsTo("2026-10-28").map((on, i): MonthPrice => [on, 100 + i]);
  const soon = new Date("2026-11-05");
  assertEquals(actionPrices(stored(month), "2026-10-29", soon).waiting, undefined);
  assertEquals(actionPrices(stored(month.slice(0, 5)), "2026-10-29", soon).waiting, true);
  assertEquals(actionPrices(stored(month.slice(0, 5)), "2026-10-29", LATER).waiting, undefined);
});

Deno.test("a report from before the stored days is read from the monthly prices", () => {
  const points: MonthPrice[] = [["2017-12-29", 5], ["2018-01-31", 6], ["2018-02-28", 7], ["2018-03-29", 8]];
  const got = actionPrices({ ...stored([["2020-06-01", 9]]), points }, "2018-03-05", LATER);
  assertEquals(got.days, points.slice(0, 3));
});

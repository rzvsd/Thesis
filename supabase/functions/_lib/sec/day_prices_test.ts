import { assertEquals } from "jsr:@std/assert@1.0.13";
import { priceNear, readDays, reportDayPrices, weekdaysBetween } from "./day_prices.ts";

Deno.test("day prices: the text of the job becomes days and prices", () => {
  assertEquals(readDays("2026-10-30 270.37;3 269.05"), [["2026-10-30", 270.37], ["2026-11-02", 269.05]]);
  assertEquals(readDays(""), []);
  assertEquals(readDays("2026-10-30 270.37;x 1"), [["2026-10-30", 270.37]]);
});

Deno.test("day prices: Friday to Monday is one trading day", () => {
  assertEquals(weekdaysBetween("2026-10-30", "2026-11-02"), 1);
  assertEquals(weekdaysBetween("2026-11-02", "2026-10-30"), 1);
  assertEquals(weekdaysBetween("2026-11-02", "2026-11-02"), 0);
});

Deno.test("day prices: the nearest one, the earlier of two, none beyond the limit", () => {
  const days = readDays("2026-10-27 1;2 2;4 3");
  assertEquals(priceNear(days, "2026-10-28"), ["2026-10-27", 1]);
  assertEquals(priceNear(days, "2026-10-30"), ["2026-10-29", 2]);
  assertEquals(priceNear(days, "2026-11-04"), undefined);
  assertEquals(priceNear(days, "2026-11-04", 5), ["2026-11-02", 3]);
});

Deno.test("day prices: a report around a share split shows the price people paid on that day", () => {
  // Four new shares for one from Mon 31 Aug 2020: 500 became 125.
  const prices = { points: [], splits: [["2020-08-31", 4]] as Array<[string, number]> };
  const at = (days: string, filed: string) =>
    reportDayPrices({ ...prices, days }, [filed], filed).map((x) => [x.on, x.price]);
  assertEquals(at("2020-08-28 125;3 129", "2020-08-31"), [["2020-08-31", 129]]);
  assertEquals(at("2020-08-28 125;3 129", "2020-08-28"), [["2020-08-28", 500]]);
  // The nearest price lies on the other side of the split.
  assertEquals(at("2020-08-31 129", "2020-08-28"), [["2020-08-31", 129]]);
  assertEquals(at("2020-08-28 125", "2020-08-31"), [["2020-08-28", 500]]);
});

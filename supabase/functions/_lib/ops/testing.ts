// A quiet set of numbers for tests: nothing is wrong in it.
import type { Numbers } from "./numbers.ts";

export function quietNumbers(overrides: Partial<Numbers> = {}): Numbers {
  return {
    at: "2026-12-28T13:00:00.000Z",
    zone: "Europe/Bucharest",
    ids: { total: 40, today: 2, days7: 9, days30: 31 },
    newIds: { made: 1, cap: 20_000 },
    active: { today: 12, days7: 25, days30: 33 },
    cameBack: { back: 4, of: 12 },
    wouldPay: { yes: 3, maybe: 2, no: 5, comments: [] },
    pushDevices: 18,
    days: [
      { day: "2026-12-28", newIds: 2, active: 12, deepDives: 3, deepDivesFailed: 0, messages: 1 },
      { day: "2026-12-27", newIds: 1, active: 9, deepDives: 0, deepDivesFailed: 0, messages: 0 },
    ],
    deepDives: { startedToday: 3, cap: 15, complete7: 20, failed7: 1, failed24h: 0, medianSeconds7: 52 },
    data: {
      lastPulseAt: "2026-12-28T11:31:00.000Z",
      fundsUpTo: "2026-12-24",
      pricesUpTo: "2026-12-24",
      newsNewestAt: "2026-12-28T07:20:00.000Z",
    },
    alerts7: { sent: 40, partial_failure: 2 },
    dbBytes: 23 * 1024 * 1024,
    messages: [],
    alarms24h: [],
    ...overrides,
  };
}

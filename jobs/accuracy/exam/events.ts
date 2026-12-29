// Marks the one-time events that the engine read (_lib/reading) against the exam's own (answers.json).
import type { OneTime } from "../../../supabase/functions/_lib/reading/events.ts";
import type { Event } from "./grade.ts";

export interface EventMarks {
  found: string[];
  missed: string[];
  /** Smaller than what the engine looks for in this company. */
  small: string[];
  /** Not among the answers, which hold only the largest: read by a person, one by one. */
  extra: OneTime[];
}

// "$1.9 billion" in the sentence where the statement says 1,993 million.
const isAbout = (one: OneTime, event: Event) =>
  one.year_end.slice(0, 7) === event.end && one.shows === event.shows && one.effect === event.effect &&
  Math.abs(one.amount / 1e6 - event.millions) <= event.millions * 0.06;

export function gradeEvents(events: Event[], read: OneTime[], floor = 0): EventMarks {
  const name = (one: Event) => `${one.end} ${one.effect}${one.millions} ${one.shows}: ${one.what}`;
  const isFound = (event: Event) => read.some((one) => isAbout(one, event));
  return {
    found: events.filter(isFound).map(name),
    missed: events.filter((one) => !isFound(one) && one.millions * 1e6 >= floor).map(name),
    small: events.filter((one) => !isFound(one) && one.millions * 1e6 < floor).map(name),
    extra: read.filter((one) => !events.some((event) => isAbout(one, event))),
  };
}

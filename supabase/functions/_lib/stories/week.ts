// The weeks of the stories. A week is named after the Sunday it starts on (UTC).
const DAY = 86_400_000;
export const WEEKS_SHOWN = 4;

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function weekOf(now: Date): string {
  return day(now.getTime() - now.getUTCDay() * DAY);
}

export function weeksFrom(week: string, weeks: number): string {
  return day(Date.parse(`${week}T00:00:00Z`) + weeks * 7 * DAY);
}

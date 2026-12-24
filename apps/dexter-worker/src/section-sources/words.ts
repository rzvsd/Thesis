// How numbers and dates are written in the sources given to the AI. The AI copies them, so they read as in a text.
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

export function dayText(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[(month ?? 1) - 1]} ${year}`;
}

/** "$102.47 billion", "EUR 345.6 million", "-$1.20 billion". */
export function moneyText(value: number, currency: string): string {
  const size = Math.abs(value);
  const [scale, word, decimals] =
    size >= 999.995e9 ? [1e12, " trillion", 2] : size >= 999.95e6 ? [1e9, " billion", 2] : size >= 1e6 ? [1e6, " million", 1] : [1, "", 0];
  const amount = (size / (scale as number)).toLocaleString("en-US", {
    minimumFractionDigits: decimals as number,
    maximumFractionDigits: decimals as number
  });
  return `${value < 0 ? "-" : ""}${currency === "USD" ? "$" : `${currency} `}${amount}${word}`;
}

export function perShareText(value: number, currency: string): string {
  return `${value < 0 ? "-" : ""}${currency === "USD" ? "$" : `${currency} `}${Math.abs(value).toFixed(2)}`;
}

/** "up 7.9%", "down 3.2%", "about the same". Nothing when a percentage would mislead (a loss on either side). */
export function changeText(now: number, before: number): string | undefined {
  if (before <= 0 || now < 0) return undefined;
  const percent = (now / before - 1) * 100;
  if (Math.abs(percent) < 0.05) return "about the same";
  return `${percent > 0 ? "up" : "down"} ${Math.abs(percent).toFixed(1)}%`;
}

export function shareOf(part: number | undefined, whole: number | undefined): number | undefined {
  return part === undefined || whole === undefined || whole <= 0 ? undefined : (part / whole) * 100;
}

export function percentText(value: number): string {
  return `${value.toFixed(1)}%`;
}

/** The change of a share, in percentage points. */
export function pointsText(now: number, before: number): string {
  const points = now - before;
  if (Math.abs(points) < 0.05) return "about the same";
  return `${points > 0 ? "up" : "down"} ${Math.abs(points).toFixed(1)} percentage points`;
}

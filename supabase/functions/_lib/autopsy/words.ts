// Numbers and days in the sentences of an Autopsy. The words follow docs/app-redesign/WORDS.md.
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function dayText(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return `${date} ${MONTHS[month - 1]} ${year}`;
}

export const count = (value: number): string => Math.round(value).toLocaleString("en-US");

export const percent = (value: number, digits = 0): string =>
  `${value.toLocaleString("en-US", { maximumFractionDigits: digits })}%`;

export const dollars = (value: number): string =>
  `${value < 0 ? "-" : ""}$${
    Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }`;

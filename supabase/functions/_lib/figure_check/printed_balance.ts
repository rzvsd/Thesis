// Cash, short-term investments and debt of a Deep Dive come from the balance sheets it opens anyway, not from the names in
// the SEC's file (DECISIONS D38). Where a balance sheet cannot be read with certainty, the pack keeps what it has and the
// number check judges it as before.
import { type Balance, readBalance } from "./balance.ts";
import type { Report } from "./reports.ts";
import {
  type CheckablePack,
  type PackRow,
  type PrintedBalance,
  type PrintedField,
  valueOf,
  yearLabel,
} from "./types.ts";

/** The names of a sum of the line of long-term debt and of what is due within a year. "LongTermDebt" alone is no such sum:
 *  for Netflix it is all it has to repay, with the interest. */
const LINE_AND_DUE = /^us-gaap:(LongTermDebtNoncurrent|LongTermDebtAndCapitalLeaseObligations) \+ /;
export const FROM_A_NOTE = "due within a year (from a note)";

const namesOf = (row: PackRow | undefined) =>
  (row as { concepts?: Record<string, string> } | undefined)?.concepts?.debt_total ?? "";

/** The printed debt, and what is due within a year where only a note says so: Amazon keeps it inside "accrued expenses". */
function debtOf(
  row: PackRow,
  names: string,
  { debt, hasDuePart, isDebtTied }: Balance,
): PrintedField | undefined {
  if (!debt || debt.value === 0) return undefined;
  const ours = valueOf(row, "debt_total");
  const isMore = ours !== undefined && ours > debt.value * 1.001 && ours < debt.value * 1.5;
  if (isMore && !hasDuePart && LINE_AND_DUE.test(names)) {
    return { value: ours, lines: [...debt.lines, FROM_A_NOTE] };
  }
  // A line may be missing on the page: Duke's current part in the first quarter of 2025.
  if (isMore && !isDebtTied) return undefined;
  return { value: debt.value, lines: debt.lines };
}

/** What the reports print for each row of the pack: its own report first, else the next one, which prints the day again. */
export function printedBalances(pack: CheckablePack, reports: Report[]): PrintedBalance[] {
  const byAge = [...reports].sort((a, b) => (a.filed < b.filed ? -1 : 1));
  const of = (row: PackRow, period: string): PrintedBalance[] => {
    const later = byAge.filter((one) => one.filed >= row.period_end);
    const own = later.filter((one) => one.accession === row.accession);
    for (const report of [...own, ...later]) {
      const read = readBalance(report.pages.balance, row.period_end, pack.currency);
      if (!read) continue;
      const { cash, invested } = read;
      // A quarter does not say under which names it was found: those of the newest year then.
      const debt = debtOf(row, namesOf(row) || namesOf(pack.annual.at(-1)), read);
      const out: PrintedBalance = {
        period,
        accession: report.accession,
        ...(cash ? { cash: { value: cash.value, lines: cash.lines } } : {}),
        ...(cash && invested
          ? { short_term_investments: { value: invested.value, lines: invested.lines } }
          : {}),
        ...(debt ? { debt_total: debt } : {}),
      };
      return out.cash || out.debt_total ? [out] : [];
    }
    return [];
  };
  return [
    ...pack.annual.flatMap((row) => of(row, yearLabel(row))),
    ...(pack.quarters ?? []).flatMap((row) => of(row, row.label)),
  ];
}

export const BALANCE_FIELDS = ["cash", "short_term_investments", "debt_total"] as const;

/** The pack with the printed amounts. No line of investments is no amount: "none" and not "0 of them". */
export function withPrintedBalances<P extends CheckablePack>(pack: P, balances: PrintedBalance[]): P {
  const put = <R extends PackRow>(row: R, period: string): R => {
    const printed = balances.find((one) => one.period === period);
    if (!printed) return row;
    const out = { ...row } as Record<string, unknown>;
    const concepts = { ...(row as { concepts?: Record<string, string> }).concepts };
    for (const field of BALANCE_FIELDS) {
      const amount = printed[field];
      if (!amount) continue;
      delete out[field];
      delete concepts[field];
      if (amount.lines.length === 0) continue;
      out[field] = amount.value;
      concepts[field] = `printed: ${amount.lines.join(" + ")}`;
    }
    if ("concepts" in row) out.concepts = concepts;
    return out as R;
  };
  return {
    ...pack,
    annual: pack.annual.map((row) => put(row, yearLabel(row))),
    ...(pack.quarters ? { quarters: pack.quarters.map((row) => put(row, row.label)) } : {}),
  };
}

/** Figures of years whose balance sheet we could not read, under names that gave something else than the page in a year
 *  we could read: Netflix' "LongTermDebt" is what it has to repay and not the line it prints. Nobody can say what they
 *  are, and beside the printed years they would show a jump that never was. */
export function unlikePrinted(pack: CheckablePack, balances: PrintedBalance[]): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const of = (row: PackRow, field: string) =>
    (row as { concepts?: Record<string, string> }).concepts?.[field] ?? "";
  for (const field of BALANCE_FIELDS) {
    const wrong = new Set<string>();
    const right = new Set<string>();
    const open: PackRow[] = [];
    for (const row of pack.annual) {
      const ours = valueOf(row, field);
      const printed = balances.find((one) => one.period === yearLabel(row))?.[field];
      if (ours === undefined) continue;
      if (!printed) open.push(row);
      else {
        const isSame = Math.abs(ours - printed.value) <= Math.max(Math.abs(printed.value) * 0.01, 1e6);
        (isSame ? right : wrong).add(of(row, field));
      }
    }
    for (const row of open) {
      const names = of(row, field);
      if (wrong.has(names) && !right.has(names)) out.push([yearLabel(row), field]);
    }
  }
  return out;
}

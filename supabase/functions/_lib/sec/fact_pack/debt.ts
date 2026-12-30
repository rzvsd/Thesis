// Copy of apps/dexter-worker/src/fact-pack/debt.ts, kept the same by its tests/fact-pack/copy.test.ts. Change that file, then copy it here.
// The debt of a company on one day. It is the hardest figure to read: every company splits it over other names.
import { g } from "./fields.ts";

/** A balance sheet amount of the day: the first of these names that a report gives. */
type Pick<T> = (names: string[]) => T | undefined;

/** Other names for the part of long-term debt due after a year, and the names of the part due within one. */
const LONG_TERM_NOTES = ["LongTermNotesAndLoans", "LongTermNotesPayable"].map(g);
const LONG_TERM_DEBT = [g("LongTermDebtAndCapitalLeaseObligations"), ...LONG_TERM_NOTES];
const DUE_WITH_LEASES = "LongTermDebtAndCapitalLeaseObligationsCurrent";
const LONG_TERM_DEBT_DUE = ["LongTermDebtCurrent", DUE_WITH_LEASES].map(g);

const SUBORDINATED = [
  "SubordinatedLongTermDebt",
  "JuniorSubordinatedDebentureOwedToUnconsolidatedSubsidiaryTrust",
].map(g);

const REPAID_IN = ["InYearTwo", "InYearThree", "InYearFour", "InYearFive", "AfterYearFive"];
const repaid = (when: string) => g(`LongTermDebtMaturitiesRepaymentsOfPrincipal${when}`);

/** Debt, as the lines of the balance sheet add up: the long-term part plus what is due within a year.
 *  - DebtCurrent is everything due within a year, so it closes the sum. LongTermDebt plus short-term debt is
 *    not (PepsiCo: 46 instead of 49). jobs/accuracy/RESULTS.md has the check over the whole market.
 *  - Else the due part of long-term debt, plus short-term debt.
 *  - LongTermDebt is only used without these parts: it is often the amount to repay from a note, not the balance sheet's.
 *  - Leases are counted where the balance sheet puts them on the debt lines (Boeing), and only there.
 *  Some filers use other names for the long-term part (Coca-Cola, Oracle). When none is found, the combined total is
 *  used, else the debt is unknown: short-term debt alone made Coca-Cola's 44 billion look like 1.
 *  Unknown too, because the names do not show what the balance sheet prints:
 *  - a part is due within a year and the report does not say if the long-term line holds it (Caterpillar);
 *  - short-term paper that may already be inside the long-term line (McDonald's);
 *  - DebtCurrent is more than its parts, as before some of it is moved to the long-term line (Chevron);
 *  - commercial paper next to a larger amount of "other" short-term debt, which may hold it (Bank of America);
 *  - loans from the home loan banks, which stand on a line of their own (Schwab). */
export function pickDebt<T extends { value: number; concept: string; restatement?: unknown }>(find: Pick<T>) {
  const pick = (names: string | string[]) => find([names].flat());
  const sum = (parts: Array<T | undefined>) => {
    const found = parts.filter((part) => part !== undefined);
    const value = found.reduce((total, part) => total + part.value, 0);
    if ((pick(g("AdvancesFromFederalHomeLoanBanks"))?.value ?? 0) > value * 0.01) return undefined;
    if (paperInOther && found.includes(paper!)) return undefined;
    return {
      value,
      concept: found.map((part) => part.concept).join(" + "),
      restatements: found.flatMap((part) => {
        const change = part.restatement as T["restatement"];
        return change ? [change] : [];
      }),
    };
  };
  const debtCurrent = pick(g("DebtCurrent"));
  const given = pick(g("LongTermDebt"));
  // A zero says "no debt" only when no other name gives any (Oracle, 2022: zero next to 76 billion).
  const total = given?.value ? given : undefined;
  const withLeases = pick(g("LongTermDebtAndCapitalLeaseObligations"));
  const later = pick(g("LongTermDebtNoncurrent"));
  // Enbridge gives a small part of its debt, that of its trusts, under the usual name for all of it.
  const noncurrent = later && withLeases && withLeases.value > later.value * 2 ? undefined : later;
  const combined = pick(g("DebtLongtermAndShorttermCombinedAmount"));
  // Notes due within a year (Oracle and Omnicom in their 10-Qs). Beside what is owed to suppliers they can be notes to
  // suppliers, which are no debt (Li Auto), unless the long-term line is notes too.
  const isToSuppliers = !!pick(g("AccountsPayableTradeCurrent")) && !pick(LONG_TERM_NOTES);
  const due = pick(LONG_TERM_DEBT_DUE) ?? (isToSuppliers ? undefined : pick(g("NotesPayableCurrent")));
  const dueInNotes = pick(repaid("InNextTwelveMonths"))?.value;

  // Many filers tag ShortTermBorrowings as the total that holds their commercial paper, so the two are never added.
  // Loans from banks stand for all of it only where no other name gives what is due within a year (NetEase).
  const loans = noncurrent && !due && !debtCurrent ? pick(g("ShortTermBankLoansAndNotesPayable")) : undefined;
  const borrowings = pick(g("ShortTermBorrowings")) ?? loans;
  const paper = pick(g("CommercialPaper"));
  const other = pick(g("OtherShortTermBorrowings"));
  const paperInOther = !borrowings && !!paper?.value && (other?.value ?? 0) >= paper.value;
  // The same amount under both names is one line, not two (AMD), also with a little paper on top (IBM and Dover, 2024).
  const isDuePart = !!due?.value && !!borrowings && borrowings.value >= due.value &&
    borrowings.value <= due.value * 1.01;
  const shortTerm = isDuePart ? [] : borrowings ? [borrowings] : [paper, other];
  const shortValue = shortTerm.reduce((value, part) => value + (part?.value ?? 0), 0);
  const dueThisYear = debtCurrent && debtCurrent.value >= (due?.value ?? 0) * 0.99 ? debtCurrent : undefined;
  // More than the due part and the short-term debt line together, and commercial paper beside them does not explain it.
  // Nor may paper explain it when the long-term line is more than the whole of long-term debt (Chevron, 2019).
  const lines = (due?.value ?? 0) + (borrowings?.value ?? 0);
  const holdsMore = !!total && ((noncurrent ?? withLeases)?.value ?? 0) > total.value;
  const moved = !!dueThisYear && !!due && !!borrowings && dueThisYear.value > lines * 1.05 &&
    (holdsMore || Math.abs(dueThisYear.value - lines - (paper?.value ?? 0)) > dueThisYear.value * 0.02);

  // The due part by itself for unsecured debt only: the other names leave some of it out (Goldman Sachs before 2019).
  if (!debtCurrent && pick(g("UnsecuredDebtCurrent"))) return combined && sum([combined]);

  if (noncurrent) {
    if (moved) return undefined;
    if (dueThisYear) return sum([noncurrent, dueThisYear]);
    const paperInside = total?.value === noncurrent.value && dueInNotes === 0;
    if (paperInside && !borrowings && shortValue > 0) return undefined;
    if (due) return sum([noncurrent, paperInside ? undefined : isDuePart ? borrowings : due, ...shortTerm]);
    // Netflix: "LongTermDebt" is what it has to repay, with the interest. All its notes are these two lines.
    const isWhole = !!borrowings && pick(g("NotesPayable"))?.value !== undefined &&
      Math.abs(pick(g("NotesPayable"))!.value - noncurrent.value - borrowings.value) <=
        noncurrent.value * 0.001;
    if (isWhole) return sum([noncurrent, borrowings]);
    if (total && total.value >= noncurrent.value) return sum([total, ...shortTerm]);
    // Short-term debt of the same size is that part (IBM).
    if (
      (dueInNotes ?? 0) > noncurrent.value * 0.02 && Math.abs(shortValue - dueInNotes!) > dueInNotes! * 0.02
    ) {
      const years = REPAID_IN.map((when) => pick(repaid(when))?.value);
      const all = years.reduce<number>((value, part) => value + (part ?? 0), dueInNotes!);
      if (years.includes(undefined)) return undefined;
      // The two together are all it has to repay: the due part stands in another line of the page (PayPal keeps it
      // inside "accrued expenses").
      if (noncurrent.value < all * 0.97) {
        const isRest = Math.abs(noncurrent.value + dueInNotes! - all) <= all * 0.03;
        return isRest && shortValue === 0 ? sum([noncurrent, pick(repaid("InNextTwelveMonths"))]) : undefined;
      }
    }
    return sum([noncurrent, ...shortTerm]);
  }
  const longTerm = withLeases && (due || dueThisYear || !total)
    ? withLeases
    : total
    ? undefined
    : pick(LONG_TERM_DEBT);
  if (longTerm) {
    if (moved) return undefined;
    if (dueThisYear) return sum([longTerm, dueThisYear]);
    return sum([longTerm, (withLeases && pick(g(DUE_WITH_LEASES))) ?? due, ...shortTerm]);
  }
  if (total) {
    // Tesla gives the long-term part under the name of the total. The amount to repay tells the two apart.
    const dueLine = dueThisYear ?? due;
    const toRepay = pick(g("DebtInstrumentCarryingAmount"))?.value;
    const isPart = dueLine && toRepay !== undefined &&
      Math.abs(toRepay - total.value - dueLine.value) < Math.abs(toRepay - total.value);
    if (isPart) return sum(dueThisYear ? [total, dueThisYear] : [total, due, ...shortTerm]);
    // Host Hotels gives only its loans and mortgages under the usual name for all debt; its notes, three quarters of
    // what it owes, stand beside them.
    const whole = pick(g("DebtAndCapitalLeaseObligations"));
    if (whole && whole.value > total.value * 1.1) return sum([whole]);
    if ((toRepay ?? 0) > (total.value + shortValue) * 1.5) return undefined;
    // "Other borrowings" that are exactly these leave out what a bank prints on a line of its own (Western Alliance).
    const apart = pick(g("OtherBorrowings"))?.value === total.value + shortValue
      ? SUBORDINATED.map(pick)
      : [];
    return sum([total, ...shortTerm, ...apart]);
  }
  return combined ? sum([combined]) : given && sum([given, ...shortTerm]);
}

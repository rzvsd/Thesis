# Progress — Thesis

Keep under 60 lines. Move old entries to `harness/archive.md`.

- **Updated:** 2026-12-30
- **Mode:** normal
- **Current task:** T-18. The first 20 of the final 40 did not pass (`evidence/T-18`); the kinds of error are fixed (D42), next a new run on companies nobody has seen
- **Done:** set-up of the harness; T-01 (customers known for 35 of 100 companies, unsold goods or unpaid bills for 78); T-02 (owner said yes); T-03, T-04, T-05, T-07 (server and first chapter, proven in try 3); T-06 (app); T-08, T-09, T-10 (findings 06 to 11, D34); T-11, T-12 (findings 01 to 05: Short version, clear warning and price, D36); T-13 (no share value or forecast in a Deep Dive, D37); T-14 (the exam: 1,651 right, 28 wrong, 31 empty); T-15 (figures by the printed balance sheet, D38: 1,709 right, 0 wrong, 1 empty); T-16 (an AI reads one-time events, checked by code, off by default, D39)
- **Broken / blocked:** nothing
- **Decisions since last session:** see `Decisions` in `PRD.md`
- **Security check:** 2026-12-27, 0 critical, 0 high (`pnpm audit`; GitHub's own list could not be read here)
- **Known notes:** T-10 ends on a "fail" row only for the 4 app tests that fail in the cloud on main too (KitCompareTableTest, NoteHitTest, ShellBackGestureTest twice); the share of the largest customer is lost when a later run cannot open the report; a first yearly report can show "no numbers" for some hours when the SEC is down
- **Next action:** T-17, then T-18 in `TASKS.md`. Before sales open: the "Get a Deep Dive" buttons on the page of a bank lead to a refusal, hide them. Only with the owner: preparing reports ahead every day (workflow file), opening sales, a phone install

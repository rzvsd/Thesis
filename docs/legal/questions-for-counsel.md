# Legal drafts: questions for counsel

**DRAFT - requires legal review before publication**

The Privacy Policy and Terms of Service drafts live in one place:
`supabase/functions/api/features/web/legal_texts.ts`. The api serves them at
`/legal/privacy` and `/legal/terms`. The app links to them on the first screens and in the You tab.

Rewritten 2026-12-25 for the app as it is: free, no accounts, a hidden ID with a recovery code, and (switched off
today) one payment per Deep Dive through Google Play. The owner is a private person in Romania, planning to start with
the EU. Fill every `[PLACEHOLDER]` and resolve every `[VERIFY: ...]` note in that file before publication, then remove
the DRAFT line.

## Questions

1. **Signal wording.** The app shows automatic signals and scores on named stocks, for example "Positive" or "72".
   Is this an "investment recommendation" under the EU Market Abuse Regulation (MAR, Art. 3(1)(35)) and Delegated
   Regulation (EU) 2016/958? If yes, what must stand next to each signal (identity, method, date, conflicts)?
2. **Model value range.** A Deep Dive can show a range of values per share worked out by a formula. Is that a price
   target in the sense of MAR? Can it stay with a disclaimer, or must it be hidden?
3. **Investment advice.** Could the product be "investment advice" under MiFID II, given that people enter names and
   holdings and get alerts on them? Where is the line for personal content?
4. **Disclaimer.** Is "research tool, not financial advice" on the first screens, in reports and in You enough?
5. **Private person as seller.** Can the owner offer the free app, and later sell Deep Dives, as a private person in
   Romania, or is a registration (PFA or company) needed first? Which contact details must be public?
6. **Withdrawal right.** Wording and place of the consent to immediate delivery for a one-time Deep Dive bought in
   Google Play, and who must show it.
7. **Refunds.** Is "a failed Deep Dive can be made again" acceptable next to the legal right to the money back?
8. **AI texts.** AI texts are off today. If they are turned on, what must be disclosed (EU AI Act transparency rules)?
9. **Keeping data.** Are 90 days for the action log and about five weeks for backups fine? Should IDs that nobody has
   used for a long time be deleted? Which sales records must be kept after someone deletes their data?
10. **Rights without identity.** We only know a random ID. Is "prove it with your recovery code" a fair way to answer
    access requests?
11. **Processors.** Are the standard data processing agreements of Supabase, Cloudflare, GitHub and Google enough?
12. **Liability cap, law and courts.** Which amount and wording hold against consumers? Which consumer bodies must be
    linked (for example ANPC)?
13. **Outside the EU.** What must be added before the app opens in the UK, Switzerland or the United States (UK
    representative, publisher exclusion of the US Investment Advisers Act, state privacy laws, dispute clause)?

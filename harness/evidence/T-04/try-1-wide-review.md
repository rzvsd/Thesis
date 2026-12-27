# T-04, T-05, T-07: wide review of 5b7ecdc (try 1)

Reviewer did not build it. Paths are under `supabase/functions/` unless they start with `apps/`.
Existing tests run: before_buy, figure_check, sec, deep_dive_v2, billing, evaluators, api companies and billing:
425 passed, 0 failed, 14 ignored. "Run" = shown with a throwaway script on made-up data; "read" = from the code only.

## Blockers

1. **"No yearly numbers" when the SEC only failed to answer** (run). `api/features/companies/before_buy.ts:29-33`, `_lib/sec/company.ts:150-159`
   - expected: 503 `sec_unavailable`, as in the contract, when a copy from before this change cannot be read again.
   - saw: company facts answer 503, `readCompany` returns `stale: false`, the route says 404 "This company has no yearly
     numbers at the SEC" (tried with NVDA). The same for an unlisted company with an older copy, which is never read again,
     so there it stays wrong. Every copy stored today is such a copy. Each new request also asks the SEC again.
2. **"The profit is real money" about a company that loses money** (run). `_lib/before_buy/argument.ts:144-147`, `_lib/reports/deep_dive_v2/chapter_disagree.ts:203`
   - expected: no sentence about "the profit" when the argument is a loss.
   - saw: "Sample loses money. ... The profit is real money: over three years free cash flow was 194% of it."
3. **"It can take a bad year" without looking at the loss** (run). `_lib/before_buy/argument.ts:157-158`, `chapter_disagree.ts:205`
   - expected: said only when the net cash covers the loss or the cash that goes out.
   - saw: net loss $400M, net cash $50.0M: "so it can take a bad year".
4. **A buyer can get a Deep Dive without the promised chapter** (run). `_lib/jobs/service.ts:189-203,424-431`, `_lib/sec/company.ts:31`, `_lib/billing/offer_preview.ts:97`
   - expected: a new buyer who saw the questions gets a Deep Dive that answers them.
   - saw: one made at 16:00Z on 27 December (after `FIGURES_FIXED_AT` 14:50Z, before this change) is handed out again, free
     and paid, with no chapter. Such a report can be reused for about half a year. Not known: how many there are.
     Either do not reuse a pack without `customers`, or move `FIGURES_FIXED_AT` (that also re-reads every company).

## Minor

5. **"Reports of the company opened" can count one report twice** (run). `_lib/figure_check/check.ts:91-95`, `chapter_disagree.ts:242`
   - expected: 2 reports opened. saw: 3, when goods and bills of one year both differ from the newest report. The double
     loading is older; the two new fields make it likelier and the chapter now shows the count as real work. The same
     doubles use up the 3 extra reports (`MAX_EXTRA`), which could leave a main number unconfirmed. I found no case where
     a Deep Dive accepted before is now refused; the new fields are not main fields (`rule.ts:22`).
6. **A question can stay unanswered after the number check** (read). `offer_preview.ts:97`, `_lib/before_buy/free.ts:33`
   - expected: only questions the report answers. saw: questions use the SEC's raw figures; the chapter uses them after the
     check, which can take out goods or bills. Then the card is gone, or the strongest argument becomes "found none".
7. **The largest customer can be promised and missing, or be forgotten** (read). `_lib/before_buy/free.ts:49-56`, `_lib/evaluators/financials_store.ts:35`, `apps/dexter-worker/src/fact-pack/customers.ts:50-57`
   - expected: a known share stays. saw: it comes from an earlier Deep Dive; a new run that cannot open the report has no
     customer card, and its ingest replaces the row, so the company page loses the share too.
8. **Line names that a foreign report does not use** (read). `chapter_disagree.ts:38,219`
   - expected: names as printed. saw: "Accounts receivable", "Net income (loss)" and "Revenue" also for IFRS reports.
9. **The app still says "Thirteen chapters"** and numbers Summary as 1 (read). `apps/mobile/android/app/src/main/java/com/thesis/mobile/ui/copy/ReportCopy.kt:93-101`
   - expected: "Let us disagree" first. saw: the list on the waiting screen does not have it; on the page it is 01.

## Looked at, nothing found

- App: the parser of the offer reads fields by name, so `lights` and `questions` do no harm (`ProductApiClient.kt:285`).
- Stored rows: `before_buy` is taken out of `key_numbers`; an old report has no chapter and opens as before.
- `financial_snapshots`: no reader sums or prints all data keys; two debug texts list the first 8 or 10 names.
- Load on the SEC: each company's numbers file once more, when it is next read. The sweep reads at most 8 a call, only
  companies with checks. No job reads them all at once.
- Runner: at most 20 seconds more, in a job of 10 minutes.
- Currency: a yen pack shows JPY in the chapter and in the sum. Older periods are not ingested.

## Try 1
Companies tab: one score for every company, export of the list (D31). 2026-12-28, checked in a cloud session by its builder.

| Check | Result |
|---|---|
| Server: fmt, lint, check, all tests | 1061 passed, 0 failed; jobs 69 passed |
| Formula on stored production numbers (read only) | AAPL, MSFT, COST 8 of 8; NVDA 6 of 8; LLY 6 of 7; PEP 5 of 8; TSLA 4 of 8; BRID 2 of 7; SPCX no yearly numbers |
| App: `:app:compileDebugKotlin` (the real app) | builds |
| App: all `*Test` classes | 1394 run, 4 fail, and the same 4 fail on main: KitCompareTableTest (412 dp), NoteHitTest (1), ShellBackGestureTest (2) |
| Pictures, light and dark | list, one-line list, prices, 360 dp, text at 200%, the sheet behind the "i", "No score yet", company page with and without a Deep Dive |
| Break: no yearly numbers, no connection at export, a question the app does not know, two numbers that round to the same | tests |
| Not tried | saving the file on a real phone (Android's own window) |

After joining main (#243): the tests of the changed screens pass again (Names*, Name*, FactPackScreens, CompanyScoreModel, EightChecks).

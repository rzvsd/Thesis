# Rebuild decisions

The audit ended with six decisions for the owner. The owner asked the coordinator to act as architect.
The rule used: take the audit's recommended option, unless it costs money or cannot be undone.
Each pick below can be changed later. Where a pick was forced by "no money", it says so.

## D1 Deep Dive runner and GitHub's terms (C4)

**Pick: Option A. Run user-requested Deep Dives on GitHub Actions for the closed test only.**
Option B (Google Cloud Run) needs a billing account, so it is out under the free-only rule.

- GitHub's terms say not to use Actions "as part of a serverless application". This is a known risk.
- Exit path, built in from day one: the `api` function starts a run through one module,
  `supabase/functions/_lib/jobs/dispatch.ts`. Swapping the runner means changing that module and the runner's
  entry script only. The runner talks to the API through internal routes (H5), not to the database.
- **Before any public launch the owner must decide the runner again.** M5 cannot finish without that answer.
- Daily data jobs on Actions are normal CI-style use and stay there.

## D2 Domain and front door (H2, H3)

**Pick: a free Cloudflare Worker is the front door from M1, on its free `*.workers.dev` address.**
Buying a domain costs money, so we do not buy one now.

- The Worker forwards `/*` API calls to `https://oizahjzcowflmrffoxjg.supabase.co/functions/v1/api/*`
  and serves the HTML pages (legal, delete-account form, shared report reader, unsubscribe) itself (H2).
- When the owner adds a domain on Cloudflare, it becomes a route on the same Worker. No code change.
  This is also the rollback lever: the app's base URL points at the Worker, not at Supabase.
- Without a domain, Resend cannot send email (it needs a verified domain). See D6.

## D3 Small app changes (H1, H4)

**Pick: yes, two small app changes are allowed. Nothing else in the app changes.** Amended 2026-11-24: Razvan
approved a third change, the in-app Deep Dive page (last bullet below). These three are the only app changes.

- **Deep Dive wait** (owner: M2): poll up to 6 minutes instead of 100 seconds, and resume polling a running job
  when the screen reopens. Server side: `POST /jobs` returns the running job when the same user asks for
  the same ticker again (H1).
- **Certificate pinning** (owner: M5): drop pinning for the managed hosts (`*.workers.dev`, `*.supabase.co`)
  and rely on normal certificate checks. Cloudflare and Supabase rotate their certificates on their own schedule (H4). Done 2026-12-25, with target API 36 for Google Play.
- Debug builds use the existing Gradle property: `./gradlew assembleDebug -PAPI_BASE_URL=<worker url>`. No file change.
- **2026-11-24: a third app change, approved by Razvan (decision card "Show the new Deep Dive page inside the
  app?", answer "Yes, replace the in-app screen").** The Deep Dive screen shows the Deep Dive 2.0 page in a WebView,
  loaded from `GET /v1/reports/:id/page?theme=light|dark&embed=1` with the user's bearer token. The native screen
  is kept, not deleted. The app shows it when there is no network, when the page does not load (after one token
  refresh on a 401), for sample reports, and for the offline copy of a report it fell back to when the API could
  not be reached. A "Classic view" / "New view" switch lets the user pick either screen, and the app-only tools
  (notes, conviction and opposite case, scenario, Scenario Stress, feedback, export) stay one tap away above the
  page. Server side (M1): the route uses the same
  access rules as `GET /reports/:id`, the same page, CSP and editorial fallback as the share link `GET /r/:token`,
  and `cache-control: private, no-store`. `embed=1` drops the page's app bar, theme switch and app link.

## D4 Pulse personalisation (H7)

**Pick: ship the plain version first, then build the personal version in the daily job.**

- M1: `GET /pulse/latest` serves the stored issue plus the existing deterministic brief. No worker call per request.
  The response shape does not change.
- M3: the daily workflow builds each user's personal brief and stores it. `/pulse/latest` then returns the stored one.
- M4: the Pulse PDF is rendered per user by the PDF job from the stored brief. Report PDFs use the pure TypeScript
  fallback `buildLegacyInstitutionalPdfExport` inside `api` where it fits the CPU limit, else the PDF job.

## D5 GitHub plan (H10)

**Pick: stay on GitHub Free.** Pro costs money.

Free has no protected branches or environment secrets on a private repo, so a workflow on any branch can read every
repo secret. We limit what a leak can do:

- No database password in GitHub. The Deep Dive runner holds only the internal API token and LLM keys (H5).
- Data jobs (M3) talk to the API's internal routes too. If one ever needs the database, it uses the `thesis_jobs`
  role, which can write only its own tables.
- The dispatch token is fine-grained: this repo only, Actions write only, with an expiry date, kept in Supabase
  secrets. Once it has expired, no Deep Dive and no timed job can start, so renew it before that day.
  The exact day is not known here (about December 2027; GitHub shows it under Settings > Developer settings). The server
  cannot see it either. Write it here at the next renewal.
- Workflows take only a job id as input and never paste inputs into shell lines. Jobs are claimed atomically.
- LLM keys get spend caps at the provider.
- Workflow file changes get the owner's review (AGENTS rule 7).

## D6 Auth (H9)

**Pick: Supabase Auth behind the current `/auth/*` paths.** Confirmed.

- `app.users.id` stays text and holds the Supabase auth user id. `app.users.auth_user_id` links to `auth.users`
  with `on delete cascade`. `password_hash` is kept, nullable, unused.
- M1 writes the route mapping table (lockout 423, verify-token, 409 on known email, reset revokes sessions,
  account delete removes the auth user, app rows and stored files).
- Email: Supabase's built-in email sends only to the project team's addresses. That is enough for the owner's
  own testing. Real testers need Resend, which needs a domain (D2). M1 builds the email module against an interface
  with two drivers (Supabase built-in now, Resend later) so adding the domain is a config change.

## D7 Actions minutes budget (C1, C2)

GitHub bills each job in whole minutes, rounded up. A private repo on Free gets 2,000 minutes a month.

| Use | Monthly budget | How it stays there |
| --- | --- | --- |
| CI (`ci`, `rebuild-ci`) | 600 | Path filters: Android only when `apps/mobile` changes, Docker smoke only when a Dockerfile changes, `rebuild-ci` only for `supabase/` and `jobs/`. Superseded runs cancel. |
| Deep Dives (closed test) | 600 | About 200 runs at 3 minutes. Global cap of 15 dispatches a day, per-user limits as today. |
| Daily data workflow | 450 | One workflow, many steps, once a day (about 15 minutes). Not one workflow per job (H6). |
| Weekly workflow | 60 | Digest, coherence, official-source refresh. |
| PDF job | 100 | Only when a PDF is missing. |
| Backup | 10 | Weekly, about 2 minutes. |
| Reserve | 180 | Retries and manual runs. |

**No sweeper cron on Actions** (C1). Stuck jobs are handled in `GET /jobs/:id` (the app polls it every 2 seconds)
and by a `pg_cron` job in Postgres every 10 minutes for jobs nobody polls. Both cost zero minutes.
**The keep-alive does not use Actions** (H11): the Worker's daily cron calls `GET /health?db=1`.

## D8 Thesis is free, without accounts (owner, 2026-12-22)

**Pick: install and use. No sign-up, no plans. Later the only thing to pay for is a Deep Dive.** Razvan's words: "app is
free ... just install and use. no accounts", and his answer on the decision card: "Yes, start with the free part".
This replaces the Free and Pro split and widens D3: the app changes this needs are allowed.

- **Hidden ID.** On first open the app makes a random recovery code (26 characters, 130 bits) and calls
  `POST /auth/device`. Behind it is a normal Supabase Auth user, so `app.users.id`, tokens and every other route stay
  as they are (D6). The server works the login out from the code and stores no copy. The address on the row ends in
  `.invalid`, and email queries skip it: phones get push, never email.
- **New phone.** The code comes back from the phone's backup, or the user types it (`create: false`).
- **Old email accounts.** `POST /auth/device/link` turns the signed-in account into the phone's ID. The user id and all
  data stay; the email address and password go. The old `/auth/*` routes stay until no installed app uses them.
- **Everything free.** `_lib/store/access.ts` answers PRO for everyone, so no feature gate had to be rewritten and the app
  already on phones opens up too. `EVERYTHING_FREE=false` on the api brings the split back.
- **Deep Dives.** Since 2026-12-24 every supported US company can be built, and one person may start all of the 15 a day
  that everybody shares (`DEEP_DIVE_DAILY_CAP`). This is for the owner's tests. To lock it again, set the api secrets
  `DEEP_DIVE_BUILD_TICKERS` (for example `AAPL`) and `DEEP_DIVE_FREE_DAILY_LIMIT` (for example `1`). Set the daily limit
  before the app opens to others, and decide the list before sales open.
- **No AI in Deep Dives until the app is live** (owner, 2026-12-24), so each one costs nothing. The page did not show the
  AI texts anyway. How to bring it back: `deep-dive-test-engine.md`, part 0.
- **Useful without a Deep Dive.** `GET /v1/companies/:ticker` shows key numbers and filings read straight from the SEC, notes
  hang on the company (`app.company_notes`), and new-filing alerts no longer wait for a Deep Dive. The api reads the
  SEC itself (`_lib/sec`), so opening any company works at once. Optional api secret `SEC_USER_AGENT` (name and contact
  email, which the SEC asks for).
- **Only data we may show.** A free public app has no private-use excuse, so what has no licence is off by default:
  - Share prices (Massive's free plan is personal use only): stored, but no feature reads them until the api has
    `PRICE_DISPLAY_LICENSED=true` (`_lib/store/price_licence.ts`).
  - Index, VIX and credit levels (read through FRED, whose terms forbid storing them): gone from the live tape. It shows
    what the US offices publish themselves: the Treasury's 2 and 10 year yields, the Federal Reserve's broad dollar index
    (H.10, weekly) and the OFR Financial Stress Index (0 is normal, two days behind), which stands in for the VIX. The rest is
    named as left out.
  - Fund prices from IEX (owner, 2026-12-23, "Go on without asking IEX"): SPY, QQQ, DIA, IWM, GLD, USO and the eleven
    sector funds stand in for the share indices, gold, oil and the sectors. They come from the free day files of the IEX
    exchange (HIST), read by a job on GitHub each night (`jobs/data/run_iex.py`) and kept in `app.fund_closes_daily`.
    Always shown per fund, never as an index or a mix of our own, and always with a link to IEX's terms and its credit
    line (where each stands: D29). IEX could still object, so one switch takes them out: the api secret `IEX_FUNDS=off`
    (`_lib/store/fund_prices.ts`) stops the job, new issues and the funds in stored issues at once. So a sentence that
    rests on a fund price must name its symbol, IEX or "US shares" (`_lib/reports/fund_rows.ts` finds them that way).
  - The daily job reads real numbers since 2026-12-23 (`THESIS_DATA_LIVE=true`). An issue made of them has its own words
    (`_lib/evaluators/pulse/official_editorial.ts`) and is never compared with an older one, which holds made-up numbers.
  - The earnings calendar (Yahoo, personal use only): off in live mode until there is a source with display rights and
    `EARNINGS_CALENDAR_LICENSED=true` (`jobs/data/earnings_calendar.py`). The Today page takes its results dates from
    SEC filings and does not need it.
  - Publisher headlines (WSJ): only with `NEWS_PUBLISHER_HEADLINES=licensed`. Official feeds stay.
  - Macro numbers: live mode reads the Treasury and the BLS (`jobs/data/official_live.py`). It used to send made-up test
    numbers. Real GDP and the oil price are missing until there are free BEA and EIA keys. None of this runs until
    the repository variable `THESIS_DATA_LIVE` is `true`; until then the jobs still send test data.
- **Flood guard.** `POST /auth/device`: 30 calls a minute per IP, 60 new IDs an hour per IP, 3,000 new IDs a day.

## ADR list

The plan's ADRs 1-10 stay, with these changes. M5 writes them as real ADR files.

| ADR | Status | Decision |
| --- | --- | --- |
| 1 API host | settled | Supabase Edge Functions, one function `api` |
| 2 Language | settled | TypeScript API, Python data jobs |
| 3 Auth | changed | D6 |
| 4 Job queue | changed | Existing `jobs` table plus columns, dispatch, poll-time sweeper and `pg_cron` (C1) |
| 5 Long work runner | changed | D1 and D7 |
| 6 Contract | settled | Keep it; `contract.md` is the source |
| 7 Data | settled | Fresh start, no data migration |
| 8 Storage | changed | Supabase Storage for PDFs **and** report JSON bodies (N2), through its S3-compatible API |
| 9 Layout | changed | `supabase/` and `jobs/`; shared Deno code in `supabase/functions/_lib/`, not `packages/` |
| 10 Visibility | changed | Stay private. Going public publishes logs and history; it is not a quick fallback (N10) |
| 11 Front door | new | D2 |
| 12 Database exposure | new | Schema `app`, RLS on every table, no grants to public roles, pooler connections (C3, N4) |
| 13 Secrets | new | D5 |
| 14 Tests | new | Request-in Response-out handlers; tests next to new code; old tests stay until M5 (H8) |
| 15 PDF and Pulse | new | D4 |
| 16 Backup and keep-alive | new | Weekly encrypted dump workflow; Worker cron keep-alive; size alert (H11). The M0 dump covers schema `app` only. `auth.users` rows are not in it yet, and `app.users.auth_user_id` points at them, so M1 (owner of auth) adds an auth export to the recovery plan before real users sign up |
| 17 Rate limits and spend caps | new | `app.rate_limits` counter table, daily dispatch cap, LLM spend caps (N3, C2) |

## Free-tier limits checked on 2026-11-23

| Limit | Value | Source |
| --- | --- | --- |
| Edge Function wall clock (free) | 150 s; request idle timeout 150 s | Supabase docs, Edge Functions limits |
| Edge Function CPU per request | 2 s (async I/O not counted) | same |
| Edge Function memory / size | 256 MB / 20 MB bundled | same |
| Functions per project (free) | 100 (so previews `api-m1`..`api-m4` fit) | same |
| Edge Function secrets | 100 per project; names may not start with `SUPABASE_` | same |
| HTML from Edge Functions | Rewritten to `text/plain` without a custom domain (H2) | same |
| Outbound SMTP ports 25 and 587 | Blocked from Edge Functions; send email over HTTPS (Resend API) | same |
| Function-to-function calls | about 5,000 a minute per request chain | Supabase docs, recursive functions |
| GitHub Actions, private repo, Free | 2,000 minutes a month; each job rounded up to a whole minute | GitHub docs, Actions billing |
| Database size (free) | 500 MB; read-only above it (from the audit, not re-checked) | Supabase docs |
| Project pause (free) | after about 7 days without activity (from the audit) | Supabase docs |

Measured: the empty baseline database is 13 MB.

## Contract findings to keep in mind

From building `contract.md` (100 server routes, 47 Kotlin calls):

- **The app's paths sit at the root of the base URL.** HTML forms post to absolute paths and share and unsubscribe
  links are built from `PUBLIC_API_BASE_URL`. The Worker (D2) must serve the API at its root and rewrite to
  `/functions/v1/api/...`. Set `PUBLIC_API_BASE_URL` to the Worker URL.
- **Some work runs after the response** (Pulse dispatch, job complete push). In Edge Functions use
  `EdgeRuntime.waitUntil(...)` for it, inside the 150 s limit, or move it to the daily workflow.
- **Macro stress shows nothing in the app today.** `/v1/macro-stress/*` returns no numeric `score`, so the Kotlin
  parser drops it. M3 keeps the shape and reports it; fixing it is an owner decision (server field or app change).
- About 10 routes have no production caller (for example `/tickers`, `/v1/historical/coverage`, Google auth). They are
  marked "drop?" in `contract.md`. Nothing is dropped without the owner's yes.

## D9 A Deep Dive costs EUR 9.99, once per Deep Dive (owner, 2026-12-22)

Razvan's words: "price = 9.99 per deep dive of company (not per year)". **Built, switched off.** Nothing is for sale until
`DEEP_DIVE_SALES=on` and `PLAY_SERVICE_ACCOUNT_JSON` are set on the api, which waits for the owner.

- **Google Play Billing**, not Google Pay: Google requires it for digital goods. One product, `deep_dive`, bought again for each
  company. The price itself lives in the Play Console, not in the code.
- **The server decides.** The app sends the purchase token to `POST /v1/purchases/deep-dive`; the api asks Google, checks that
  the purchase was made by this ID (`obfuscatedAccountId` = user id) for this company (`obfuscatedProfileId` = ticker),
  stores it once (`app.deep_dive_purchases`, only a hash of the token) and then consumes it. In that order: Google
  forgets a consumed purchase, so a new phone gets it back from the server, through the recovery code.
- **One payment, one Deep Dive.** Opening the same one again is free. After new company results a new Deep Dive is a new
  purchase (our reading of "per deep dive"; easy to change in `createDeepDiveJob`).
- **A failed Deep Dive gives the payment back** to use again. Nobody is asked to pay for a company that cannot be built.
- **Free example:** Apple. `DEEP_DIVE_FREE_TICKERS` changes the list.
- **The app follows the server.** It shows no price and does not contact Google Play until `POST /jobs` answers 402
  `payment_required`. Then the build's screen becomes the offer, with Google's own price on the button
  (`ui/shell/DeepDiveCheckout.kt`, `data/PlayBilling.kt`). There is no second switch in the app.
- **The buying screen is four warning lights** (Razvan, 2026-12-25: "C only is amazing"). `GET /v1/purchases/deep-dive/:ticker`
  counts, with the report's own rules, how many of its four tests fail, and gives three of the company's numbers. The screen
  says how many lights are on, never which test: a red light's place in the row means nothing. It promises only what the
  report has, and sells without the preview too (`ui/screens/DeepDiveOfferScreen.kt`, `WarningLights.kt`).
- **Nobody pays twice.** The app never consumes a purchase, the server does. One that is not confirmed yet is sent again
  the next time the app opens, and its screen only offers "Check again".
- **A new filing makes an old report old.** Before a stored report is handed out, the api compares its date with the newest
  10-K, 10-Q, 20-F or 40-F at the SEC. A report made with test data (`test_data: true`) is never handed out again.
- **Refunds made in Google Play** (built 2026-12-26). Once a UTC day, while sales are on, the timer asks Google which
  purchases were given back (`_lib/billing/refunds.ts`) and marks them `refunded`. That Deep Dive can no longer be opened
  as a paid one. The service account needs the Play Console permission to see financial data; if Google refuses, the owner
  gets an alarm (D16). **When you refund somebody yourself, also choose "remove entitlement"**: as far as Google's help
  says, a refund without it is not in that list, and the person keeps the Deep Dive.
- **A lost recovery code does not lose a purchase** (built 2026-12-26). "Already bought it?" on the buying screen takes
  Google's order number and moves the payment, with its Deep Dive, to the new ID. At most 3 moves in 12 months, 5 tries an
  hour. Example: a new phone, no backup, code gone, but the receipt is still in the person's email. Whoever has the
  number can do this, so the terms say to keep it private.
- **One spelling per company.** BRK-B, BRK.B and "brk b" are the same company for payments, jobs and reports.
- **Not tested yet:** a real payment, refund or restore, which needs the product in the Play Console. Restore cannot be
  tried with a test buyer: a test payment is no proof, so its order number always answers "not found".

## D9 The new Today page (owner, 2026-12-22)

**Pick: one page with a short letter, the followed companies, and two weeks of dates that open a calendar, plus a
one-minute story of the same content.** Razvan chose it from mock-ups ("Start implementing").

- `GET /v1/today` answers the whole page. It uses only what we may show: SEC filings and numbers, and dates.
- **Results dates are expected, not known.** No free official source lists them. `_lib/sec/results_dates.ts` takes the
  same quarter last year plus 52 weeks and marks it `confirmed: false`. The app says so on every such date.
- **Economy, world and market dates are kept by hand** in `_lib/today/calendar_data.ts`, checked at the Fed, BLS, BEA,
  ECB and NYSE. They run to `CALENDAR_UNTIL` (30 June 2027). Add the next half year before the end of May 2027.
- The letter is put together by fixed rules from that data. No AI text and no news headlines.
- **Sales by quarter come from the same SEC numbers, and a gap is better than a guess** (`_lib/sec/sales_quarters.ts`).
  No report gives the fourth quarter, so it is the year minus its first nine months. A quarter is only compared with the
  one a year before when both have the same SEC tag, are counted the same way and are equally long (13 against 14 weeks:
  no growth shown).
- **A bank's fees are not its sales.** Many banks tag only their fees as revenue from customers. Where a company also has
  interest, premiums or another total worth 5% or more of that, only the `Revenues` tag counts. Without it, `sales` is null.
- The quarters are kept inside `company_sec.key_numbers` (no migration). Older copies are read once more when they are due.
  The filing sweep sends the news of all companies first and reads numbers only for companies with checks (D23).

## D10 The seal and the plasma globe (owner, 2026-12-25)

**Pick: the gold seal is the Thesis icon, and a golden plasma globe shows while a Deep Dive is being made.** Razvan chose
both from mock-ups ("Yes, build it").

- Every icon file is drawn by `apps/mobile/android/branding/scripts/generate_seal_icons.py`; the app draws the same seal
  in `ui/screens/ThesisSeal.kt`.
- The globe (`ui/screens/PlasmaGlobe.kt`, its movement in `ui/globe/PlasmaField.kt`) says nothing about how far a build is:
  the stages under it do, from the server's status only.
- A build can be ready in 8 seconds. So a finished one keeps its screen for about two seconds, and the globe is seen
  becoming the seal before the report opens (`GlobeTokens.SEAL_SHOWN`).

## D11 Scenario Stress scores come from yearly reports (owner, 2026-12-25)

**Pick: every score is a fixed sum on figures from the company's own yearly report at the SEC, shown next to the score.**
Before, a score was a starting value per scenario, a hand-made list of "leaders" and a small random-like part. Razvan
said yes to replacing it.

- The figures are in `_lib/sec/stress_facts.ts`, the sums in `_lib/research/scenario_scores.ts`. There is no random part
  and no list of names. The line under each bar gives the figure, and its source is the report itself.
- AI excitement fades: three-year sales growth (only where the SEC's industry code is technology) and how much more of its
  sales a company spends on equipment. **No report gives "sales from AI" as a number, so this is exposure, not a forecast.**
- Rates: interest against operating profit. Recession: the worst year for sales since 2008, and the margin. Dollar: the
  share of profit made abroad. Oil: fuel against operating profit, or only the margin when no fuel cost is given.
- No figure means no score, and the run says for which names. Banks and insurers have none for rates, recession and oil.
- The figures are kept inside `company_sec.key_numbers` (no migration), like the sales by quarter in D9. A run reads at
  most eight companies itself; names left over are named in the run, which is then `degraded`.

## D12 Research tools the user sets up, and a DCF calculator (owner, 2026-12-25)

**Pick: every Research tool can be changed by the user, and a DCF calculator is the fourth tool.** Razvan asked for all
three tools to be "customizable", for comparing up to 5 companies, and confirmed the fourth one ("Yes dcf").

- **Choices stay on the phone** (`model/ResearchSettings.kt`, in `SessionStore`). No table and no account data. "Back to
  normal" or "Start over" is always one tap away, and a changed score says that it is the user's own mix.
- **Compare**: up to 5 companies and any of 14 numbers. A company without a Deep Dive is compared on `history` from
  `GET /v1/companies/:ticker`: the same SEC figures a Deep Dive starts from. Money in two currencies gets no median.
- **Scenario Stress**: each scenario has a size (`_lib/research/scenario_shocks.ts`). Without a choice the scores are the
  ones from D11. The size scales the figure from the yearly report, never the score itself.
- **Macro Stress**: the score is the plain average of its inputs, so the phone works out the user's weighted average itself,
  for each day of the chart. Alerts and the Pulse keep using the normal score.
- **DCF calculator**: `model/Dcf.kt` is the Deep Dive's sum (`_lib/reports/deep_dive_v2/dcf.ts`) in Kotlin, and `DcfTest` holds both to
  the same results. Change one, change the other.
- **The user types the share price.** The price feed is licensed for our own use only, so the calculator never shows one.
- It shows a value from the user's own guesses and says so. Whether the app may show a value at all without a licence is
  still a question for a lawyer, as for the value range in a Deep Dive.
- Buying back or issuing shares only changes the number of shares. The cash it costs or brings is not in the sum, and the
  line under the slider says that.

## D13 One set of everyday words in the app (owner, 2026-12-25)

**Pick: the app uses the words of `docs/app-redesign/WORDS.md`, and every action sits where a person needs it.** Razvan
asked for an audit of how easy the app is to understand for someone new, and approved the new words ("Yes, use the new
words").

- **A report is what a company publishes. A Deep Dive is what Thesis writes about it.** Names are Companies, the Inbox is
  Alerts, Macro Stress is Market pressure. Shared words are in `ui/copy/Words.kt`; the lint rule `copy-old-word` keeps the
  old ones out.
- **Only the words on the screen change.** Class names, saved keys, API fields and the notification channel id stay.
- **One Compare page** for every way in: 2 to 5 companies, any US company.
- **A text says only what is true.** No result is not "no effect", and a missing number is not a zero. Switches of alerts
  that the server sends to nobody are hidden (`AccountCopy.NOT_SENT`).
- **The server uses the same words** in alerts, emails, the Morning markets PDF and the stress test texts
  (`_lib/words.ts`). No table changed: the stored stress test rows still say "your names", and `rows.ts` reads them as
  "your companies". The text inside the Deep Dive web page is a later step.

## D14 A removed company also leaves Research (owner, 2026-12-26)

**Replaced by D20, except the chart in Compare:** Research shows every Deep Dive again, and "Clear" is gone.

**Pick: a company the person removes from Companies is no longer listed in Research, and nothing of it is deleted.**
Before, someone who removed every company to clean up still saw them there.

- **Where it goes:** "Opened recently", "Continue reading" and the lists that Compare, the Stress test and "What is it
  worth?" offer leave it out. Its Deep Dives stay in All Deep Dives and its notes in Notes, because a Deep Dive is
  something a person will pay for.
- **How it comes back:** follow it again, open one of its Deep Dives or get a new one. A page that the app loads again by
  itself after a restart does not count. The search field in Research always opens a Deep Dive the person already has, also
  one of a removed company: it never offers to get it a second time.
- **"Clear"** empties "Opened recently" and lets the tools forget the companies the person does not follow. It is the way
  out for companies removed before this version.
- **On the phone only** (`ResearchSettings.removed`, `recentClearedAtMs`): no table changed, and "delete my data" clears it.
- **The chart in Compare shows the number the person picks** (`ui/screens/CompareChart.kt`), kept on the phone too. Growth
  is drawn only when every amount is above zero, and amounts only when all companies report in one currency.

## D15 An old app can be told to update, and people can reach us (owner, 2026-12-26)

**Pick: three small things a public app needs, built before the first store upload.** Asked by the owner after the
launch check of 2026-12-26 ("Starting improving and solving where the case is").

- **Update switch.** The app sends its version number on every call (`X-App-Version`, the Android `versionCode`). When
  the api secret `MIN_APP_VERSION` holds a higher number, the server answers **426** `update_required` and the app shows
  one page: "Update Thesis" with a button to Google Play. Example: version 12 has a bug that loses notes, so
  `MIN_APP_VERSION=13` stops every older app until it is updated.
  - Not set, zero or not a number: the switch is off. This is the normal state.
  - A call without the header passes, so web pages, the Worker timer and the data jobs never see it. The versions on
    phones before this change send nothing and cannot be stopped this way.
  - `/internal/*` routes with the internal token are never checked.
  - The app header must not start with `x-thesis-`: the Worker drops those from visitors.
  - The update page goes away by itself when a call works again. The app asks once (`GET /health`) each time it comes
    back to the screen, so a limit that was set by mistake and then lifted does not keep anyone out.
- **Report a problem.** Settings > Help and legal > "Report a problem" sends up to 2000 characters to
  `POST /v1/feedback/app`. The message lands in `app.user_feedback_queue` (`feedback_type = 'app'`) with the app and
  Android version. Five messages an hour for one hidden ID, counted and stored in one locked step so calls sent
  together cannot pass it. There are no accounts, so we cannot answer unless the person writes an address in the
  message; the screen says so. "Delete my data" removes the messages too.
- **Home and help page.** `GET /` and `GET /support` say what Thesis is, link the legal pages and the delete page, and
  say how to reach us. Two optional api secrets fill them in: `SUPPORT_EMAIL` and `PLAY_STORE_URL`. Without them the
  pages point to "Report a problem" and show no store button. `SUPPORT_EMAIL`, `OWNER_NAME` and `OWNER_ADDRESS` also
  fill the legal pages. They stay out of the code because the repository is public.
- **Not here:** forcing an update for one country or one phone model, and a softer "an update is ready" hint. Google's
  own in-app update screen can be added later if needed.

## D16 The owner can see how the app is used and is told when something breaks (owner, 2026-12-26)

**Pick: one private page with numbers, and alarms on the owner's phone. No tracking tool, no paid service.** Same ask
as D15. The numbers come from tables the server already keeps, so the app sends nothing new and the privacy text stays
true.

- **The page.** `GET /owner` asks for a key. `POST /owner` with the right key shows: hidden IDs (all, new today, 7 and
  30 days), phones that used the app (today, 7 and 30 days), phones with alerts on, 14 days in one table, Deep Dives
  (started today against the daily limit, done, failed, usual wait), how fresh the data is, alerts sent, database size,
  the newest 30 messages from "Report a problem" and from Deep Dive feedback, and what needs the owner right now.
  - The key is the api secret `OWNER_PAGE_KEY`, at least 24 characters. Not set or shorter: both routes answer 404.
  - The key travels in the form body, never in the address, so it is not kept in logs or browser history. The page is
    never cached. Wrong tries are limited like logins. A wrong key is logged without the key.
  - "Used the app" means a line in `audit_events` that a person's action wrote. Lines written by jobs
    (`BACKGROUND_EVENTS` in `_lib/ops/numbers.ts`) do not count. Example: a phone that only got its Deep Dive finished
    by the job overnight is not active that day.
  - Two numbers for the test with real people (2026-12-26). "Came back": of the hidden IDs that were new between
    five weeks and one week ago, how many used the app again a week or more after that. "Would pay": the answers to one question at the end of a
    Deep Dive, "Would you pay €9.99 for this?" with yes, maybe or no and a free comment, one answer per person and report
    (the page counts each person's newest one). An answer is not a purchase, so read it as a hint.
  - Days are the owner's days: `OWNER_TIME_ZONE`, default `Europe/Bucharest`.
  - Code: `_lib/ops/numbers.ts` (the queries), `api/features/web/owner.ts` and `owner_page.ts` (the page).
- **The watch.** Every timer call (`POST /internal/timer`) also looks for problems (`_lib/ops/watch.ts`):
  a morning job that GitHub refused to start, Morning markets an hour late, 3 or more failed Deep Dives in a day, the
  daily Deep Dive limit reached, the database at 400 MB of 500, and a new "Report a problem" message.
  - One problem gives one alarm. Sent alarms are remembered as `ops.alarm_sent` lines in `audit_events`, so the next
    call does not repeat them. An alarm that could not be sent is tried again at the next call.
  - A watch that breaks never breaks the timer.
- **The alarm.** One POST of plain text to the address in the api secret `ALARM_URL`. It is made for a free ntfy topic
  (`https://ntfy.sh/<a long random name>`): the ntfy app on the owner's phone shows it as a notification. Not set: no
  alarm, and the page says so.
  - An alarm never carries what a person wrote, or an ID. Example: "Thesis: a new message from a person. Open the
    numbers page to read it."
  - A test message. The first look after an address is set sends "Thesis: alarms are on", and the first look of each
    later month sends it again. An alarm path that is silent for months can break without anyone seeing it: a wrong
    address, or an app that was removed. With the test, the owner sees it the same day or at the start of the month.
  - Why not the app's own push: there are no accounts, and the owner's hidden ID changes each time he clears the app.
    Why not email: the project has no email sender for general mail.
- **When the server itself is down.** It cannot report that. So the Worker makes the timer call once an hour, all day
  (cron `5 * * * *`). An answer other than 200 or 502 is tried again after 30 seconds. If that fails too, the Worker
  posts the alarm itself, to the Worker secret `ALARM_URL`. At most one an hour.
- **Not here:** crash reports from the phone, and counts per screen. Both need a tool inside the app and a change of the
  privacy text. Google Play shows crashes for store installs by itself.

## D17 People set their own checks, and our numbers are held against the reports (owner, 2026-12-26)

**Pick: the improvements from an outside audit that fit a free app.** Razvan's words: "Plan and then deliver". Not taken
from the audit: a subscription, because D9 says one payment per Deep Dive.

- **Your checks.** On a company's page a person sets up to 5 lines, such as "operating margin above 40%". After new
  results Thesis holds each line against the SEC numbers, shows "Holds", "No longer holds" or "Does not hold" with the
  quarter before, and sends one alert per company and period. Example: Microsoft's margin was 49.8% in the quarter to September 2026, so that line
  holds. There are six measures: growth of sales and of profit, three margins, and free cash flow.
  - Fixed rules on official numbers, no AI. A number the company does not report is "not reported", never a guess.
  - Only totals are possible. "Azure growth above 30%" is not: the SEC's number files have no figure for one product.
  - Exactly on the line holds. The alert uses the switch for new reports (`filing_change`), so there is no new switch.
  - Code: `_lib/checks/`, `api/features/companies/checks.ts`, table `app.company_checks`.
- **Honest warning lines.** A Deep Dive lists warning lines, and nothing looked at most of them. Now each one says who
  looks: "Thesis watches" or "Check yourself" ("Check this yourself" in the app). Only changes of the story's score are
  watched, and prices once there is a licence for them.
- **Our numbers against the reports.** `jobs/accuracy/` compares the yearly figures with the lines printed in the filed
  report, and lists what changed when the reading rules change. Run it before and after each change to
  `src/fact-pack/`. State and results: `jobs/accuracy/RESULTS.md`.
  - The SEC's number files can be weeks behind the report (Exxon, PG&E in 2026). The app then says that a newer report is
    out, and Thesis looks once a day until the numbers are there.
  - The rules fixed that day: debt from the parts a company prints; all the sales of banks and utilities and not only
    their fees; not the figure named "Revenues" when the same report shows that it is a part (NetApp, Autohome, Zions);
    no gross margin from a part of the costs (UnitedHealth, McDonald's, Chevron) or above 100%; twelve months to March are
    not a fiscal year (JBT Marel's years were named three too high); a year that ends on 3 January is the year before.
  - When the names in the file do not settle a figure, it stays empty.
  - The comparison with the printed pages then found more: the debt due this year counted twice (IBM, GE HealthCare), profit
    with the part of other owners in it (Tenet, Simon Property), Verizon's money spent on plants missing, short-term
    investments missing (Nike), and locked-away cash counted as cash (Chevron, American Airlines). All corrected.
  - It also led to a mistake in older years: a report repeats only the wider totals for its third year, and the newest
    report won. So cash (Apple, Amazon) and equity (Exxon, Walmart) were too high in all but the last two years.
  - The printed pages open only for callers with a real contact address (`SEC_USER_AGENT`). Never make one up. The
    workflow `rebuild-accuracy`, started by hand, uses the owner's.

## D18 Boss trades and share prices, both from the SEC (owner, 2026-12-26)

**Pick: two free sources that the app may show to others.** Razvan's words: "Go" for boss trades, and "Yes, build it
like this" on the mock-up of the price chart. Files of the US government are free to use and to show.

- **Boss trades.** Bosses and board members report purchases and sales of their own company's shares (SEC Form 4). The
  company page counts the last twelve months by job. Example: "Chief executive (CEO). Sold twice: 90,361 shares for
  $25M. All planned in advance."
  - Only real purchases and sales (codes P and S), not shares received as pay. Never a person's name or address: neither
    is stored.
  - The reports are read when somebody opens the company, 24 a call, and kept in `app.company_insider_reports`.
  - sec.gov refuses callers without a contact address. Until the api secret `SEC_USER_AGENT` holds one, the section is
    not shown. Off-switch: `BOSS_TRADES=off`.
- **Share price.** Twice a month the SEC publishes a file ("fails to deliver") that also holds closing prices, 2 to 5
  weeks old. `jobs/data/run_sec_prices.py` reads ten years of them (about 300 MB, one minute) and keeps one price a month
  for about 5,100 companies in `app.company_month_prices`.
  - Every price shows with its day, and with the words "This is not today's price".
  - The files carry a licensed security number (CUSIP). The job uses it in memory to follow a company through a new
    symbol. It is never stored, sent, logged or shown.
  - The prices are not corrected for share splits. A jump counts as a split only when the company's own reports show it
    (share count or named split). A jump that nothing explains cuts the older prices off: better a short chart than a
    wrong one.
  - Three-for-two splits need the closest look: a company that sells many new shares after a price jump looks the same
    (GameStop, May 2024). The share count must jump once and by exactly half.
  - Everything is worked out again on each run, so a mistake never stays. After a change of the rules, `RULES` in
    `run_sec_prices.py` goes up by one and the next run loads everything again.
  - "Price against yearly profit" is a fact about the past, without "cheap" or "expensive". It is left out for foreign
    companies (one US share can stand for several) and for classes of shares with another profit per share.
  - A new Deep Dive keeps the prices of the day it is made (`month_prices`, chapter 08). The sentence that compares price
    and value in chapter 01 stays off until a lawyer has looked.
  - Off-switch: `SEC_PRICES=off`. Prices of IEX and Massive stay apart from these.

## D19 New company stories every Sunday, written by an AI (owner, 2026-12-26)

**Pick: one short story a week about every company a person has a Deep Dive for, written by a paid AI.** Razvan asked for
"some weekly run that ads new stories about the companies in deep dives", and chose "AI writes them, paid" on a card. This
is the one place where the AI runs before the app is live; Deep Dives themselves still make no AI calls (D8).

- **In the app:** a button on Today, "This week's stories", under the one-minute story. One full-screen page per company,
  the last four weeks. `GET /v1/stories`, table `app.company_stories`. A company that is only followed has no stories.
- **One story per company, shared.** A thousand people with Apple need one Apple story, so the cost follows the number of
  companies, not of people.
- **Two kinds, in turns.** *From the numbers:* fixed rules (`_lib/stories/facts.ts`) pick a fact and work out every
  figure, the big number and the bars; the AI only finds the words. Example: "Apple keeps 28 cents of every dollar it
  sells." *From the report:* the AI finds one thing in what the company's management wrote in its newest report.
- **What is checked before a story is stored** (`_lib/stories/check.ts`, `jobs/stories/writer.mts`): every number stands in
  the source with the same unit; words such as "doubled" or "highest" too; a rise is not told as a fall; no advice; only
  everyday words. A story from a report must also give the whole sentence it rests on, letter by letter, and its numbers must
  stand next to that sentence. Then the AI is asked again, as an editor that sees only the story and its source, whether
  the one says what the other says. A refused story goes back once with the reason, then the other kind is tried, then the
  company has no story that week.
- **What can still slip through:** a wrong claim without a number that the editor misses. So each page says that an AI
  wrote it and links the report.
- **When:** Sundays at 07:00 UTC, started by the morning timer (`_lib/jobs/timer.ts`). The owner said yes on 2026-12-26, after
  two tests of 9 stories, each for less than one US cent.
- **No news.** Companies give new numbers every three months. In between a story tells something not told yet. A fact comes
  back after half a year at the earliest, and only when nothing else is left.
- **Money:** the run stops at `STORIES_MAX_USD` ($0.25; an answer without a price counts as half a cent), and needs `DEXTER_ALLOW_PAID_MODELS=true`.
- **To stop it:** disable the workflow `rebuild-stories`. Stories already made stay in the app for up to four weeks.

## D20 Deep Dives always stay, Companies fills itself, one note for several companies (owner, 2026-12-26)

**Pick: a Deep Dive can never leave Research, and it puts its company on Companies.** Razvan's words: "the deep dives cant
never be removed bc people paid for them always will be there". This replaces D14 for Research.

- **Companies** = every company with a Deep Dive plus every company the person follows. One without a Deep Dive carries
  the label "Get a Deep Dive". Any company can be removed: its alerts stop, its Deep Dives and notes stay.
- **A removed company does not come back by itself.** Asking for it by name in Research, or getting a new Deep Dive on it,
  puts it back. Only reading an old Deep Dive does not. The list of removed companies is on the phone
  (`ResearchSettings.removed`), so after a reinstall a removed company with a Deep Dive comes back once.
- **It is the same list as before** (`/watchlist`, at most 50 companies), so what the app adds also gets alerts. When the
  list is full, nothing is added and the Deep Dive is in Research as always.
- **Research** shows the last five under "Your Deep Dives" and has no "Clear". All Deep Dives has a search field and
  filters for year and for full year or quarter (`ui/screens/HistoryScreen.kt`).
- **One note, several companies** (his pick on a card). A note names another company as `$TSLA` in its own text
  (`model/NoteLinks.kt`): "Add a company to this note" writes it, typing it works too. The note then shows on that
  company's page and under it in Notes; tapping a company in the note opens it. There is no second store and no server
  change, so a link travels with the note to a new phone and into the export.

## D21 A Deep Dive on one quarter or one year, and Compare like with like (owner, 2026-12-26)

**Pick: the person chooses the period.** Razvan's words: "one should be able to pick which one it wants (quarter 1, 2, 4
etc, year 2024, year 2025 etc)" and "quarter company A vs quarter company B, or year vs year, including same company year 1
vs year 2". On a card he chose **one period only**: EUR 9.99 opens one period of one company. Apple 2025 and Apple 2024 are
two payments, and so is each quarter. Sales are still off (D9).

- **Label.** `YYYY-FY` or `YYYY-Q1` to `YYYY-Q4`, in the company's own fiscal year (`_lib/reports/period.ts`). It is the
  third part of a report's fingerprint, `period` in `POST /jobs`, `filing_period` in `GET /reports`. No period means the
  newest one, so older app versions keep working.
- **As known then.** A Deep Dive on an older period uses only what the company had filed up to that period's own report.
  Apple 2024 says nothing about 2025. The builder reads the SEC files cut off at that day; it has no second set of rules.
- **Real quarter numbers.** A quarter is worked out from the company's reports: Q2 = six months minus three, Q4 = the year
  minus nine months, always with the same SEC name for the number. Otherwise there is a gap, never a guess.
- **An older period changes nothing around it.** It never counts as the company's newest Deep Dive: no alerts, warning
  lines, Pulse, monitor or coverage from it (`reports.is_current = false`).
- **Compare.** A table holds years only or quarters only. One company can stand in it with several periods.

## D22 Every Deep Dive is checked against the printed report (owner, 2026-12-26)

**Pick: a second program reads the company's own report before a Deep Dive is delivered.** Razvan's words: "i am afraid of
how figures are presented in the deep dives. [...] we cannot ask money for wrong figures. we need a checker". Every number
in a Deep Dive comes from the SEC's data file, where Thesis has to pick the right name for "sales" or "debt". The check
opens the same report the way the company printed it and finds the line by its words, without knowing which name was picked.

- **Which reports:** the one the Deep Dive is about, the newest yearly one, the quarters of the last year and older yearly
  ones, at most eight, plus at most three when a figure differs and was taken from another report. For an older period only
  reports from before its day. It takes at most a minute.
- **What it says of a number:** *same* as printed; *worked out* (printed in parts: a fourth quarter is the year minus nine
  months); *different*; or *not found*, when no line is surely this one. When in doubt it says "not found", never "same".
- **A number that differs is not shown,** and nothing is worked out from it: no margin, chart, value or sentence.
- **When a Deep Dive is refused** (`_lib/figure_check/rule.ts`, one constant, `STRICTNESS`):
  - `main` (his pick on a card, "Main numbers must match"): sales, profit, profit per share or cash from operations
    differs, for the period asked for, the same one a year before, or the two newest years. For a company on sale also
    when one of these could not be found, when the report has it and we do not, when the SEC has no numbers of that period
    yet, or when no report could be opened.
  - `all`: any number that differs. `warn`: only when no report could be opened, for a company on sale.
  - A free Deep Dive that could not be checked is delivered, and says at the end that it was not checked.
- **The server decides.** The runner uses the rule first, `completeJob` uses it again. A refused job fails with a plain
  message and the payment stays unused. A stored Deep Dive that was not checked is never sold.
- **Own sums, always, without the SEC:** four quarters add up to the year, gross profit is not more than sales, cash flow
  minus equipment, dates and lengths.
- **On the page** (Razvan: "without the not checked lable. just a small "!" maybe, and end of page legend"): a small "!"
  after a number we could not confirm, in the header, the cards and the tables; not in sentences and drawings. The end of
  the page says what "!" means, "41 of 44 numbers checked against the printed report" with links, and what was left out.
  When nothing could be checked there is no "!", only that sentence. Older Deep Dives look as before.
- **No payment is asked for** a period whose report is from before 2011, nor for a Deep Dive that the check refused the last
  time. The failed job is the memory, there is no table for it. It ends with a new report of the company, a change of
  our rules (`FIGURES_FIXED_AT`), or a run that passes; when the SEC only did not let us open the report, or does not have
  its numbers yet, after a day. A free Deep Dive that was delivered but not confirmed counts as refused once it costs money.
  Somebody who had paid already can try again at any time.
- **Still open before sales start:** the first buyer of a period is also its first check. If it is refused, the payment
  stays good but fits that period only, and there is no refund by itself. Either check before the payment, or give the
  money back.
- **Counted anew.** When a company sells or splits off a part, it gives its older sales again without it. Years and
  quarters say how often that happened since (`recounted_since`), and the page works out growth only between two that
  were counted the same way.
- **AI texts** (off, D8) get only numbers that are in the checked pack.
- **What it cannot see:** a wrong number the company itself put in its report, and reports from before about 2011, which
  have no such pages. Those are never sold.
- **The newest report counts.** Sales, profit and cash from operations have to match the newest report that prints that
  period. An older report cannot confirm them, because the amount may have been corrected since. Profit per share stays as
  first reported.
- **Over many companies:** the workflow `rebuild-accuracy` runs the same check (`jobs/accuracy/README.md`). Over the 500
  largest on 27 December: 1,802 of 1,946 Deep Dives would be sold, the others are refused (`jobs/accuracy/RESULTS.md`). Run it
  again before sales go on.
- After a change of what a figure is, move `FIGURES_FIXED_AT` (`_lib/sec/company.ts`) to a moment after it is live.

## D23 What the customer stress test changed on the server (2026-12-27)

- **Search** compares names without punctuation, "&" is "and", a leading "$" is dropped. The order: exact symbol, nickname,
  exact name, name starts with it, a later word starts with it, the rest. Plain shares come before funds; preferred shares,
  notes, units and warrants come last. Example: "Visa" gives Visa, then Grupo Televisa. Nicknames ("Google", "Coke") are a
  list in `_lib/store/ticker_nicknames.ts`.
- **Two phones, one note.** The app may send `base_updated_at`, the time of the note it last saw. If the note changed since,
  the server answers 409 `note_changed` with the stored note and writes nothing. An app that does not send it works as
  before: the last one wins. `updated_at` of notes now has six decimals.
- **Limits** (replaces the numbers of D8): 120 calls a minute for each address on `/auth/device` and on `/auth/refresh`, 600
  new IDs an hour for each address, 20,000 new IDs a day for the whole app (as in the code since D8). An IPv6 home counts as
  one address (its first four groups). Password and owner key tries stay at 10 a minute.
- **Two more alarms** (D16): half of the new IDs of a day are used, and 60 days before the calendar of Today ends
  (`CALENDAR_UNTIL`).
- **The log of what the app reads** gets one line a day for each person and kind (`_lib/store/audit.ts`), not one for each
  call. The numbers on `/owner` stay the same: they ask who was there on a day. "Came back" now counts in whole days.
- **Holdings files** may use semicolons or tabs between the cells and a comma in the numbers. A file that can be read in two
  ways is refused with the reason.
- Broken JSON and an address that is no text answer 400, not 500. Zero characters are left out of texts.
- **One payment per Deep Dive** (D9): a second purchase of the same company and period is refused with 409 `already_paid` and
  not confirmed, so Google gives it back in about three days. Refunds are read once a day, also while sales are off.
- **Starts of a run** (D7): one that did not begin gives its place of the day back, so there can be more than 15 tries on a
  bad day, 60 at most. Paid Deep Dives are not counted.
- **Alerts:** the alert is stored first and pushed after that, so nobody is told twice. A push that was cut off is not sent
  again; the alert stands in Alerts.
- **One reader per company at the SEC.** While somebody reads a company, the others get the copy from before, or wait at
  most 8 seconds. When the SEC does not answer, nobody waits in line.
- **A symbol that moves to another company** starts empty: no figures, Deep Dives or payments of the old company.

## D24 The sceptic before you buy (owner, 2026-12-27)

Razvan: "facem doar cu scepticul de dinainte de cumpărare", "să arătăm doar munca reală, fără numere inventate". No AI in it.

- **Free, on the company page** (`GET /v1/companies/:ticker/before-you-buy`): how many of the
  four warning lights are on; one fact when we have it (the share of the largest customer); and the questions the Deep Dive answers.
- **Which light is on stays in the paid report** (Razvan, on a card: "No, only how many are on"), as D9 says. The reply does not
  hold the name either, so nobody can read it from there.
- **A question is shown only when the stored numbers answer it.** A bank has no unsold goods, so nobody asks about them there.
  The largest customer is known for 35 of 100 large companies (`jobs/accuracy/BEFORE_YOU_BUY.md`). We never say that a company
  has no large customer unless its report says so.
- **The Deep Dive opens with "Let us disagree"**: the strongest argument against the company by fixed rules
  (`_lib/before_buy/argument.ts`), the evidence that weakens it, and the line of the next report that would settle it. The same
  rules pick the free questions and write the chapter, so the two cannot differ. No strong argument: the chapter says so.
- **"What if the largest customer orders a fifth less?" is a sum, not a forecast**: a fifth of its share of last year's sales.
- **"Research completed" counts what the program did**: reports opened, numbers checked, years read. Each count comes from the
  stored check (D22). No waiting that is not real, no rounding up.
- **Unsold goods and unpaid bills are figures of the fact pack** (`inventory`, `receivables`) and go through the number check
  like the others. One that differs from the printed report is left out, and so is the argument that rests on it.
- A Deep Dive from before this decision opens as it was, without the chapter.
- Not in it: how much growth the price expects (a lawyer first), AI texts, promises of the management, forecasts of analysts.

## D25 Investment Autopsy: what happened since I bought (owner, 2026-12-27)

Razvan: "building this : Investment Autopsy as well , with a very nice tempplate and AI help. rest we can skip for now."

- **The question.** Somebody bought a share and it fell, or rose. The page rebuilds the time in between: what changed in the
  numbers, what people pay for them, which warning signs could be read on that day, and what came only later.
- **No hindsight.** The SEC says for every number when it was filed. "Then" is read only from what was filed before the day of
  the purchase, with the same rules as today's numbers (`_lib/autopsy/snapshot.ts`). A later correction does not get in.
- **The price in two parts.** Price = profit per share x what people pay for $1 of it ("the price tag"). With a loss, or a
  profit that moved more than three times, sales per share stand in. A foreign company, shares that do not fit, or a missing
  number: no split, and the page says why. It is a sum about the past, never a word on what a share is worth.
- **Six warning signs with fixed lines** (`signs.ts`): sales down more than 1%, profit down more than 10% or a loss, margin
  down 2 points, less than $80 of cash for each $100 of profit, more than 4 years of spare cash to pay the debt, 1% more
  shares. Read once for the day of the purchase and once for each report since.
- **News** are the kinds of Form 8-K that change something for an owner, by kind and day, with a link. The form does not say
  how bad it was, so the page does not either.
- **Prices** are the monthly ones of the SEC (D18), or what the person types: the price paid, and today's price.
- **AI** (owner: "Yes, at most $5 a month"): the AI already paid for (OpenRouter) tells the finished page in a few sentences
  with one question to take along. It works out nothing. Numbers, sizes and forbidden words are checked, then a second
  question checks the meaning; two refused texts and the page keeps its fixed sentences. It gets the company's numbers and
  how far the price moved, never the person, the day, the price they typed or their reason. Money is taken from
  `app.ai_spend` before a question and settled after it, so many people at once cannot go over the month's limit. Secret
  `OPENROUTER_API_KEY` of the api; `AUTOPSY_AI=off` switches it off, `AUTOPSY_AI_MONTH_USD` changes the limit.
- **Free for now.** Private, deleted with the person.
- **Several purchases of one company** (owner, 2026-12-27: "yes agreed"): each day has its own page, 20 for a company at most
  (`app.company_purchase_days`). No page adds them up, because Thesis does not ask how many shares somebody has. The first
  table, `app.company_purchases`, was never filled and is not used any more; dropping it needs the owner's yes.
- **Left out on purpose:** what managers promised (it stands only in old press releases, and many companies promise nothing),
  what analysts expected (costs money), dividends and taxes.
- After a change to what `snapshot.ts`, `states.ts` or `events.ts` read, raise `RULES` in `_lib/autopsy/read.ts`.

## D26 A Deep Dive shows only what it has (owner, 2026-12-27)

Razvan: "pls remove all not needed labels from the report that customers must not see."

- **No list of what is still to be built.** "Not in this report yet", "Needs an end-of-day price feed", the chapter about
  countries, the empty one about price patterns, licences and costs of sources, and the names of data tags are gone. A
  chapter or a card without data is left out. This also holds for Deep Dives made before: the page is drawn when it is opened.
- **What stays:** sources, dates, the small "!" with its legend (D22), and an honest line when the company itself does not
  report a number.
- A test (`OUR_WORDS` in `render_test.ts`) fails when such a word comes back.

## D27 The share price of the day a report came out (owner, 2026-12-27)

Razvan: "We need any price at some point and build on it but at least no more than 1 day (for the day of the latest
report) not live."

- **Source:** the SEC's files that already give the monthly prices (D18). `app.company_month_prices.days` keeps every day
  they hold. They do not hold all days: of 2,266 reports of 250 companies, 38% have a price of the very day and 67% one
  within one trading day (84% for the 50 largest companies).
- **At most one trading day away** for the report on the page (`MAX_AWAY` in `_lib/sec/day_prices.ts`); otherwise the page
  has no such price. The reports of the year before, shown beside it, may be up to five days away. Each price has its day.
- **Added when the page is opened** (`_lib/reports/share_prices.ts`), also to Deep Dives made before: the SEC publishes a
  price two to five weeks late. All other figures stay frozen.
- **Facts only:** the price, its change between reports, and how many times the yearly profit it was. It is not put into
  the price box by itself, so the page does not say on its own whether a share is above or below the model's value: that
  waits for a lawyer (D18, D24). The reader can type it.
- Not possible from this source: daily candles, volume, a price of yesterday.

## D28 Price action in every Deep Dive (owner, 2026-12-28)

Razvan, on real examples: "yes full add and implement. will always difffer depending on context and chart ofc". Before that:
"when no chart available we use one [...] where a line goes up or down as price goes", and "some 3,4 ideas with the analysis
as per price action", beside what was already there.

- **The card** "price action" opens the charts of the chapter "Share price": the month before the report when enough of its
  days are known, else a line of one price a month over the year before it with up to four patterns, else one sentence.
  Rules: `docs/deep-dive/SPEC.md` section 5.
- **Source:** the closing prices of the SEC's files (D18, D27), free. Measured: about 20% of company months have enough
  days, and about 80% of companies have enough months for the line.
- **Added when the page is opened** (`_lib/sec/action_prices.ts`), also to Deep Dives made before. A new report first shows
  that the prices still come, because the SEC publishes them two to five weeks late. The line can become the month later.
- **Nothing from the report's own day or after it,** on the share count of then.
- **It describes, it does not predict,** and never says what to do. The same rules find patterns in prices made by chance; the
  card says so. The patterns are written in our own words; the book is not in this repository.
- `SEC_PRICES=off` switches it off with the other prices.
- Open: a price for every day needs a paid feed or IEX (his choice).

## D29 The market page: news for everybody, no labels about ourselves (owner, 2026-12-28)

His words: "No new headlines . How to do it ? Overall market not specific to companies", "What unlcear ? Label i dont want
that", "some data is misisng . Customer cant see this", "We can say iex data but not free", "Also orher such labels must not
be there . A customwr would not appreciate".

- **Headlines are about the whole market**, from official sources only: the Fed, the ECB, the US offices for the economy,
  energy and the markets. They publish on a few days a week, so the headlines reach back seven days, each with its day. The big
  releases come first and get a plain title. Court cases, speeches and single companies stay out
  (`_lib/evaluators/pulse/market_headlines.ts`). Prices and jobs come with their number on the days of `calendar_data.ts`.
  Without news there is no Headlines chapter.
- **Newspapers stay off** (D8) until there is a licence.
- **No label about what is missing**: no "Some data missing", no "About the data", no filler for an empty part. A number that is
  missing is left out.
- **"Unclear" is gone.** A check without an answer (`unresolved`) shows no label and no reason ("The Deep Dive is too old ..."), in
  Companies and on the company page. The server still sends the state, and a warning on it still arrives.
- **"IEX data"** stands at the fund prices and opens IEX's terms. IEX asks for the words "Data provided for free by IEX", so
  these stay in Settings under "Data and licences", and in the small print of the PDF. Whether
  that is enough for IEX is not certain; `IEX_FUNDS=off` still takes the prices out.

## D30 Research by company, a DCF that always asks, and an open score (owner, 2026-12-28)

Razvan, going through the Research tab: "i d like to see them gatere as per one name . I press lly = I see ll the deep dives from
all quartesrs and years"; "U shpuld be able to always pick company for dcf calculation"; "Market pressure . Calculated how and
from where".

- **Your Deep Dives** lists companies. A tap opens all Deep Dives of that company, the newest period first, with the button to
  get another year or quarter. All Deep Dives is grouped by company too, no longer by the day it was opened.
- **The company field** shows two full buttons for a company with a Deep Dive: open it, or pick another year or quarter.
- **What is it worth? (DCF)** always starts with the page that picks the company; the last one is on top with its guesses.
- **Market pressure** shows the numbers, their points and the sum. The points of 25, 55 and 85 are replaced by D32.
- **Test days are not history.** The days before 22 December 2026 hold made-up numbers. `/v1/macro-stress/history` leaves them
  out (`isTestReading`); they stay in the table.

## D31 One score for every company: eight yes/no questions (owner, 2026-12-28)

Razvan, on "Score 35": "Based on what? How is it calculated? Why not all companies have it [...] should be every time.
Small "i" that presents calculation." On the card he chose "8 yes/no checks, like '6 of 8'".

- **What was wrong:** the old "Thesis score" was the confidence the AI gave its own Deep Dive. With the AI off it is always 35,
  and a company without a Deep Dive had none. It is gone from the list and the company page. The server still stores it for
  the monitor.
- **The score** (`supabase/functions/_lib/checks/eight.ts`): did it make a profit, was cash left, did more cash come in than the
  profit, did sales grow, did profit per share grow, does it keep more of each sale, is debt a smaller part of what it owns, are
  there at most 1% more shares. One point for every yes, no weights, no AI, no price. From the newest yearly report at the SEC.
- **A question without its numbers is left out** ("6 of 7"), never a no. With fewer than four answers: "No score yet".
- **It describes the last year.** It is no forecast and no advice; the sheet behind the small "i" says so.
- Worked out when it is asked for, from the numbers already stored; nothing new is saved.
- **Export:** "Export my list (CSV file)" saves the followed companies with shares and cost in the columns the import reads.
  A line without shares only follows the company, so an exported file can always be imported again.

## D32 Market pressure: five parts, points against the years since 2007 (owner, 2026-12-28)

Razvan: "Calculated how and from where . Lets add more details . Maybe anothe small engine here"; "yes" to five parts, a smooth
score and years of real history, also for the alerts and Morning markets.

- **Five parts, each a fifth**: interest rates (2 and 10-year yield), prices (CPI over a year), jobs (unemployment, and its rise
  above the low of the 12 months before), stress in the markets (OFR index), the dollar (broad index over a year). Growth and oil
  are out: they need a key each and never came in.
- **Points** are the share of weeks from February 2007 to the end of 2025 in which the number was lower. No limits written by us,
  no jumps, and these years do not move, so a day keeps its points. The bands stay 0-35 low, 36-69 normal, 70-100 high.
- **The past is a file**, not rows: `_lib/research/pressure_history.ts`, made by `jobs/data/build_pressure_history.py` from the
  offices' own files. It goes up to 24 December 2026; stored rows count only after that day. The numbers are today's versions,
  with later corrections in them. Nothing in the table was changed or deleted.
- **An office that does not answer** does not move the score: the last number stands until its next one is due
  (`fillFromLast`; the BLS refuses often, since its free quota is shared). When nothing came in there is no reading.
- **The app** gets days up to 90, then one score a week for a year, one a month since 2007, and `past` (a year ago, highest,
  lowest). Older apps read the same fields as before.
- It says how things are. It is not a forecast and not tested as one.
- **What does the price expect?** is a part of What is it worth? (DCF), not a tool of its own: the growth a year that makes the
  value equal the typed price, next to what the company grew before.

## D33 Morning markets is ready before 07:00, and one issue a day is updated (owner, 2026-12-28)

Razvan, on the page that came at about 13:30 his time: "Maybe earlier? 07 am?"

- **06:30 in Bucharest, Monday to Friday**, the timer starts `rebuild-news.yml`; `run_news.py` stores the news and makes the issue
  of the day. The Worker therefore calls the timer from 03:00 UTC.
- **What is new at that hour:** the headlines, and the numbers the offices published in the evening. **What is not:** the fund
  prices of the evening before. IEX gives its file out between about 05:50 and 07:30 UTC. Until then the page shows the prices of
  the trading day before, with their date. Monday has Friday's prices from the start.
- **Updates**: 08:00 and 09:30 UTC from Tuesday, after the reads of the fund prices, and the daily job at 06:30 New York.
- **One page a day.** `POST /internal/pulse/dispatch` with `refresh: true` builds the cycle again under the same report id. It is
  compared with the issue of the day before, never with its own early version. An update that fails leaves the page as it was.
  Each update is stored as a file of its own, and the page moves to it only when the database row does.
- **One alert a day**, with the first version. The Morning briefing of Pro waits for the daily job, because it reads its checks.
- **An alarm to the owner** comes at 07:30 when the page is not there, and later when the last update is missing.
- Open: readers in the US get the alert in the middle of their night. Before the app opens to them, the alert needs their own time.

## D34 Every score, light and headline is true on its own (owner, 2026-12-28)

Razvan sent the findings of a simulated experienced investor: "situations where the application works perfectly from a
programming perspective while leaving the customer with a misleading understanding". On the plan: "Yes start all points".

- **A year is judged on the line set the year before.** The lines for sales growth and margin come from the years before the
  year that is judged. The lines for next year stand apart, under Risks. Before, a weak year lowered its own line. Neither
  line goes below zero, so a company that loses money cannot pass the margin test.
- **Money businesses.** Banks, lenders, brokers and insurers get no score for debt, no test on cash, no value per share and
  no Forecasts chapter; the Deep Dive says why. Company score: three of the eight questions are not asked. Autopsy: no signs
  or lines on debt and cash. Who they are is decided in one place, `_lib/sec/financial.ts`, from the SEC's industry code.
  Exchanges, card networks, asset managers, health plans (UnitedHealth) and real estate funds stay ordinary companies.
  The code has limits: it puts StoneX (6200, exchanges) with the ordinary ones, and an asset manager that files as an
  investment firm (6211) with the money businesses.
- **Their Deep Dives are not sold** until they have measures of their own. While sales are closed they can be made for free
  as before; a Deep Dive that somebody paid for stays theirs.
- **A missing figure is named** ("cash is not on record for fiscal 2025"), instead of "cannot be compared with the year before".
- **"Financial health" is "Cash against debt"**, because that is all it measures. A company that burns cash also reads how long
  the cash lasts at the pace of the last year. The burn is not mixed into the score.
- **The four tests say what they look at**: sales, margin, cash and new shares, not debt. This stands in the Deep Dive and
  under the free lights. "No warning lights are on" is "None of the four warning lights is on".
- **Every score says** what it measures, for which year, and that high is good. For market pressure high means more pressure,
  on the economy and the whole market. The "Cash returned" score is gone: paying cash out to
  shareholders is neither good nor bad in itself.
- **Checked on 42 companies** (`harness/evidence/T-09/old-and-new.md`): for ordinary companies only the lights for sales growth
  and margin moved.

## D35 What changed since your last Deep Dive, and a lower price for the update (owner, 2026-12-28)

Razvan: "Imagine I purchased Apple's Q2 Deep Dive for €9.99. Three months later, Apple publishes Q3. I open Thesis and see
[...] Three things changed since your last Deep Dive [...] Update my analysis — €4.99." He would test: the first Deep Dive on a
company €9.99, a later quarterly update €4.99, an annual one €6.99. Sales stay off (D9).

- **What it compares:** the period of the person's newest Deep Dive with the newest report at the SEC, by fixed rules
  (`supabase/functions/_lib/what_changed/changes.ts`), no AI. Cash (10%), sales growth (1 point), profit kept of the sales (1
  point), debt less cash (5% of a year's sales), shares (1%) and the warning signs of the Autopsy. Small moves are no news, and
  "Nothing big changed" is an answer. What cannot be compared is not told: a longer quarter, sales the company counted anew.
  For a bank, lender, broker or insurer nothing is said about cash and debt (D34).
- **Free is that something changed, not the numbers.** A new warning sign is announced, never named (D24). The numbers and the
  name come once the person has the Deep Dive on the newer report; then their last two stand against each other.
- **Where:** on the company page in the place of "Before you buy", and a line on Today for at most two companies.
- **The lower price** (our reading, his to change): only for a period newer than everything the person has on that company; a
  Deep Dive that was free counts too. An older period is a first one, €9.99. One payment still opens one period (D21).
- **Prices are only in the Play Console**, products `deep_dive`, `deep_dive_update_quarter`, `deep_dive_update_year`. The updates
  have their own switch, `DEEP_DIVE_UPDATE_PRICES=on` (off), next to `DEEP_DIVE_SALES`: the two products must exist before it.
  The server says what a period is sold as and refuses an update bought when it is not one. An app from before this buys
  everything as `deep_dive`.
- **Not built:** the extended Autopsy for €3.99. He wants it tested separately, and the Autopsy stays free.

## D36 A Deep Dive that cannot be misread: Short version, clear warning, clear price (owner, 2026-12-28)

Five findings of a "picky customer": every number was right, and the reader still left with a wrong idea. Razvan agreed to all
five; "Short option mandatory. In the short option we should also throw dcf and other important numbers and few charts while
keeping it short".

- **Short version** (SPEC 3.00): opens first, 4 to 5 phone screens instead of 20 to 30, and replaces "Charts only", which was
  still 21 screens. It takes every value from the full report's own code.
- **The first warning** says what happened, then the limit. "Watch: share count rises 1% or more" stood over a company whose
  share count had fallen. "Tripped" is now "gives a warning".
- **A price with two meanings** ("1.250") is asked about, never guessed: on the Deep Dive page and in "What happened since I
  bought?". The DCF calculator and Your checks asked already.
- **No value estimate** is said once, at the top, with how long the cash lasts. Empty charts and chapters are gone, and the
  buying screen says it before the payment (`value_estimate` of `GET /v1/purchases/deep-dive/:ticker`).
- **"Pick another year or quarter"** is "Choose another reporting period: see the latest results or explore an earlier year or
  quarter", because that button is also the way to the newest results.

## D37 A new Deep Dive engine: no conclusion that has not passed an exam (owner, 2026-12-29)

"we cant sell bad numbers. bad figures. analyze them wrong. we dont need patching". The Coca-Cola test case showed right
figures and wrong conclusions: $7.35 a share against a price of $79.84. On 114 large companies the middle value was under half
of the price for 40 of the 79 that had one. One formula for every company, reading end points and one-time payments as if they
were the business, cannot be patched. Razvan chose "Yes, with AI reading, $10 limit": six steps, at most $10 of AI for building
and testing in total. The price of AI per Deep Dive is shown to him before any customer's run uses it.

1. **Stop the harm.** The value per share (DCF) and the sales forecast leave the Deep Dive, also the Short version (this
   replaces that part of D36), old reports, "The other side" and the buying screen. The DCF calculator in Research stays:
   there the reader makes the guesses. The light on cash no longer calls a profit unreal: "Look here" when a jump has no
   explanation in the numbers.
2. **The exam:** 60 real companies of all kinds, with answers written from their reports, apart from the engine.
3. **Facts with one meaning** in every year, tied to printed totals.
4. **Reading:** AI finds one-time events and what the company sells, with the exact sentence; fixed code checks that the
   sentence and the amount are in the report.
5. **Judging:** by kind of company, with a second reader that tries to refute. What fails is left out. A value range returns
   only for kinds that pass the exam.
6. **Final test:** 40 unseen companies in a row without a serious error. Sales stay off until then, and every later change of
   the engine takes the exam again.

## D38 Cash, investments and debt have one meaning, read from the printed balance sheet (2026-12-29)

Step 3 of D37. The names in the SEC's file do not say which amounts stand on the balance sheet and which are inside another
line or only in a note. Target's investments were counted twice, Coca-Cola's second line of them was left out in most years.

- **cash** is cash and cash equivalents. Locked cash is in it only where the report prints both in one line.
- **invested** is every line of short-term investments or marketable securities among the current assets.
- **debt** is everything borrowed, on every line, without operating leases. Finance leases only where the line holds them. What is
  due within a year counts too when only a note prints it.
- **A Deep Dive** takes the three from the printed pages it opens anyway (`figure_check/balance.ts`): the lines have to add up
  to the printed total. The year's own report counts first. It opens up to ten reports, so that the tenth year is read too.
- A year whose page we cannot read keeps its figure only when the same names gave the printed amount in another year.
- **The company page** opens no printed pages. There the lines the file names have to add up to the printed totals
  (`fact-pack/tied.ts`). Where that proves nothing, the figure stays as it was.
- Banks, insurers and landlords print no "current" part. Their cash is taken only from one plain line.

## D39 An AI finds one-time events, fixed code decides what is believed (2026-12-29)

Step 4 of D37. The SEC's file has no words, so it cannot say that Coca-Cola's cash fell because of two payments.

- **What it reads:** the newest yearly report and those three and six years before it, without the risk factors: only
  paragraphs with an amount of at least 5% of the cash the business usually brings in (`_lib/reading`).
- **What it may do:** point at a sentence, sort it into one of 13 kinds and name it in a few words. Two first readers look
  for events, three others try to refute them; two of the three decide.
- **What fixed code checks:** the sentence stands in the report, the amount in the sentence, the year next to it. The
  sentence shown is always the report's own. An event of the same kind and size in every year is marked as coming back.
- **Never adds them up:** reports name the same event as a whole and in parts. Reported figures are never changed.
- **Off:** it runs only with `DEXTER_READ_REPORTS=true`, a key and leave to use a paid model. The owner sees the price
  before any customer's Deep Dive uses it. `pack.reading` is absent when nobody read the reports: that is not "no events".

## D40 Each company is judged by its own kind, and a second reader tries to prove the page wrong (2026-12-29)

Step 5 of D37. Right figures still led to wrong conclusions: "a loss-making business" for Kraft Heinz after one write-down.

- **A usual year, not two end points:** growth is the middle one of the yearly changes; the lines of the tests are set from
  the years before (`judge.ts`).
- **Kinds:** power, gas and water companies and landlords always build with new debt, so their free cash flow is not
  judged. A company with a finance business of its own (Ford Credit) gets no score for its debt, and the page says why.
  Sales that go up and down (eggs, oil) are told as such. One loss after years of profit is told as one bad year.
- **One-time amounts** stand beside the change they play a part in. The reported figures are never changed.
- **The quarter too:** where a Deep Dive rests on a quarterly report, that report is read as well.
- **The last reader** (`_lib/reading/review.ts`) gets the finished sentences and the company's report and looks for a
  sentence of the report that speaks against them. Fixed code finds that sentence in the report; two of three others must
  agree. A step that put the report's sentence on the page instead of stopping it was tried and is gone again (D41).
- **Refusals:** a Deep Dive that is sold is not handed over with an objection that stands, or when its reports could not be
  read to the end (`figure_check/rule.ts`). While the reader is off (D39) none of this changes a Deep Dive.
- **Price:** 3 to 4 US cents a Deep Dive. The owner sees it before any customer's run uses AI.
- **Debt** due within a year that only a note names is added when the two parts are all it has to repay (PayPal: $11.4
  billion, not $10.0).
- **Not repeatable:** the model does not answer the same way twice. So the page says "the report names", never "there was
  nothing else", and only the test on 40 unseen companies (step 6) can say how often an error gets through.

## D41 Say less, quote more (owner, 2026-12-30)

After step 5 one company in three was still stopped by the last reader, without getting better from run to run. The page
wrote about 33 judging sentences from the figures alone, and a report nearly always names a reason those sentences left out.
The owner chose on a card: "Templates state what changed without Good or Worrying, and the company's own sentence gives the why."

- **What changed, no side taken:** the page says how a figure moved. "What is good" and "What is worrying" are gone, and the
  page no longer says what a one-time amount explains. The big question states a fact and asks "What is behind it?".
- **The why is the company's:** an AI points at the sentence of the report that says why a main figure moved
  (`_lib/reading/reasons.ts`). Fixed code finds it in the report word for word and refuses hopes, "adjusted" figures and
  pieces of sentences; two of three others must pick it. The page marks it with "The company says:". No clear sentence: no
  reason is shown. A company can put things nicely, so its words are never told as ours.
- **A large one-time event is never passed over:** when the largest event behind a change (a quarter of it or more) is not in
  that sentence, the report's sentence on the event stands there instead, if it can stand alone and names its year. No
  claim compares two far years as if they told the business ("profit grew faster than sales" is gone).
- **Only the four tests judge.** Where one-time events that the reports name could have decided a test, it gets no
  judgement (`deciding` in `judge.ts`), and the page names them. No figure "without one-time amounts" is made any more.
- **Less to read:** the newest yearly report and the newest quarterly one, not three years of them.
- **The reader is frozen:** `review.ts` and its questions are back to the version of commit 19bfa750, and a test holds
  its fingerprint. A rule for the page may change after a stop, the reader may not. The companies it is measured on are fixed
  too: the 32 that were ever stopped (`STOPPED` in `jobs/accuracy/exam/companies.ts`).
- **Who judges the final 40 (step 6):** not the reader alone, because the engine refuses what the reader finds and would
  pass its own exam. Each page is also read next to the paragraphs of the report. An error is serious when a main figure is wrong, or
  when the report contradicts a statement or a judgement of the page. A missing extra cause is not, as long as the page does
  not claim there was none.

## D42 A figure that cannot be right is left out (2026-12-30)

The first 20 companies of the final test did not pass, and the errors were not in the words: the SEC's data file holds
impossible values, and some of our sums rest on half a figure. 319 other companies were drawn without AI to find each kind.

- **Left out before anything is worked out** (`plausible.ts`): share counts in another unit or of one class only (held
  against the shares that the profit was divided by), a profit per share in another unit, all of the sales as gross profit
  beside years with a real cost or at an oil, transport or trading company, and the free cash flow of a heavy business that
  seems to buy no equipment (a ship owner whose ships stand under a name of their own).
- **A repeated figure is a slip, not a correction** (`companyfacts.ts`, both copies): the newest report counts, except when it
  gives the same amount for another year too and an earlier report says otherwise. Burlington's 2021 profit is 409 million,
  not the 230 million of 2022. Found in 13 figures of 11 of the 319 companies; one, where the other value was 0, stays.
- **A profit per share far above the profit divided by the shares** is something else under that name and is left out.
- **Small splits count** (`splits.ts`, both copies): 11-for-10 up to two 5-for-4, only when the shares and the profit per
  share of one period were both restated by it. The page told Heico's owners that the share count had doubled; it rose 6%.
- **Half a debt is no debt** (`debt.ts`, both copies): Host Hotels gives only its loans under the usual name, 1.3 of 5.1 billion.
- **The page never says what a report lacks:** "has no line for gross profit" and "is not on record" were wrong wherever the
  report has it and only the data file does not. The page says what it follows.
- **A sentence for net profit speaks of net profit**, not of gross profit, and one for a quarter not of nine months.
- **The share count is that of the last day of the year** (`companyfacts.ts`, `quarters.ts`, both copies) when the report's cover,
  dated weeks later, already holds shares given out for a takeover. Skyworks: 149 million, not 235 (+58%). In the 319 companies
  SM Energy's +108% is +0.1%, and Fifth Third's +35% a fall of 0.7%. The cover stays where the last day counts one class only.
- **One kind of count on a page** (`derive.ts`): never an average of one year beside the count at the end of another, and no count
  from before a gap of two years. A company whose years all come from its first report is not compared with the time before it
  was listed (SailPoint).
- **A one-time charge takes away a margin warning only when the usual year stands above the line.** Glaukos lives below it.
- **A sentence on the change of the year before is no reason for this one** (`reasons.ts`, `isOlder`): it names an older year and
  not the newest.

## D43 Two years are compared only where one report gives both (owner, 2026-12-30)

The second 20 companies of the final test did not pass either, and 317 more companies drawn without AI showed the same kind
of fault in new shapes ("shares up 2,678%", "shares down 89%"). The owner: "Again i think we doing over the surface updates
rather than creating a specific template for engine to use or somthing oit of the box". He is right. Nearly every one of
these faults has one cause: the page put two figures side by side that the company never printed together. The year before
came from one report and the year after from another, and between the two lies a split, a business sold, a merger or a new
accounting rule. D42 caught such pairs one kind at a time. This rule needs no list of kinds.

- **The rule** (`linked.ts` in the fact pack, both copies): a report prints the year before again, counted the same way. Each
  yearly row is tested against the row after it, from the newest year back: does one report give both amounts, under one
  name? Where none does, the older years are named `unlinked` for that figure. It holds for sales, net profit, operating
  profit, cash from the business, spending on equipment, profit per share and the averages of shares, and for what is worked
  out from them (gross profit, free cash flow, tax).
- **It can only take away.** No amount in the pack changes, so the company page, the key numbers and the number check are as
  before. The Deep Dive leaves the unlinked years out before anything is worked out (`plausible.ts`): a shorter history, never
  a comparison that no report makes. Measured on 636 companies: about 9 of 10 yearly figures stay.
- **The page follows the average number of shares that were there in the year** (`shares_basic`, new in the pack). A report gives
  it for the year before too, on the same shares, so it is read from the newest report backwards and is on today's shares
  without guessing where a split was. The average with the shares that may still come jumps when a loss turns into a profit
  (Hewlett Packard Enterprise 2025: 9.1% more, where 0.8% more shares were there). It is believed only when the same report
  confirms it: by the other average, by profit divided by profit per share, or by the count on the cover.
- **Counts on covers are never compared**, on the yearly page and in the table of a quarter: each stands on another report,
  dated weeks after the period. This replaces the rules of D42 for the count of the last day and for one kind of count; they
  stay in the code for Deep Dives made before, which have no average.
- **What it changed on real pages:** Varonis "shares fell 50% since 2015" is a rise of 44%; Madrigal "fell 83%" is a rise of
  331% (a regrouping of 35 old shares into one); Esco "rose 20.0%" is 0.3%; Exelon's sales no longer halve in 2020 (the
  newer report leaves out the part it split off, the older one does not).
- **Not under the rule yet:** cash and debt at the end of the year, and the figures of single quarters.

## D44 The same rule for cash and debt at a year's end, and for a quarter and the one a year before (2026-12-31)

D43 left out the amounts of one day and the single quarters. Measured first, on 636 companies, then built.

- **Cash, short-term investments and debt at a year's end.** A balance sheet gives the day a year before beside it, so the
  test is the same: one report gives both days, as the reports name the figure or on the lines that make up the row's
  amount. Many notes name a day only in its own year's report (`LongTermDebt` of Lincoln National), so no sheet has both
  days under that name. The amount then stands **while no report gives that day another amount**. A business sold since
  shows as a second amount for the same day: Dollar Tree's cash at the end of 2023 is 685 million in that year's report
  and 425 million a year later.
- **The three are read as one figure**, what is owed beyond the cash. A part of it counted anew by less than 3% of the
  three together is no break: Crown Castle's cash of 119 million is 100 in the next report, beside 24 billion of debt.
  Where one of the three is not linked, the Deep Dive leaves out all three for that year: cash minus debt with one part
  missing says something else.
- **A quarter and the same quarter a year before.** The quarter's own report gives both, as three months, or for the cash
  flows as the months of the year so far: the row and the quarters before it must add up to them, in both years. Where it
  does not, the quarter names the figure (`unlinked` on the quarter), and the page shows it without "a year before".
  Bloom Energy's loss of 0.10 a share in the third quarter of 2025 is 100 a share in the SEC's file for that quarter's
  report, and 0.10 in the report a year later.
- **How much it removes:** 3.9% of all year-end cash figures and 6.4% of all year-end debt figures. Of 535
  newest quarters: 3 profits per share, 2 sales, 2 profits, 13 cash flows from the business and 17 amounts spent on
  equipment. The quarters were close to the rule already (quarters.ts takes the newest report).
- **Nothing is changed in the pack**, as in D43: figures are named, and the Deep Dive leaves them out.
- **Not under the rule:** cash and debt at the end of a quarter against the quarter a year before. A 10-Q prints the last
  year's end beside the quarter's, never the quarter a year before, so no report can give both.
- Also: "paid owners 508,660% of the cash it made" (Lithia Motors, half a million of free cash flow in five years) reads
  "more than ten times the cash it made".

## D45 The one-time events of a quarter are read from the quarterly report (2027-01-01)

The fifth test on 20 unseen companies (T-18) had one gap behind nearly all pages that were stopped or left something out:
a quarter's jump stood without the one-time event behind it. Ingersoll Rand's quarter showed net profit up 174% without
its 400.1M settlement gain; GEO's profit fell 72% because the quarter a year before held a 232.4M gain on a sold prison.
Since D41 the one-time events were read from the yearly report only, which cannot name what happened after its year.

- **Read:** the quarterly report a Deep Dive rests on is read for the one-time events of its quarter and of the same
  quarter a year before, with the readers, the checks and the votes of the yearly report (`_lib/reading/pack.ts`,
  `quarter.events`). Amounts count from a quarter of the year's floor.
- **Shown:** beside the quarter's sales, operating margin and profit, in the report's own sentence, under the rules of a
  year (D41): only the largest event, only one that is a quarter of the change or more and pushes the way the figure went,
  only a sentence that can stand alone and names its year, and not when the company's own reason already names the amount
  (`behindQuarter` in `deep_dive_v2/judge.ts`). Not the cash: a quarterly report gives it for the months since the year began.
- **Not read to its end:** the quarter keeps its reasons and shows no events. No test is judged on a quarter, so nothing
  else changes.
- **Cost:** about a third more questions for a Deep Dive on a quarter (an estimate, not measured yet). While the reader is
  off (D39) nothing changes for a customer.

## D46 Other people's money and other owners' units (2027-01-01)

Two faults of the last paid test, each the same for every company of its kind.

- **Deposits:** a company whose balance sheet owes its customers deposits of a tenth of all it owns, or more, is read as
  a finance company (D34) whatever its industry code (`kindOf` in `_lib/sec/financial.ts`, new fact pack figure
  `deposits_owed`). WEX (business services) invests 5.4 billion of deposits: the page set them against its 4.9 billion
  of debt and found "more cash than debt". Only the Deep Dive page uses this so far; the score, "What changed?" and the
  buying screen still go by the code.
- **Units that become shares:** where other owners hold 5% or more of the profit, their part falls and the share count
  rises by more than half a percent, the share counts of that year are not compared (`withoutExchanges` in
  `deep_dive_v2/plausible.ts`, new figure `profit_of_others`). Tradeweb's founders hand in partnership units for new
  shares: 180 million shares in 2020, 213 million in 2025, and nobody owns less. New shares sold to others look the
  same from the figures, so the page is silent there too. Measured on 90 companies: 13 lose one or more years.
- **A loss:** the largest charge of a year that ended with a loss is quoted when it is a quarter of the loss or more,
  also where the loss shrank (`behindLoss` in `judge.ts`; Avis 2025, 518 million).
- **A heading for two days:** where the year's end and the newest quarter tell the opposite on cash and debt, the heading
  names both.
- A pack built before this has neither figure, and its page does not change.

## D47 Software a company builds for itself is investment (2027-01-01)

- **Figure:** `capex` is the line for equipment plus the lines for software the company builds or buys for its own use
  (`PaymentsToDevelopSoftware`, `PaymentsForSoftware`, `PaymentsToAcquireSoftware`), in years and quarters (`softwareBeside` in the fact pack's
  `fields.ts`). Free cash flow follows. Not where the report gives a total that the equipment alone fills. About 340
  companies report such a line; for those with it, it is 9% of the cash from the business in the middle case
  (Doximity: 0 became 8.9 million, RingCentral: 30 became 87 million). Two software amounts within a quarter of each
  other are the same software told twice, and only the lower, the one paid, counts (RingCentral: 57.1 paid, 62.8 in a
  note).
- **Check:** the number check reads the equipment line, and that line plus the printed software lines as a second
  reading that can only confirm (`withSoftware` in `figure_check/find_own.ts`).
- **Words:** "equipment, buildings and software".
- **Rents:** sales from contracts are not the sales of a company whose income from leases is larger (Camden: 13 million
  of fees beside 1.6 billion of rents). Its sales are left out.
- A pack built before this keeps its figures until it is built again.

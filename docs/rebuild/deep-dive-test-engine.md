# Deep Dive test engine and run log

For the owner's testing only, not for customers (2026-12-09). Deep Dive runs on a real AI engine instead of fixture
text, the engine can be swapped with settings, and every run is logged so many runs can be audited.

## 0. The AI is off until the app is live (owner, 2026-12-24)

A Deep Dive now makes no AI calls and costs nothing. The page never showed the AI texts: it draws the SEC numbers (the
fact pack) with texts made by fixed rules. Only the small list "Names linked to ..." came from the AI, and it is gone.

- `jobs/deep-dive/main.mts` sets `DEXTER_AI_CALLS` to `false` when nobody sets it. To bring the AI back, add
  `DEXTER_AI_CALLS: "true"` to the runner's env in `rebuild-deep-dive.yml` (owner's review), or change that default.
- With the AI off no engine or key is needed. `DEXTER_FIXTURE_MODE` must stay `false`: fixture mode is test data.
- A run without one year of SEC numbers fails and stores nothing. That is the case for funds, for some companies that
  just joined the exchange, and when the SEC does not answer.
- The kill switches are the fixed set, without the rule on the state of the thesis: with no written thesis it would
  send a false alarm.

The rest of this page is about runs with the AI on, except the test runs (2) and the run log.

## 1. Pick an engine (free by default)

Paid engines are blocked unless the repository variable `DEXTER_ALLOW_PAID_MODELS` is `true`. With it off, the
runner only calls:

- **OpenRouter free models** (recommended start). Create a key at openrouter.ai (Keys page, no card needed), then:
  - secret `OPENROUTER_API_KEY` = the key
  - variable `DEXTER_OPENROUTER_MODEL` = a model whose id ends in `:free`, e.g. `openai/gpt-oss-120b:free`
    (list: openrouter.ai/models, filter "free")
  - Free models come and go. When the chosen one fails, the runner tries the free backups in
    `apps/dexter-worker/src/free-models.ts`, and skips a model that is gone for the rest of the run.
  - Limits on an account that never bought credits: 20 requests a minute, 50 a day. One Deep Dive makes about
    10 AI calls, so about 5 Deep Dives a day.
- **Any OpenAI-compatible endpoint** (Groq, Gemini's OpenAI endpoint, Cerebras...). It goes first when set:
  - variable `DEXTER_LLM_BASE_URL`, e.g. `https://api.groq.com/openai/v1` (https only)
  - variable `DEXTER_LLM_MODEL`, e.g. `openai/gpt-oss-120b`
  - secret `DEXTER_LLM_API_KEY`
  - Only point it at a free tier: the runner cannot tell whether that endpoint charges.

Then set the variable `DEXTER_FIXTURE_MODE` = `false`. Setting it back to `true` (or deleting it) returns to fixture
text at once. `DEXTER_PROVIDER_ORDER` (e.g. `compatible,openrouter`) sets the fallback order when both are set.

Settings live in GitHub: Settings, Secrets and variables, Actions. The repository is public, so keys go only in
**Secrets**, never in Variables.

Tuning variables (defaults in `.github/workflows/rebuild-deep-dive.yml`): `DEXTER_MAX_PARALLEL_SECTIONS` (2),
`DEXTER_SECTION_TIMEOUT_MS` (90000), `DEXTER_RETRY_SECTION_TIMEOUT_MS` (60000),
`DEXTER_MIN_SCORED_CLAIM_EVIDENCE_COUNT` (0; the one-shot engine returns no tool evidence, and 1 would mark every
AI section "data_unavailable"). A rate-limited call (429) waits for the provider's Retry-After (at most 20 s) and is
retried twice (`DEXTER_LLM_MAX_RETRIES`). Each answer may use up to 8000 tokens, and OpenRouter reasoning models are asked to think briefly (effort `low`). These are code defaults (`DEXTER_LLM_MAX_TOKENS`, `DEXTER_LLM_REASONING_EFFORT` in the runner's env); the workflow does not pass them as repository variables yet. An empty answer, or one cut off at that limit, is logged as a failed call with its finish reason.

## 2. Start test runs

Workflow **rebuild-deep-dive-test**, action `start`, tickers `AAPL,MSFT,NVDA` (up to 10). Route:
`POST /internal/deep-dive/test-runs`. Each ticker gets a fresh job with no user: no reuse of a stored report, no
following, no per-user limit. Each run still counts against the global daily cap (`DEEP_DIVE_DAILY_CAP`, 15).
A finished test run stores its report like any run, so the app may then show that report for the ticker.

A real run with the AI on (not fixture text) that misses half or more of its six AI texts ends as failed: the report is not
stored, readers keep the one they have, and a payment for it stays open for the next try. The run log still shows
each step and why it failed. The usual cause is that every free model refused (`HTTP 404` on each call).

### Where the six AI texts get their facts

Since 2026-12-24 the AI writes the six texts only from a source it is given, never from its memory. Code:
`apps/dexter-worker/src/section-sources/`.

- `quarters.ts`: the newest quarter, the one before and the same quarter a year earlier, plus the balance sheets, from
  the SEC company facts. A fourth quarter is the year minus its first nine months.
- `filing-text.ts`: the management discussion of the newest 10-K, 10-Q or 20-F, read from the report on sec.gov.
- `fact-sheet.ts`: puts the right numbers and words together for each text, with all changes already worked out.
- `figures.ts` and `section-writer.ts`: every amount, percentage, ratio and large number in the answer must stand in
  the source (rounded as written). A wrong figure sends the text back once; if it is still there, its sentence is cut.

A text without a source is not written; it says that the data is missing. With three or more of the six missing, the
run fails (above). So a run fails when SEC cannot be reached. The run log has a step `filing_text` (`ok`,
`no_discussion`, `unavailable`) and a step `figures:<section>` for each text (`ok`, `rewritten`, `cut`, with the wrong
figures in `detail`).

What the check does not see: a figure in words ("doubled"), a small count, and a figure that stands in the source but
is used for the wrong thing. `DEXTER_FACT_PACK=off` (unit tests) brings back the old prompts without a source.

## 3. Audit

Every runner run (test or customer) writes one row to `app.deep_dive_runs`: start and end time, engine and model that
answered, each step's time and status (company context, fact pack, each section, kill switches, relationships,
filing text, figure checks, filing intelligence, financial indicators), each AI call (what for, engine, time, retries, tokens, error), outcome
and error.

- Workflow **rebuild-deep-dive-test**, action `report`: a table of the newest runs in the run summary.
- Each rebuild-deep-dive run's own summary page has that run's steps and AI calls.
- SQL editor: `select * from app.deep_dive_run_audit limit 50;` (queue wait, runner time, total time, sections
  done, AI calls, errors) or `select steps, llm_calls from app.deep_dive_runs where job_id = '...';`

What the AI changes when it is on: the six stored texts (shown nowhere: the app hides Classic view for these
reports), kill switches, the names linked to a company, and the filing memo. The Deep Dive 2.0 page's story text is built
by fixed rules from the SEC fact pack, so it looks the same either way.

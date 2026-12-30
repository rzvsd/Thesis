# Accuracy check

Compares the figures Thesis shows with the statements the companies filed.

Thesis reads the SEC's "company facts" file, where every number has a name, and picks the name for "sales" or
"debt". The statement pages of the report (R2.htm and so on) show the same numbers as printed lines. This tool
finds the printed line by its label and compares. Last result: `RESULTS.md`.

Every Deep Dive runs the same check before it is delivered (DECISIONS D22). The code is in
`supabase/functions/_lib/figure_check`: one copy for the runner, the server and this tool. Here it runs over many
companies, to see how many Deep Dives would be delivered.

Run it from the repo's main folder:

```
SEC_USER_AGENT="<your company> <your contact address>" deno run \
  --allow-net=www.sec.gov,data.sec.gov --allow-env --allow-read --allow-write jobs/accuracy/check.ts AAPL JPM
```

- On GitHub: start the workflow `rebuild-accuracy` by hand. It uses the owner's secret `SEC_USER_AGENT`, and
  the result is in its log.
- The input `tickers` takes names (`AAPL JPM`), or places on the SEC's own list, which goes by size: `top:1-120`.
  Nothing means every company in `companies.ts`. For the 500 largest, start it four times: `top:1-120`,
  `top:121-240`, `top:241-360`, `top:361-500`. It stops by itself after 38 minutes (the workflow ends after 45)
  and names the companies it did not reach.
- For each company it makes the numbers of five Deep Dives with the runner's own code: the newest results, the
  newest year, its last quarter, and a year and a quarter as they stood two years earlier. Each is one line:
  delivered or refused, and how many numbers were checked. Below it stands every figure that differs, and every
  main figure without an answer. The last lines count how many would be refused, and why, for each strictness.
- `--figures` is the older table: the newest year and quarter of the company page, one line for each figure.
- `--before-buy` answers another question: for how many companies do the newest two yearly reports give the largest
  customers, the risk pages, and unsold goods or unpaid bills? On GitHub: `top:1-104 --before-buy`. Add `--marks` to see
  what is read in a report. Last result: `BEFORE_YOU_BUY.md`.
- The SEC opens the statement pages only for callers with a real contact address (else: answer 403). Never
  make one up.
- `--facts-only` (older table) opens no statement pages and needs no address. `--save=new.json` keeps our figures;
  `--before=old.json` lists every figure that changed since then. Use both when you change how figures are
  read.
- After a change of the rules, move `FIGURES_FIXED_AT` in `supabase/functions/_lib/sec/company.ts`. The server
  keeps each company's numbers until its next report, and without this it would go on showing the old ones.
- `--pages` prints what the tool reads of each page, to see why a line is not found.
- Files are fetched slowly and kept in `/tmp/thesis-accuracy` (or `ACCURACY_CACHE`). Delete that folder to
  read again.

Answers of the older table: `same`, `different`, `wrong tag` (different, and the printed line has another name than the one we
read), `we show nothing` (the report prints it), `not found by the tool` (look it up by hand).

Debt is the sum of the printed debt lines. The table says when leases are part of them.

Limits: the pages are made from the same tagged report, so this finds a wrong choice of ours, not a wrong
number typed in by the company. Labels are matched in English. The SEC has no such pages for reports from before
about 2011: a Deep Dive on one of them cannot be checked, and is not offered.

## The exam

60 companies of all kinds (`exam/companies.ts`) with the right answers in `exam/answers.json`: sales, profit,
profit per share, cash from the business, spending on plants, cash, short-term investments and debt, for the
first, a middle and the newest years of a Deep Dive, and the one-time events of the newest year. The answers
were written on 29 December 2026 by reading the printed lines of each report, apart from the engine. Every
change of the engine takes the exam again (DECISIONS D37). Never change an answer to make the engine pass:
only when the report itself shows that it is wrong.

- What a figure means: `cash` is cash and cash equivalents. `invested` is every line of short-term investments
  or marketable securities among the current assets. `debt` is everything borrowed, without operating leases.
  Finance leases may be in it or not, the same way in every year. `also` is a second right answer for that
  reason.
- `deno run --allow-net=data.sec.gov,www.sec.gov --allow-env --allow-read --allow-write=/tmp jobs/accuracy/exam/score.ts`
  gives the score from the SEC's data files, no address needed. Names of companies after it: only those.
- `check.ts exam --exam-pages` prints the lines and sentences the answers are written from.
- `check.ts exam --delivered` marks the Deep Dive as it is handed over, with the printed balance sheets in it (DECISIONS
  D38), and says which ones are refused. Needs the address, so it runs in the workflow.
- The workflow `rebuild-engine-exam` lets the AI part (`supabase/functions/_lib/reading`) read the yearly reports and marks
  the one-time events it found (`exam/reading.ts`). It costs money, about 1 US cent a report, and stops at its limit.
- The same workflow with the word `judge` before the companies takes the whole engine through each: the pack as delivered,
  the reports, the page and the last reader (`exam/judging.ts`, DECISIONS D40). `WRONG` stops a sold Deep Dive. About 3 US cents a
  company. The word `stopped` stands for the companies that were ever stopped, `stopped:1` and `stopped:2` for one half: always
  measure a change on these, with the reader unchanged (D41).
- `check.ts exam --balance-pages` prints the whole balance sheets that a Deep Dive opens, for trying rules on
  them.

Tests: `deno test --allow-env jobs/accuracy`.

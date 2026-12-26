# Jobs

Code that runs on GitHub Actions for the serverless rebuild. Owners are in `docs/rebuild/OWNERSHIP.md`.

| Folder | Owner | What runs |
| --- | --- | --- |
| `ops/` | M0 | Weekly encrypted database dump (`rebuild-backup.yml`), stored in the private Storage bucket `db-backups` by `backup_store.mts` (newest 5 kept) |
| `deep-dive/` | M2 | Deep Dive runner, started by `workflow_dispatch` with a job id |
| `data/` | M3 | Python fetch scripts (prices, filings, headlines, macro, sentiment) |
| `daily/`, `weekly/` | M3 | Steps of the daily and weekly workflows |
| `pdf/` | M4 | PDF rendering with Chromium |

Rules: jobs call the API's internal routes with `THESIS_INTERNAL_TOKEN`; they do not hold the database password.
Every workflow has a timeout, `cancel-in-progress` where safe, and a minutes budget (`docs/rebuild/DECISIONS.md` D7).

`jobs/stories` writes one short story a week about every company somebody has a Deep Dive for (DECISIONS D19):
`node --experimental-strip-types jobs/stories/run.mts`, started by the workflow `rebuild-stories`. No packages needed.

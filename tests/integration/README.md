# Integration Tests

`test_m3_dexter_worker.py` starts `apps/dexter-worker` on a local port and checks a fixture Deep Dive end to end.
It runs as part of `pnpm test`. The checks of the old Docker servers were removed with those servers.

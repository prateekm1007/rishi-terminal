# Staged workflows — awaiting `workflows: write`

These four files are **complete, lint-clean GitHub workflows**, not drafts or
snippets. They are here because the Agent's GitHub App may not push
`.github/workflows/`:

```
refusing to allow a GitHub App to create or update workflow
`.github/workflows/freshness-alert.yml` without `workflows` permission
```

| File | Audit item | What it does |
| --- | --- | --- |
| `licence-safe-ingest.yml` | 2 | Replaces the once-per-weekday cron with a crypto lane every 1.5h (credit arithmetic in the file's header) plus a daily full sweep for FX/FRED/World Bank/GLEIF |
| `quotes-warm.yml` | 2 | **INSTALLED 2026-12-28 (EB-primary cutover):** schedule removed — EventBridge Scheduler group `rishi-warm` (warm-a/warm-b/warm-c, 26 weekday ticks 03:45–10:00 UTC) is the in-session warmer; this file is the manual `workflow_dispatch` verification fallback (supersedes the earlier 02:47 UTC window proposal, which never installed) |
| `freshness-alert.yml` | 2 | Polls `/api/ingest/licence-safe/status` every 30 min and goes red when a required feed is outside its register budget |
| `sha-parity.yml` | 1 | Compares `/api/version` across every production host — the gate for "Vercel served `ad448c9f`, ECS served `fb26217c`" |

## Installing them

```bash
node scripts/ci/installPendingWorkflows.mjs --check   # what is missing / what drifted
node scripts/ci/installPendingWorkflows.mjs --apply    # copy into .github/workflows/
git add .github/workflows && git commit -m "ci: install the audit's schedules and gates"
```

Both modes lint the staged copies with the same `scripts/ci/workflowLint.mjs`
gate the live directory faces, so a broken file cannot be handed to whoever
installs it.

## Why they are not just dropped

`test/refreshLoop.test.ts` reads these copies. It recomputes the crypto
cadence against the register's budget and CoinMarketCap's credit ceiling from
the YAML in this directory, so the promises cannot rot while they wait. The
moment a file is installed, the test also asserts the live copy and the staged
copy are identical — an installed workflow that drifts from the reviewed one is
the same defect class as the broken `quotes-warm` this repo already paid for.

## Honest status

Until installed and observed for a week, audit item 1 and item 2 are
**authored, linted and tested — not live**. The schedules are not running, the
alarm is not armed, and no parity has been checked in production.

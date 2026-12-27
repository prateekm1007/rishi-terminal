# OPS-QUOTES-WARM — the quote-cache warmer does not run, and this is the fix

**Status (2026-12-27): broken on `main`, not fixable from an agent branch.**
Every scheduled `quotes-warm` run fails within seconds. The file carries a
step fragment — a `- name: / run:` list — between `on:` and `concurrency:`,
i.e. a step list with **no `jobs:` parent**. GitHub cannot parse the
workflow, so the warmer has not warmed the quote cache, and the price panel
has been serving whatever the cache last held.

The repair below is verified by `test/workflows.shape.test.ts`: it extracts
the YAML block from this document and runs the same linter CI runs on the
real directory, so this file cannot rot into an unverifiable claim.

**Why it is not already applied:** the agent's GitHub App installation has
`contents: write` but not the `workflows` permission, so a push touching
`.github/workflows/**` is rejected by GitHub itself:

```
! [remote rejected] ... (refusing to allow a GitHub App to create or update
  workflow `.github/workflows/quotes-warm.yml` without `workflows` permission)
```

Two ways to close it, both owner-side:
1. Grant the app the `workflows` scope (Settings → GitHub Apps → Permissions →
   Workflows: Read and write), then the patch can be replayed by an agent; or
2. Paste the file below over `.github/workflows/quotes-warm.yml` on `main`
   and delete the `quotes-warm.yml` entry from
   `scripts/ci/workflowShapeBaseline.json` in the same commit (the shape gate
   fails on that entry only while the file is still broken, and tells you to).

The only structural change from the broken version is that the Index strip
step moves **inside** `jobs.warm.steps`, and to the **front** so it still runs
when a warm slice exits non-zero (it is non-fatal by design and prints a
`::warning::`). Cron, concurrency, pacing and both secrets are unchanged.

```yaml
# Y2 (Round 12): the quote-cache warmer schedule.
#
# Why a GitHub Actions workflow: Vercel Hobby crons run at most once a day;
# the founder's Round-12 Y2 directions approve this free warmer. It calls
# the authenticated ingest endpoint every 15 minutes inside the NSE trading
# window (09:15-15:30 IST = 03:45-10:00 UTC) on weekdays.
#
# Schedule vs endpoint gating (defense in depth):
#   - cron fires 03:07-10:52 UTC on weekdays (the :15-offset window cannot
#     be expressed in cron's 5-field syntax, so the schedule is WIDER than
#     the session and the ENDPOINT gates precisely via marketState).
#   - R16 C4 repair (2026-10-05): the schedule had NEVER fired — zero
#     event=schedule runs (total_count=0) while the workflow was active on
#     main since Oct 4 and the 03:45/04:00/04:15/04:30 slots all passed
#     empty. Two changes: (a) this commit re-registers the schedule (a
#     default-branch change to the workflow file re-registers its cron),
#     and (b) the minutes shift OFF the :00/:15/:30/:45 boundaries to
#     :07/:22/:37/:52 — GitHub's documented guidance: "The schedule event
#     can be delayed during periods of high load ... To decrease the
#     chance of delay, schedule your workflow to run at a different time
#     of the hour." The old */15 form sat exactly on the worst spots.
#   - each run partitions the universe into 6 slices (916/6 ≈ 153 symbols
#     per request, well inside the function timeout) fired sequentially;
#     slice 0 also warms the index/crypto/gold tiles.
#   - the endpoint no-ops outside the session, so a misfired run is cheap.
#
# QUOTES_WARM_SECRET is a repo Actions secret holding the warmer's
# DEDICATED secret (Z2, Round 13) — set as a Vercel production env var of
# the same name. CRON_SECRET stays exclusive to the Vercel-cron ingest
# routes; neither secret opens the other's endpoint.

name: quotes-warm

on:
  schedule:
    - cron: "7-52/15 3-10 * * 1-5" # weekdays 03:07-10:52 UTC, off the high-load :00/:15/:30/:45 boundaries (R16 C4)
  workflow_dispatch: {} # manual runs for verification (endpoint gates market hours)

concurrency:
  group: quotes-warm
  cancel-in-progress: false # overlapping runs are safe (claim mechanism) — serialize anyway

jobs:
  warm:
    runs-on: ubuntu-latest
    steps:
      - name: Index strip ingest (NIFTY 50 / SENSEX — INDEXSTRIP, FD-32)
        # Non-fatal by design: a missing/failed leg renders the strip's
        # honest empty state; the warning line keeps the miss visible.
        run: |
          set -uo pipefail
          CODE=$(curl -s -o /tmp/indexstrip.json -w '%{http_code}' \
            -H "Authorization: Bearer ${{ secrets.CRON_SECRET }}" \
            "https://rishi-terminal.vercel.app/api/ingest/index-strip") || CODE=000
          echo "index-strip ingest HTTP $CODE"
          cat /tmp/indexstrip.json 2>/dev/null || true
          if [ "$CODE" != "200" ]; then
            echo "::warning::index-strip ingest HTTP $CODE — the strip renders its honest empty state (check the CRON_SECRET Actions secret; FD-32)"
          fi
      - name: Warm the quote cache (6 slices, paced)
        run: |
          set -euo pipefail
          BASE="https://rishi-terminal.vercel.app/api/ingest/quotes-warm"
          SLICES=6
          # Y2 follow-up: pace the slices ~75 s apart. Back-to-back slices
          # measured ~17% upstream 429 misses (Yahoo free tier throttles the
          # burst); spacing spreads the same request count across most of the
          # 15-minute window, and the next cycle retries whatever a cycle
          # misses (claims expire after 30 s). Total run stays under 10 min.
          for k in $(seq 0 $((SLICES - 1))); do
            if [ "$k" -gt 0 ]; then sleep 75; fi
            echo "== slice $k/$SLICES =="
            code=$(curl -s -o "/tmp/warm-$k.json" -w "%{http_code}" -X POST \
              -H "Authorization: Bearer ${{ secrets.QUOTES_WARM_SECRET }}" \
              "$BASE?slice=$k&of=$SLICES")
            echo "HTTP $code"
            cat "/tmp/warm-$k.json"
            echo
            if [ "$code" != "200" ]; then
              echo "warm slice $k failed with HTTP $code"
              exit 1
            fi
          done
          echo "== warmer run complete =="
```

## Where the gate runs

`scripts/ci/workflowLint.mjs` is enforced by `test/workflows.shape.test.ts`,
which the unit suite runs on every PR — no CI-file edit needed. Adding it as a
named CI step (`npm run check:workflows`) is a follow-up that needs the same
`workflows` permission the repair does.

## How to verify after applying

```bash
npm run check:workflows          # must print: PASS — 7 workflow(s)
gh workflow run quotes-warm.yml  # manual run (the endpoint gates market hours)
gh run list --workflow quotes-warm.yml --limit 1
```

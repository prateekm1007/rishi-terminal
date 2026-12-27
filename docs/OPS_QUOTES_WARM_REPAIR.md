# OPS-QUOTES-WARM — the quote-cache warmer that was not running

**Status (2026-12-27): FIXED on `main` by #557 at 07:48:54Z.** This document is
the incident record: what was wrong, how it was found, and the gate that stops
the next one.

Every scheduled `quotes-warm` run failed within seconds for days. The file
carried a step fragment — a `- name: / run:` list — between `on:` and
`concurrency:`, i.e. a step list with **no `jobs:` parent**. GitHub could not
parse the workflow, so the warmer never warmed the quote cache and the price
panel served whatever the cache last held ('the data warmer has not succeeded
recently' was live on `/` at 08:00Z today). #557 landed the same structural
repair independently (the index-strip leg moved inside `jobs.warm.steps`, plus
a `RISHI_BASE_URL` variable); the copy below is the version verified in this
branch before that merge.

The block below is verified by `test/workflows.shape.test.ts`: it extracts the
YAML and runs the same linter CI runs on the real directory, so this record
cannot rot into unverifiable prose.

**Why this branch could not push it:** the agent's GitHub App installation has
`contents: write` but not the `workflows` permission, so a push touching
`.github/workflows/**` is rejected by GitHub itself:

```
! [remote rejected] ... (refusing to allow a GitHub App to create or update
  workflow `.github/workflows/quotes-warm.yml` without `workflows` permission)
```

Granting the installation `workflows: write` would let an agent land workflow
edits directly; until then a workflow fix has to come from a branch whose owner
can push workflows (as #557 did).

The only structural change from the broken version: the Index strip step moves
**inside** `jobs.warm.steps`, and to the **front** so it still runs when a warm
slice exits non-zero (it is non-fatal by design and prints a `::warning::`).
Cron, concurrency, pacing and both secrets are unchanged.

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
which the unit suite runs on every PR — no CI-file edit needed, and no
allowlist: every checked-in workflow must parse and be shaped correctly.
Adding it as a named CI step (`npm run check:workflows`) is a follow-up that
needs the same `workflows` permission the repair did.

## How to verify after applying

```bash
npm run check:workflows          # must print: PASS — 7 workflow(s)
gh workflow run quotes-warm.yml  # manual run (the endpoint gates market hours)
gh run list --workflow quotes-warm.yml --limit 1
```

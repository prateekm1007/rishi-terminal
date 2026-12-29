#!/usr/bin/env bash
# Wait for the C8 deploy-cadence window to clear, re-run the failed CI
# workflow, then merge PR #631 once the required checks are green.
# C8: at most one production-relevant merge per 60 min.
set -u
cd /home/user/rishi-terminal
LOG=/tmp/cadence-merge.log
echo "$(date -u +%FT%TZ) watcher started" >> "$LOG"
for i in $(seq 1 90); do
  if node scripts/ci/deployCadence.mjs --pr --base origin/main >> "$LOG" 2>&1; then
    echo "$(date -u +%FT%TZ) cadence window clear — re-running failed CI" >> "$LOG"
    # Re-run the failed workflow so the PR's required checks go green
    # with the cleared window; wait for the re-run to finish before merging.
    run_id=$(gh run list --branch arena/d7b15c6d-rishi-terminal --limit 1 --json databaseId --jq '.[0].databaseId' 2>/dev/null || true)
    if [ -n "$run_id" ]; then
      gh run rerun "$run_id" >> "$LOG" 2>&1 || true
      gh run watch "$run_id" --exit-status >> "$LOG" 2>&1
      rc=$?
      echo "$(date -u +%FT%TZ) re-run exit code: $rc" >> "$LOG"
      if [ "$rc" -ne 0 ]; then
        echo "$(date -u +%FT%TZ) CI re-run failed — will keep waiting and retry" >> "$LOG"
        continue
      fi
    fi
    echo "$(date -u +%FT%TZ) CI green — merging PR #631" >> "$LOG"
    gh pr merge 631 --merge >> "$LOG" 2>&1
    rc=$?
    echo "$(date -u +%FT%TZ) merge exit code: $rc" >> "$LOG"
    exit "$rc"
  fi
  echo "$(date -u +%FT%TZ) cadence still blocked; waiting 60s" >> "$LOG"
  sleep 60
done
echo "$(date -u +%FT%TZ) watcher timed out without merge" >> "$LOG"
exit 1

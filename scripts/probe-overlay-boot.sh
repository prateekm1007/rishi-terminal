#!/usr/bin/env bash
# Overlay boot-clock experiment (token `overlaytimer`, 2026-12-31).
# Usage: overlay-boot-experiment.sh <label> [server-log]
# Phase 1: 130 s after boot with NO request at all.
# Phase 2: three page renders (they call the overlay getter).
# Phase 3: 130 s more.
# Then ONE cron-authed status read. That read refreshes a batch itself when
# nothing else did, so the honest figure is `filled_before_the_read`
# (= size − what this read fetched): what the server filled on its own.
set -u
B=http://localhost:3600
H='Authorization: Bearer localtest'
L=${1:-run}
LOG=${2:-/tmp/overlay-before.log}

count() { grep -c "$1" "$LOG" 2>/dev/null || true; }
scraper() { grep -c "^\[NSE\]\|^\[Yahoo\]\|^\[Screener\]" "$LOG" 2>/dev/null || true; }
ts() { date -u +%T; }

echo "[$L] $(ts) phase 1 start — no requests for 130 s (log: $LOG)"
sleep 130
echo "[$L] $(ts) phase 1 end: dynamic-usage errors=$(count 'Dynamic server usage') scraper lines=$(scraper)"

echo "[$L] $(ts) phase 2 — page renders"
for p in /stock/HDFCBANK /stock/RELIANCE /stocks; do
  printf '  %s -> %s\n' "$p" "$(curl -s -o /dev/null -w '%{http_code} %{time_total}s' "$B$p")"
done

echo "[$L] $(ts) phase 3 start — 130 s after the renders"
sleep 130
echo "[$L] $(ts) phase 3 end: dynamic-usage errors=$(count 'Dynamic server usage') scraper lines=$(scraper)"

R=$(curl -s -H "$H" "$B/api/ingest/fundamentals")
echo "[$L] $(ts) status read: $R"
printf '%s' "$R" | python3 -c 'import sys,json
d=json.load(sys.stdin); s=d["stats"]
print("  size=%d refreshed_by_this_read=%d filled_before_the_read=%d" % (s["size"], d["refreshed"], s["size"]-d["refreshed"]))'
echo "[$L] symbols whose scrape failed with Dynamic server usage: $(grep -o 'fetch error for [A-Z]*' "$LOG" | awk '{print $4}' | sort -u | tr '\n' ' ')"
echo "[$L] $(ts) done"

# Phase −1 re-measure — 2026-12-30 (production baseline at `320eaa18`)

Additive evidence: the 2026-12-29 files in the parent folder are untouched. This folder
re-measures the Phase −1 gates on the live ECS origin after the screenshot script was
fixed (the earlier captures were taken behind the first-visit disclaimer modal; the
script now seeds `rishi_disclaimer_v2=accepted` and the theme before any page script).

Production origin measured: `https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws`
serving `320eaa18fd8d12f4ad5238ad6c24565074f5769e` (`version.json`, 03:37:08Z).

## Gates

| Gate | Target | Measured | Result | File |
| --- | --- | --- | --- | --- |
| `/lab` navigation latency | P95 < 2500 ms over ≥ 100 navigations, 0 timeouts | 100 navigations · P50 323 ms · P95 403 ms · P99 1783 ms · 0 timeouts | PASS | `lab-nav-100x-p95-2026-12-30.json` |
| `/lab` cold loads | 10 consecutive cold loads, 0 timeouts | 10/10 · 1602–1744 ms · 0 timeouts | PASS | `lab-cold-loads-10x-2026-12-30.json` |
| `/news` count | cards render; no empty/failure state | API 303 items · DOM 321 cards · no empty or failure state | PASS | `news-count-2026-12-30.json` |

`/news` root cause of the earlier "empty" reading: the page was screenshotted behind the
disclaimer modal, not an empty feed — with the modal dismissed the DOM carries 321 cards
from a 303-item API payload (`news.out`, `news-count-2026-12-30.json`).

## Provider snapshot

`licence-status.json` and `health.json` are the raw provider/licence and health payloads
at measurement time (one provider verdict STALE and one MISSING on the licence-safe lane;
per-provider verdicts are in the file). Quote-cache coverage was 0/898 equities at
03:37Z — outside the NSE session — and is recorded as observed, not adjusted.

## Screenshots

`screenshots/` — 78 captures across the shell routes at 1440 / 768 / 390 in light and
dark themes, taken with the disclaimer dismissed (`screenshots.out` holds the run log).

## Follow-up (code change, separate PR)

The script fixes themselves (`scripts/phase-minus-one/*.cjs`: `require('@playwright/test')`
resolution, disclaimer/theme seeding in `screenshots.cjs`) are not in this docs-only
change; they land in a code PR so this evidence stays reproducible from the repo.

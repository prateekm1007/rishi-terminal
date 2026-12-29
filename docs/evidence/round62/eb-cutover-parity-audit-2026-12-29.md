# EB-cutover live parity re-audit — Tue 2026-12-29, ~11:45-11:55 IST (06:25-06:30 UTC)

Build under audit: **`a7799e47`** on AWS ECS (`/api/version` → `{"sha":"a7799e47dc232be3c4961fab94bed5ec980989f2","shaSource":"VERCEL_GIT_COMMIT_SHA","host":"aws-ecs"}`, verified 06:29:46Z). The EventBridge-primary warmer is the only in-session warmer (zero GitHub `quotes-warm` runs on Dec 29 — `total_count: 339`, latest #339 Dec 28 `workflow_dispatch`).

## What was done

Headless-browser crawl (Chromium, 1280x900) over the ten routes the auditor named: `/`, `/stocks`, `/stock/TCS`, `/stock/DRREDDY`, `/lab?tab=intelligence`, `/pulse?tab=breadth`, `/crypto/BTC`, `/forex/USDINR`, `/bonds`, `/news`. Full-page screenshots + per-route console-error capture in this directory (`crawl-report.txt` + `*.jpg`).

## Route results — 10/10 rendered, 0 console errors

| Route | HTTP | Console errors | Screenshot |
|---|---|---|---|
| `/` | 200 | 0 | `home.jpg` |
| `/stocks` | 200 | 0 | `stocks.jpg` |
| `/stock/TCS` | 200 | 0 | `stock-tcs.jpg` |
| `/stock/DRREDDY` | 200 | 0 | `stock-drreddy.jpg` |
| `/lab?tab=intelligence` | 200 | 0 | `lab-intelligence.jpg` |
| `/pulse?tab=breadth` | 200 | 0 | `pulse-breadth.jpg` |
| `/crypto/BTC` | 200 | 0 | `crypto-btc.jpg` |
| `/forex/USDINR` | 200 | 0 | `forex-usdinr.jpg` |
| `/bonds` | 200 | 0 | `bonds.jpg` |
| `/news` | 200 | 0 | `news.jpg` (viewport; the full-page capture is a 6 MB infinite scroll) |

## Prior-P0 stays-dead checks (all dead)

- **Movers Δ₹ arithmetic (the percent-duplicate P0):** all 10 NSE rows on the live homepage re-verified by code — Δ₹/(ltp−Δ₹)×100 matches the shown % within ±0.05, e.g. `SUNPHARMA ₹2,175.8 ▲ +1.25% (+26.80)` → prev 2149.0, 26.80/2149.0 = 1.247%. **10/10 PASS**; the `+X% (+X)` duplicate signature is absent (regex-checked).
- **Movers snapshot freshness (the stale-Monday-snapshot observation from 09:36 IST):** all NSE rows now stamp `Tue 29 Dec` intraday — the first tick after the morning observation refreshed the panel; the `nse-movers` path is serving today's session.
- **FD-33 null-seed contract:** Intelligence surfaces show `—` (not `0`) over unobserved rows on `/lab?tab=intelligence` (screenshot on record).
- **Quote-cache liveness under EventBridge warming:** `/api/health` 06:29:46Z — `equities.fresh 574/898`, `tiles 9/19`, `lastPriceIngestAt 2026-12-29 06:29:06` (minute cadence, inside the 09:15-15:30 IST session).

## Open items observed on this build (fixes in flight, not regressions)

- `/api/version` read `a7799e47` at audit time (06:29:46Z); the same-day merge `76243ff7` (#620, workflows-only) DID trigger the ECS deploy workflow (#46, success 06:26:56Z — correction: the ignored-build-step exemption is a Vercel-CI convention, not this repo's ECS path), and the rollout completed after the crawl: `/api/version` → `76243ff7` at 06:38:21Z. App code is identical between the two SHAs (the merge touches `.github/workflows/` only), so every finding above applies to the deployed build either way.
- Tile stamps on `/` range 11:30-11:45 IST with one tile at 03:06 IST — the slice-0-only tile ride (15-minute cadence) is still this build's behavior; **#623** warms tiles on every tick.
- `/stocks` screenable count still grows with the overlay fill (`40 → 47 of 898` in 75 s, observed 10:52-10:53 IST) — the per-bundle overlay store is this build's behavior; **#621** makes the store globalThis-shared and re-carries the fundamentals leg every tick.
- `/stock/INFY?_rsc` prefetch **did not reproduce** the morning 500 (page 200; the `_rsc` probe answers 307 today). Kept on #619's list as intermittent (P1-14).
- Issue #619's P1-8 (slow `/api/prices/batch`, up to 10.5 s on `/commodities`) is unchanged on this build — not in this batch's scope; the morning crawl's per-call timings are preserved in the audit-branch evidence pulled before the branch's deletion (local archive `download/audit-619-evidence/` in the ops sandbox; branch `audit/live-crawl-2026-12-28` deleted 2026-12-29 ~05:57Z, delete → 404 verified).

## Verdict

Parity holds on `a7799e47` under EventBridge-primary warming: every route renders with zero console errors, every previously-fixed P0 stays dead, and the remaining #619 P0/P1 items have in-flight fixes (#621 P0-1 overlay, #622 P0-2/P0-5, #623 P0-4/P1-6) queued behind the C8 merge cadence.

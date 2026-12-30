# Phase −1 — gate-closing record (v8.1 Master Storybook build)

Date window: 2026-12-29T19:45–19:53Z · Live host: ECS `ap-southeast-2`,
deployed SHA `3af5c6ba` (verified via `/api/version`: `host: aws-ecs`,
`node: v22.24.0`). All measurements below were taken against that live host,
not against a local dev server.

## Gate items

| # | Item | Target | Measured | Verdict | Raw evidence |
|---|---|---|---|---|---|
| 1 | `/lab` navigation latency | ≥100 navigations, P95 < 2.5 s, 0 timeouts | 100 navs: P50 332 ms, **P95 964 ms**, P99 14.5 s, 0 timeouts, 0 errors | **PASS** | `lab-nav-100x-p95-2026-12-29.json` (incl. all 100 times) |
| 2 | `/lab` cold loads | 10 consecutive cold (fresh-process) loads, 0 timeouts | 10/10 at 1426–1812 ms, 0 timeouts | **PASS** | `lab-cold-loads-10x-2026-12-29.json` |
| 3 | `/news` empty-state root cause | measured, documented | By-design transient pre-hydration first paint + progressive render; DOM settles at **332** cards; empty/failure states not visible; API healthy (306 markets-only / 332 region=ALL) | **PASS** | `news-count-2026-12-29.json`, `news-empty-state-root-cause-2026-12-29.md`, `scripts/phase-minus-one/news-probe.cjs` |
| 4 | Provider freshness / SLAs | recorded, no invented numbers (C38) | 17-feed licence register state verbatim from `licence-safe/status` + `health` at 19:45Z; cmc-crypto STALE (19.5 h vs 2 h budget) flagged; nse-quote-api MISSING on this lane (by design — quote_cache path); quoteCache 0/898 fresh explained as post-close no-op | **PASS (recorded)** | `provider-sla-and-freshness-2026-12-29.md` |
| 5 | Canonical domain ECS vs Vercel | founder sign-off | ECS authoritative since 2026-12-28 EventBridge cutover; Vercel prod at capture served `1934cd03` (5 commits behind main) | **OPEN — founder decision required** | decision doc + this record |
| 6 | Screenshots 390/768/1440 × light/dark | real captures, no overflow at 390, theme actually applied | **78/78 ok** (13 routes × 3 widths × 2 themes); every `themeActual` matches the requested preset; **zero horizontal-overflow flags at 390 px**; smallest PNG 45 KB (no blank captures); manifest with per-item status/overflow/themeActual | **PASS** | `screenshots/manifest.json` + 78 PNGs |

## Notes for Phase 0 and beyond

- **P99 outlier (14.5 s)** on one of the 100 warm navs: within the gate (P95-only
  target), recorded in the raw JSON for scrutiny; likely a GC/cold-cache event on
  a single navigation. Re-measure if Phase 0 finds nothing else.
- **Systemic nested `<main>`** (AppShell `shell-main` + 24 page-level `<main>`
  wrappers): logged as a **Phase 5 WCAG/landmark** target, not to be fixed in
  Phase −1. See `news-empty-state-root-cause-2026-12-29.md`.
- **OA-6** (RISHI_BASE_URL → ECS + `mode=store` ingest run for cmc-crypto 2→15
  coins) and **OA-8** (first in-session warm-tick verification, due
  2026-12-29 ~09:30 IST) still affect provider SLA states; neither is a −1 gate.
- **Canonical-domain decision** is the only −1 item that cannot close without
  the founder; everything else is measured.

## Repro

All scripts live in `scripts/phase-minus-one/` (node + system playwright
chromium, no repo dev server required — they hit the live ECS URL by default):

```
node scripts/phase-minus-one/measure-lab-nav.cjs   # 100 warm /lab navs
node scripts/phase-minus-one/measure-lab-cold.cjs  # 10 cold /lab loads
node scripts/phase-minus-one/news-count.cjs        # /news count + empty-state
node scripts/phase-minus-one/news-probe.cjs        # console/request trace
node scripts/phase-minus-one/screenshots.cjs <url> <outDir>
```

Raw outputs are copied into this directory at capture time (C25).

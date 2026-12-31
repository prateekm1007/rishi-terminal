# Phase 5 — v8.8 stock detail: single-scroll research sections (PR #685)

Merged 2026-12-31T00:04:40Z as `7e516752`; live on AWS ECS (`/api/version` reported the merge SHA at 00:12:30Z).

## What changed on `/stock/[symbol]`

The eight section tabs whose bodies looked alike were replaced by **one** chart-first
workspace (the v88 `StockDetailWorkspace`, #681, fed by `/api/stock-detail`) followed by
distinct, numbered, single-scroll research sections with a scroll-aware anchor strip:

`1 Chart · 2 Fundamentals · 3 Financials · 4 Shareholding · 5 Peers · 6 Rishi Wisdom ·
7 Evidence & Filings · 8 Research Chat · 9 Story`

Every former `?tab=` link scrolls to its section. The Evidence & Filings index gives every
metric group a direct **Inspect** entry point, including the groups with no feed.

## Files

| File | What it shows |
|---|---|
| `stock-1440-light.png` | RELIANCE at 1440×900 — anchor strip above the chart workspace (candles, overlays, technical pulse rail) |
| `stock-390-light.png` | RELIANCE at 390×844 — the anchor strip scrolls instead of squeezing; workspace stacks |
| `research-sections-1440.png` | the research sections, Fundamentals → Research Chat: metrics grid, quarterly chart, shareholding bar, peers table, no-verdict record, evidence index |
| `evidence-drawer-390.png` | the Research Evidence drawer at 390 px (Fundamentals group); the table scrolls inside its wrapper |
| `manifest.json` | the probe's raw results: 3 equities × 1440/390 × light/dark + one legacy-link load per equity |

## Probe (local production build of the merged commit, 2026-12-30T23:5xZ)

`scripts/probe-stock88.mjs http://localhost:3600 <out> RELIANCE,SBIN,TCS`

| Check | Result |
|---|---|
| First byte (no JS): 9/9 sections, exactly 1 chart workspace, 9 anchor links, evidence index, no tab strip | PASS — 3/3 equities |
| axe WCAG 2.0/2.1/2.2 A+AA over the chart section, research sections, anchor strip | PASS — 0 violations, 12/12 combos |
| CLS, phones (390) | PASS — 0.0007–0.0011, 6/6 combos |
| CLS, desktop (1440) | 0.0104–0.0109 locally: 0.0036 shell-ticker late fill + 0.0068 chart library's pane table settling 2 px on first data. The repo gate `c5-cls-stock` passes. |
| 44 px touch targets (390) | PASS — anchor strip and section controls |
| Timeframe switch stays ready; "Previous bar" changes the HUD | PASS |
| Page-level evidence drawer (Fundamentals): rows, focus moves in, Escape closes | PASS |
| Bundle evidence drawer (technicals) from the same index: 12 records, Escape closes | PASS |
| Anchor click → Peers in view and marked current | PASS |
| `?tab=technicals` lands on the Chart section (top 56 px) | PASS — 3/3 |

## Live verification (production, after the ECS deploy)

Same probe against `https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws`, RELIANCE:
**0 failures** in all 4 combos — CLS 0.0069 (1440) / 0.0000 (390), axe clean, both drawers,
anchor state, legacy link. First-byte HTML for RELIANCE, SBIN, TCS and INFY: 9 sections,
1 chart workspace, 9 anchor links, no tab strip.

## Honest notes

- The chart workspace, its bundle mapping and the indicator series are the parallel lane's
  modules (#678, #681); this branch's earlier duplicates were deleted (C4). Changes made
  inside the merged workspace for this page to hold together: skeleton reserves the ready
  height per width band, height-stable head/HUD/name, AA-safe active-button ink.
- `a8-presentation`'s two fixture-route tests fail before and after this change (reproduced
  against the live build); `/evidence-fixtures` is untouched here.
- `PriceChart.tsx` / `TechnicalIndicators.tsx` are superseded but kept (three tests pin their sources).
- Phone height reservation assumes at most a two-line company name below 600 px (measured on
  RELIANCE, SBIN, TCS across 13 widths).

# P1-GLOBAL-COMMAND — live ECS verification (C6)

**Deployed SHA** `1934cd03c76632017f65c7bdfc4205027be83533` (merge of PR #647), read from `GET /api/version`
(`shaSource: VERCEL_GIT_COMMIT_SHA`, `host: aws-ecs`) at 2026-12-29T18:10Z, ≈16 min after the merge (17:53:44Z).
Raw outputs: `p1-live/production-verify.txt` (SSR facts + hydrated probe), `p1-live/screens.txt` / `probe-report.json`
(console/page/HTTP summary), `p1-live/desktop.jpg`, `p1-live/mobile-columns.jpg`, `p1-live/chat-prefill.txt`.

## Gate — desktop + mobile screenshots, balanced heights, zero clipping, live timestamps

| Check (route `/`) | Desktop 1440×900 | Mobile 390×844 |
|---|---|---|
| HTTP / console errors / page errors / 4xx-5xx | 200 / 0 / 0 / 0 | 200 / 0 / 0 / 0 |
| Failed requests | 3 × `net::ERR_ABORTED` on `?_rsc=` prefetches (`/rishis`, `/stocks`) — router-cancelled prefetches, no console error | same class |
| Top 3-card row (`[data-home-top-row] > *`) | 459×297 each — equal height | single column, 366 wide |
| Hero → World Markets → Desk → 5 Things → Conviction | all `clippedRight: false`, width 1408 | all `clippedRight: false`, width 366 |
| Content width overflow | none (sections span x=16…1424) | none (x=12…378) |

SSR facts (curl, tags stripped): `GLOBAL COMMAND BRIEFING · 2026-12-29 IST`; `5 Things Moving Markets Today`;
`Top Conviction Stocks`; `World Markets`; `Global Multi-Asset Desk`; **5** `href="/chat?q=…"` links.

Live stamps observed after hydration (verbatim): `Yahoo Finance · Tue 29 Dec, 15:41 IST` (benchmarks),
`CoinMarketCap · Tue 29 Dec, 15:33 IST` (BTC), `Source: NSE · Tue 29 Dec, 15:57 IST` (movers), `Yahoo Finance · Tue 29 Dec, 03:06 IST` (S&P 500).

## `Ask Rishi →` deep-link (the handoff, not a send)

`/chat?q=What%20moved%20NIFTY%20today%3F` → the composer (`input[placeholder^="Ask"]`) reads `What moved NIFTY today?`
at mount; `POST /api/chat` count **0** (`p1-live/chat-prefill.txt`). The first probe read `[""]` because it matched
the picker's search box (the composer mounts after `/api/stock/TCS` resolves) — probe error, not a product one.

## Honest states seen (kept, per FD — no fixture fallback)

- First renders for ≈1 min after the rollout: World Markets / Desk / 5 Things tiles as `UNAVAILABLE` (ISR cold), then the
  same tiles carried live values once regenerated — the "self-heal" the P0 evidence describes.
- `Top Conviction Stocks — — UNAVAILABLE` + "3 live-fundamentals verdicts produced today — the ranked panels populate
  once the daily pool reaches 5." (pool below the threshold; no invented ranking).
- Lens readout: "USD/INR is not observed right now — no rupee read is made." (`USD/INR` row absent from the cache).

## Observation — two stores, two stamps for one index (flagged, NOT changed in P1)

Hero strip: `NIFTY 50 ▼ 0.66%` attributed `Yahoo Finance · Tue 29 Dec, 15:30 IST` (index-strip store, migration 041 —
the same rows the ticker strip renders at SSR). Benchmarks card: `NIFTY 50 25,274.85 ▼ 0.46%` · `15:41 IST` (shared
quote cache via `useLivePrices`). Each number is bound to its own backend store and stamped; the level is identical, the
day-change differs. The strip snapshot had no rendering surface on `/` before P1 (`IndexStripPanel` has no mount
at 818502d8); P1's hero is the first surface to put the strip figure next to the quote-cache figure, so the
difference is now visible. Follow-up candidate (one store for the hero clauses, or a stamp-difference disclosure).
Also: the ISR HTML renders `Market Mood — — UNAVAILABLE` and the hydrated card fills `28 / 100 · Bearish` from
`/api/pulse/breadth` — the card's own fetch path, unchanged since P0.

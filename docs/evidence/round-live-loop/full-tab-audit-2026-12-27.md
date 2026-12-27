# Full-tab live audit — 2026-12-27 (session ea526b21)

Method: every primary/secondary tab + key APIs probed live on the ECS host
(`ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws`) at
~10:39Z (market closed, Sunday), root causes traced in code on `ad448c9`,
fixes landed in one PR, then re-probed. Local audits at audit start:
routeAudit PASS (83 routes), freeAccessAudit PASS, aiLoopAudit 8/8.

ECS served `fb26217` during the audit (the `ad448c9` deploy run
`52096029441` reported success but the task had not rolled yet — see the
IN10YS row). All findings below were verified in code, not just on the
lagging build.

## Fixed in this PR (presentation honesty — labels derive from entry status)

| Surface | Defect (live-probed) | Fix |
|---|---|---|
| Footer (all routes) | "/crypto: live quotes from CoinGecko where labelled LIVE" — transport deleted in #569 | CoinMarketCap stored-feed line, LIVE/CACHED per chip |
| Footer /forex, /commodities | Whole-surface "static reference dataset" contradicted per-row CACHED chips | REFERENCE-row-scoped disclosure |
| Footer /bonds, /pulse | Same blanket-static pattern | Stored-yield / as-of-scoped lines |
| /commodities cards | "⚡ LIVE" over CACHED stored quotes (price-presence gate) | Badge gated on `presentationState` === live; CACHED badge otherwise |
| /crypto/[symbol] | Hero chip LIVE + hard-coded "LIVE PRICE CHART" over CACHED replay; chart fed the static registry price | `presentationState` + `priceChartHeading` (forex-detail precedent); chart price = observed only |
| /crypto list | Literal `$...` / `...` placeholders for unobserved coins | Honest `—` + per-row UNAVAILABLE chip; `…` only while loading |
| /bonds list | Stored FRED yields badged LIVE (price-presence `ytmIsLive`); avg chip "LIVE 4/15"; header "Live - Updated" | Status-derived live/cached split; aggregate chip downgrades to CACHED when any replay is in the pool; header clock uses the observation time |
| /bonds/[symbol] | Hero "LIVE PRICE" over any priced entry, no provenance chip | State-derived label + ProvenanceChip; static price never rendered |
| /news + homepage panel | SPORTS (cricket/IPL) items mixed into the default market feed | Server default aggregate excludes SPORTS (`selectRssFeeds`); /news "ALL" → "ALL MARKETS", SPORTS behind its tab |
| /news links | Google News redirect URLs as article links | Publisher URL from RSS `<source url>` when the link is a Google redirect (`articleLinkFromItemXml`) |

Pins: `test/liveBadgeHonesty.ea526b21.test.ts` (14 tests, red pre-fix);
`test/liveClaims.zero.test.ts` positive control updated with dated
justification (CoinGecko transport deleted in #569).

## Verified correct as-is (no change)

- /pulse macro null cards (`—` for 10Y G-Sec/CAD/reserves — honest nulls,
  no stale statics); World Bank annual section labelled LIVE-direct.
- /stock/[symbol] seed rows: no verdicts shown, `price: null` seed-basis.
- /fno "requires rights-cleared data — currently unavailable" honesty.
- /pricing free/no-tiers; /alerts auth gate; /investors production 404
  gate (`investorsRouteEnabled()` — by design, not an outage).
- Homepage ticker tape renders the symbol list twice — deliberate
  seamless-marquee duplication (`[...TICKER_SYMS, ...TICKER_SYMS]` in
  DashboardClient), not a defect.
- Stat-pill counts 0 on /stocks: seed rows carry no verdicts, counted
  honestly (F008 semantics preserved).

## Owned by in-flight PRs (collision-checked, deliberately untouched)

- One-price movers (homepage ₹2,286.8 vs /stocks ₹2,674.50 for ADANIENT,
  different source/session), movers footnote provenance, quotePath
  session-coherence (`marketFreshness`/`sessionDate` from wall clock),
  896→898 universe pins: **#572** (`feat/b3-b5-honest-lane`, in flight);
  movers footnote: **#575**. This PR touches none of their files
  (checked via `gh pr view --json files`).

## Data-pipeline gaps (owner actions, not code)

- `/api/macro/live` nulls for reserves/CAD/india10y/fedfunds/usCPI:
  stored DB lacks those rows; ingest defaults already request them
  (`licenceSafeSources`). Needs one `mode=store` run — **OA-6**
  (deadline Mon 2026-12-28 09:22 IST). /pulse masks this via the
  live-direct World Bank fetch, which is itself honestly labelled.
- `/api/health` quoteCache fresh 0/898 + tiles 0/17 while `status` is
  derived from the ingestion SLO only (Y2 "telemetry, never severity" —
  a deliberate round-12 design, pinned in `test/health.test.ts`).
  Freshness IS disclosed in the body for monitors to alert on. Flipping
  severity on the 30-minute coverage window would flap `degraded`
  nightly (the warmer runs weekday market hours only) — recorded here
  for a founder decision rather than changed unilaterally.
- IN10YS `STATIC 7.2` on ECS at audit time: ECS still served `fb26217`;
  the one-value fix is #573 (`ad448c9`, stored FRED monthly series).
  Re-probe after the ECS task rolls past the deploy-lag (the deploy run
  reported success at ~10:40Z while `/api/version` still read `fb26217`
  at 10:45Z — task replacement lag, to re-verify live post-merge).
  **Update 11:20Z:** ECS still served `fb26217` 40 min after the deploy
  run went green (the workflow submits the Express Mode update and does
  not wait for stability — all steps success). The same probe on Vercel
  (`ad448c9` code) returned `UNAVAILABLE` for IN10YS — the #573 fix is
  live and honest (stored-or-null; the FRED row lands with the OA-6
  store run). The ECS roll lag beyond ~40 min is unexplained from the
  sandbox (no AWS API access; runner logs unreachable) — owner check:
  ECS Express service → Deployments for a stuck/failed rollout of
  revision `ecs-ad448c9f5b03`. Re-verified again post-merge.
- `/crypto` shows 2/12 coins: CMC store holds BTC/ETH only until the
  OA-6 `mode=store` run expands it to the 15-symbol universe. SOL
  correctly UNAVAILABLE (never fabricated).
- IN182DTB (matured Nov 2026) still listed on /bonds with a MATURED
  badge and no yield — labelled historical reference; replacing the
  instrument is a founder data decision (FD-9, per the row's own title).

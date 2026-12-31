# Evidence honesty on /stock/[symbol] (hotfix `fix/evidence-honesty`)

Owner order 2026-12-31 (token `evidence-honesty`): the Evidence state and value type
must come from the actual data quality and feed status — seed shows as seed, a failed
feed as unavailable; label seed P/E and ROE in the peer table; failing tests first for
DIXON (seed), RELIANCE (delayed) and a dead feed; `app/stock/[symbol]/page.tsx` and
`components/stockDetail/StockDetailWorkspaceView.tsx` are not touched; the Financials
and Shareholding feeds stay.

## Fail-first

`test/evidenceHonesty.test.ts` was written before any implementation and run RED:

```
Error: Cannot find package '@/components/stock/detail/evidenceState'
 Test Files  1 failed (1)
```

After the pure module existed and before the components were rewired (00:49Z):

```
 Test Files  1 failed (1)
      Tests  4 failed | 11 passed (15)      ← the four source pins on ResearchEvidence / EvidenceSection / FeedState / PeerComparison
```

Final: `Tests 18 passed (18)`; full suite `399 files, 4302 tests` green; `tsc` 0; eslint 0.

Two pins were corrected while the module was being written, both because the first
draft assumed something the engine does not do:

- D/E's engine key is `de` (not `debtToEquity`), and P/B is always `source: "derived"`.
  The test now pins the real shape: P/B on a seed record is `derived` **and** classed
  seed, because its provenance follows its operands (seed price / seed book value).
- A live field without a vendor timestamp (the real Screener shape — `lastUpdated: null`
  by design) is DELAYED / observed under the project's own rule in `lib/dataQuality.ts`
  ("live-sourced but undated → delayed"), never unavailable. Pinned by a new test.

## Local production-build probe (`scripts/probe-evidence-honesty.mjs`, 2026-12-31T01:14Z)

Raw results: `evidence-honesty-probe.json`. **9/9 checks passed.**

| Case | Surface | Result |
|---|---|---|
| DIXON (seed record) | Evidence index, Fundamentals row | "Seed — illustrative, not an observation" (`evidence-honesty-index-seed.png`) |
| DIXON | Evidence index, Rishi assessment rows | "Unavailable — nothing shown in its place" (was "Derived") |
| DIXON | Evidence index, Quarterly / Shareholding | DELAYED badge + "live feed answered · delayed by publication" (the feed answered live for DIXON) |
| DIXON | Drawer, Fundamentals | SIMULATED · seed record (illustrative — not an observation) · Simulated; calculation cell "P/E seed · P/B seed-derived · ROE seed · D/E seed" |
| RELIANCE, no live bulk | Peer table | every P/E and ROE cell carries a visible SEED tag (`evidence-honesty-peer-seed-labels.png`); a missing value renders "—" |
| RELIANCE, live bulk | Peer table | every cell `data-provenance="live"`, no seed tag |
| Dead feed (quarterly → 503 `live source unavailable`, shareholding → request aborted) | Evidence index | UNAVAILABLE badge + "feed unavailable — nothing shown in its place" on both rows |
| Dead feed | Drawer, Quarterly financials | UNAVAILABLE · — · unavailable; limitations: "Feed unavailable: live source unavailable. Nothing is shown in its place." (`evidence-honesty-dead-feed-drawer.png`) |

## Bundle ratchet (second commit)

CI's first run on `f3f728e5` failed the E6-02 ratchet: `/stock/[symbol]` first-load JS 175.6 kB against the 171.2 kB ratchet (+4.4 kB; tolerance +2 kB). The first version pulled the whole evidence vocabulary and the liveness classifier's module into the page's first-load JS. Fixes, measured with `scripts/bundleBudget.ts` on a local production build: the pure liveness classifier moved to `lib/fundamentalsLiveness.ts` (re-exported by `lib/liveFundamentals.ts`, so every existing import keeps working); `peerRatioProvenance` and `feedEvidence` moved to the small modules that use them (`peerRatio.ts`, `feedStatus.ts`), re-exported from `evidenceState.ts`; the two feed-state cells load through `FeedStateLazy` (same placeholder line, so nothing shifts). Result: **172.2 kB — OK (12 scripts)**. The probe was re-run on that build: 9/9.

## Not changed here — reported

- **DIXON shows two prices.** One window on production, 2026-12-31T00:44:02–00:44:19Z:
  home Today chip "DIXON −5.56%" and movers tile ₹11,446; stock-page server HTML price
  widget "Delayed · Yahoo Finance ₹11,446.00 ▼ −5.56% (−674.00) as of Wed 30 Dec, 15:30 IST";
  the hydrated widget ₹11,446.00; `POST /api/prices/batch` → `price 11446, change −674
  (−5.561%), source yahoo-bulk, status CACHED, observedAt 2026-12-30T10:00:03Z`.
  But `GET /api/stock-detail/DIXON?tf=1Y` → `quote.ltp 12120, previous_close 12325,
  absolute_change −205 (−1.66%), status DELAYED, observed_at 2026-12-30T10:10:02Z`, while
  its own last weekly bar closes at 11400. Provider check (Yahoo chart, DIXON.NS, 1d):
  closes 23 Dec 12420 · 24 Dec 12384 · 28 Dec 12325 · 29 Dec 12120 · 30 Dec none
  (volume 4,172,714); meta `regularMarketPrice 11400`, `regularMarketTime
  2026-12-30T10:10:02Z`. The bundle's "LTP" is the previous session's close carrying a
  30 Dec observation time because the 30 Dec daily bar has no close. The bundle is the
  parallel lane's module (`lib/stockDetail/*`); nothing was changed.
- **Production fundamentals overlay is empty.** At 01:09–01:11Z every sampled stock page
  (RELIANCE, TCS, INFY, SBIN, HDFCBANK, ICICIBANK, ADANIENT, TATAMOTORS, DIXON) rendered
  "data quality: seed", so verdicts are suppressed on all of them, while
  `POST /api/fundamentals` returns live Screener values for the same symbols
  (RELIANCE `pe 20.1, roe 8.91, source screener`). The overlay is an in-process cache
  (`lib/screener/liveOverlay.ts`) filled by the EventBridge warm tick or a page-render
  timer; the `warm-aws-probe` workflow last ran 2026-12-29T07:52Z. Reading the overlay's
  size needs the cron-authed `GET /api/ingest/fundamentals`, which this session cannot
  call — recorded as an owner action, not fixed here.
- `fcfMargin` is resolved from the seed's `fcf`/`rev` even on a live record
  (`lib/scoring/index.ts`); it is not part of the P/E · P/B · ROE · D/E group labelled here.

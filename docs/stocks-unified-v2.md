# Stocks Unified v2 — screener → snippet → 9-tab dossier

**Founder order (2027-01-02, in-session):** the prototype
`rishi_stocks_unified_v2_native_single_dom_screener_full_lupin_dossier.html` and the
spec *"Scaling Stocks Unified v2 to All ~900 Equities (Coder Implementation Spec)"*.
Core flow: `/stocks` (opening screener) → click a row → **Quick Snippet drawer**
(default) → **Open full 9-section dossier** (`/stock/:symbol?tab=…`), with an
**On click: Full Dossier** preference that skips the drawer.

This page records what shipped, what each contract serves, and what is
deliberately **not wired**. Governing rules: CONSTITUTION C1/C2/C18/C34/C36 and
FD-37 (no borrowing, canonical identity, design-package data is never production
data, evidence per metric).

## Relationship to v8.8 (recorded, not silent)

v8.8 §05 made the stock detail a single-scroll page with an anchor strip
(`test/v88.stockWorkspace.test.ts` pinned "anchor nav, not tabs"). This order
reverses the container: the same nine sections are now **tabs** with `?tab=`
deep links. The section list, ids and numbering are unchanged; every research
module is still present; the anchor strip survives unchanged for the commodity
workspace. The structural pins in `test/v88.stockWorkspace.test.ts` were
rewritten with the order named. The founder/auditor may want to record this as
a numbered decision (FD-38) since it supersedes a v8.8 pin.

## What the viewer gets

| Surface | Behaviour | Keys / state |
|---|---|---|
| `/stocks` | Row or scatter-dot click opens the Quick Snippet drawer, or navigates to the dossier by preference. Hover intent (~120 ms) prefetches the snippet. The table, pills, query engine and pagination are unchanged. | `rishi_click_pref_v2` = `snippet` \| `detail`; `?preview=SYMBOL` is written on open so mobile Back closes the drawer |
| My Brief (on `/stocks`) | Pinned symbols + desk note — the SHARED keys Today and Pulse already own | `rishi_pulse_pins_v3`, `rishi_pulse_note_v3` |
| `/stock/[symbol]` | Nine tabs, one visible panel at a time, URL-driven. Tab bodies are server-rendered in the first byte; client-only chart islands mount the first time their tab is opened and stay mounted. | `?tab=chart\|fundamentals\|financials\|shareholding\|peers\|wisdom\|evidence\|chat\|story` (legacy v8.8 spellings mapped) |
| Tab 9 · Story & Journal | A per-instrument decision journal | `rishi_j_<instrument_id>` — isolated strictly by canonical instrument_id |

The server always renders the Chart tab (the page is ISR and never reads
`searchParams`); the client controller adopts `?tab=` on mount.

## API contracts (`/api/v1/stocks`)

Every route validates its input **before** any upstream work, carries the repo's
persistent per-IP rate limit (fails open), and answers errors generic outward.
A bare ticker is refused with 400 — the API is keyed by the canonical
`instrument_id` (`EXCHANGE:SYMBOL:ISIN`, e.g. `NSE:LUPIN:INE326A01037`); an
unknown id is 404.

| Route | Serves | Cache-Control |
|---|---|---|
| `GET /screener?sector&q&sort&order&page&limit` | The opening list over the same pipeline `/stocks` renders through; prices from the shared quote cache + NSE session only; `scatterPoints` exclude P/E outside (0, 150] and count them (`excludedOutliers`) | `s-maxage=60, swr=300` |
| `GET /:id/snippet` | Drawer payload — **no vendor fetch**: quote from cache/session, 4 metrics (observed or labelled seed), declared capabilities | `s-maxage=60, swr=300` |
| `GET /:id/bundle` | The 9-section dossier. Each sub-source fails independently: a Yahoo outage yields `chart.status = "UNAVAILABLE"` with the other sections intact. The hero quote and the highlighted peer row are ONE observation. | complete: `s-maxage=60, swr=300`; incomplete: `no-store` |
| `GET /:id/bars?tf=1M\|3M\|1Y\|5Y` | Row-wise OHLCV with `sma20`/`vwap`; fewer than two bars → `UNAVAILABLE` | 60 s; 5Y `s-maxage=3600, swr=86400`; unavailable never cached |
| `GET /:id/replay?interval=10m&date=latest` | Latest session's fully-elapsed 10-minute bars, each row derived from the bars up to it (zero hindsight), scale-free | 60 s; unavailable never cached |
| `POST /:id/chat` | The symbol is bound from the PATH. **Server-side history gate:** no timeframe with verified bars → `422 INSUFFICIENT_HISTORY`. Allowed requests are forwarded to the ONE `/api/chat` implementation. | `no-store` |

## Degradation matrix (spec §6) — how each archetype renders

| Archetype | Behaviour | Pinned by |
|---|---|---|
| Complete bundle | All tabs, four timeframes, replay, peers, chat | server test "Yahoo up" |
| Partial timeframes | Only timeframes with ≥ 2 bars are offered; the rest are disabled | server test "single bar is omitted" |
| Zero price / history | `Unavailable` slots, never `0`/`NaN`/another stock's price; Research Chat disabled | route + Playwright "follows the server's verdict" |
| Fewer than 2 peers | Comparison suppressed (`peers_comparable = false`) | contract test "peer singleton rule" |
| Corrupted financial scale | Series withheld whole with a reason — checked against the company's own annual scale | contract test "quarterly profit unit safety" |
| Extreme price range | `en-IN` grouping (`₹1,35,025.00`); replay/bars carry values unchanged | contract test + Playwright NMDC / MRF |

## Not wired (recorded, not hidden)

- **`?tf=` deep link** — the chart workspace's timeframe is local component
  state (`StockDetailWorkspace`); wiring it is a follow-up in that component.
- **"Back to All Stocks" restoring filter, search and scroll** — owned by open
  PR #738 (`fix/detail-nav-isolation`), not duplicated here.
- **Pins & journal sync (spec §3G)** — there is no signed-in preferences store
  (no table / RLS / migration). Both stay in this browser with that said on
  the surface; a sync needs a migration (C28 reservation) and is a separate PR.
- **Snippet `capabilities.timeframes`** are *declared* (`timeframesVerified:
  false`); the bundle reports the verified list. `hasFinancials` is `null`
  (not probed — the only source is a slow scrape the snippet path never triggers).

## Production audit that motivated the loader (2027-01-02, ECS `deb0018d`)

One load of `/stock/LUPIN` issued **17 API requests**, five of them duplicates
(`POST /api/prices/batch` ×3, `/api/fundamentals` ×2 in three variants), and in a
separate capture the first `/api/stock-detail/LUPIN?tf=1Y` answered **503**,
which painted "Stock detail unavailable" on the exemplar page (8/8 later
probes 200 at 1.4–2.2 s each — a transient cold-path flake). Every request in
this feature goes through `lib/stocksUnified/clientLoader.ts`: keyed in-flight
de-duplication, short-TTL LRU, per-caller abort and a stale-response guard.

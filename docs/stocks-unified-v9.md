# Stocks Unified v9 — 900-stock screener, 9-tab dossier, Rishi Wisdom Council

**Founder order (2027-01-02, in-session):** the prototype
`rishi_stocks_unified_v9_clean_screener_styled_rishi_wisdom_council.html` and
the spec *"Stocks 900-Stock Production Implementation Spec (v9 Blueprint)"*,
which supersede the earlier "Scaling Stocks Unified v2" scaling spec on two
points (the screener scatter plot is removed; the Wisdom Council is added).

Core flow: `/stocks` (opening screener) → click a row → **Quick Snippet
drawer** (default) → **Open full 9-tab dossier** (`/stock/:symbol?tab=…`),
with an **On click: Full Dossier** preference that skips the drawer; the
**✦ Rishi Wisdom Council** has two entries that share one renderer — dossier
tab 6 and `/stocks/wisdom/:symbol`.

Governing rules: CONSTITUTION C1/C2/C18/C29/C34/C36 and FD-36 (persona count =
the evaluated set), FD-37 (no borrowing, canonical identity, design-package
data is never production data).

## Relationship to v8.8 (recorded, not silent)

v8.8 §05 made the stock detail a single-scroll page with an anchor strip. This
order makes the same nine sections **tabs** with `?tab=` deep links; the
section list and ids are unchanged and every research module is still present.
The structural pins in `test/v88.stockWorkspace.test.ts` and the three demo-path
specs were rewritten with the order named. The founder/auditor may want to
record this as a numbered decision (FD-38) since it supersedes a v8.8 pin.

## What the viewer gets

| Surface | Behaviour | Keys / state |
|---|---|---|
| `/stocks` | Row click opens the Quick Snippet drawer or the full dossier by preference; hover prefetches the snippet. **No scatter plot** (v9's explicit 900-stock exclusion — at this scale dot labels collide). | `rishi_click_pref_v2`, `?preview=SYMBOL` |
| `/stocks` filters | **Max P/E** and **Min ROE** sliders run through the URL and the page's own whole-dataset pipeline (server-side, before the 50-row slice); Reset clears every filter | `?maxPe=&minRoe=` |
| `/stocks` tools | Saved screens (this browser), compare tray (2–3 stocks, best value per row highlighted), CSV export of exactly the filtered view, ⌘ Jump (Ctrl+K) over the whole registry, keys `/` `J` `K` `Enter` `Esc` | `rishi_saved_screens_v1` |
| `/stocks` footer | Filtered median per column over the WHOLE filtered set, with each column's coverage stated | server-computed |
| My Brief | Pinned symbols + desk note on the SHARED keys Today and Pulse already own | `rishi_pulse_pins_v3`, `rishi_pulse_note_v3` |
| `/stock/[symbol]` | Nine tabs, one visible panel at a time, URL-driven. The honest **No-Verdict** record is page-level — visible on every tab. | `?tab=chart\|fundamentals\|financials\|shareholding\|peers\|wisdom\|evidence\|chat\|story` (v8.8 anchor spellings mapped) |
| Dossier chrome | Hero shows the ISIN and canonical `instrument_id`; previous/next stepper through the registry's symbol order; the rail's **✦ Ask a Rishi →** opens tab 6 | server-rendered, zero JS |
| Tab 1 · Chart | Timeframe lenses (RSI, MACD, VWAP per verified timeframe), 52-week drawdown/rebound thermometer, rule-based technical signal gauge, intraday replay | lazy island, bundle-fed |
| Tab 2 · Fundamentals | Key metrics, explorable valuation arithmetic, **rule-based X-ray** (strengths / watchouts with the value each line judged) | lazy island |
| Tab 3 · Financials | Last 8 quarters as a bar chart **or as a table** (Chart ↔ Table switch; newest quarter first; the same rows both ways), with **Peak / Trough highlights** over the reported net profit (ties all marked; a flat series highlights nothing) and the QoQ deltas. The switch is only offered when rows exist — the unavailable state has nothing to switch | lazy island; the view is component state (resets on reload) |
| Tab 4 · Shareholding | Latest pattern, promoter trend, and **promoter bps QoQ** — the step between the two most recent reported quarters in basis points, with both periods named. One reported quarter → no line (never a fabricated "0 bps") | lazy island |
| Tab 5 · Peers | P/E-vs-ROE quadrant and peer median beside the peer table; suppressed under the singleton gate | lazy island |
| Tab 6 & `/stocks/wisdom/[symbol]` | **Rishi Wisdom Council**: evaluated frameworks as cards, India/Global filter, five-field answers, side-by-side full council, threads keyed by `instrument_id` | `POST /api/v1/stocks/:id/rishi-wisdom/ask` |
| Tab 9 · Story & Journal | Per-instrument decision journal | `rishi_j_<instrument_id>` |

## API contracts (`/api/v1/stocks`)

Every route validates its input **before** any upstream work, carries the
repo's persistent per-IP rate limit (fails open), and answers errors generic
outward. A bare ticker is refused with 400 — the API is keyed by the canonical
`instrument_id`; an unknown id is 404.

| Route | Serves | Cache-Control |
|---|---|---|
| `GET /screener?sector&q&sort&dir\|order&maxPe&minRoe&max52&page&limit` | The opening list over the same pipeline `/stocks` renders through; prices from the shared quote cache + NSE session only; `filtered_medians` covers the filtered set with per-column coverage | `s-maxage=60, swr=300` |
| `GET /screener/export.csv?<the page's params>` | RFC-4180 with a UTF-8 BOM (the spec's Excel requirement; the BOM lives in the download body only). Runs the page's own query pipeline over the full universe, so the file equals the table | `no-store` |
| `GET /search?q=&limit=` | Registry symbol lookup for the palette — no upstream call | `s-maxage=86400` |
| `GET /:id/snippet` | Drawer payload — no vendor fetch | `s-maxage=60, swr=300` |
| `GET /:id/bundle` | The 9-section dossier; each sub-source fails independently; `rishi.persona_rows` carries only frameworks actually evaluated on observed data | complete `s-maxage=60, swr=300`; incomplete `no-store` |
| `GET /:id/bars?tf=` · `GET /:id/replay?interval=10m&date=latest` | Row-wise OHLCV; latest session's fully-elapsed 10-minute bars (zero hindsight) | 60 s; unavailable never cached |
| `POST /:id/chat` | Symbol bound from the PATH; server-side history gate → `422 INSUFFICIENT_HISTORY`; allowed requests forward to the ONE `/api/chat` | `no-store` |
| `POST /:id/rishi-wisdom/ask` | `{ mode, persona_id?, group, question }` → a **strictly validated five-field reply** (framework · methodology · inputs used · evidence cited · clear limitations). The instrument comes from the path. **No model is called** — the reply is assembled from this instrument's own bundle (registry row, its numbers, its evidence, a fixed disclaimer) and parsed through a strict zod schema before it leaves. No evaluated framework → `422 WISDOM_UNAVAILABLE` (P0-1). | `no-store` |

## Rishi Wisdom Council — what makes it honest

- **Instrument isolation (P0-1).** With no evaluated framework for THIS
  instrument, both entries stay unavailable under every filter with the
  composer disabled. Nothing from another stock is ever shown.
- **Evaluated set only (FD-36).** The count on the surface is
  `persona_rows.length`. Rows come from the scoring engine's own verdicts on
  verdict-allowed data; seed data yields none.
- **One source of truth.** Group (India/Global), framework title and the
  scoring methodology come from the canonical persona registry (`origin`,
  `label`, `formula`) — never invented prose.
- **Five fields, never fabricated.** Inputs Used marks every missing value
  `UNAVAILABLE`; Evidence Cited names the instrument, provider, freshness,
  value type and observation time; Clear Limitations is a fixed disclaimer
  (not investment advice; not authored, reviewed or endorsed by any named
  individual).
- **Thread isolation.** Threads are keyed by canonical `instrument_id` on the
  client; a reply whose `instrument_id` differs from the requested one is
  dropped, never rendered.

## Degradation and honesty rules

| Case | Behaviour | Pinned by |
|---|---|---|
| Seed fundamentals | No X-ray, no council, no verdict; the No-Verdict record is visible on every tab | contract + Playwright |
| Zero price / history | `Unavailable` slots, never `0`/`NaN`; Research Chat disabled | route + Playwright |
| Fewer than 2 peers with both ratios | Quadrant and comparison suppressed | contract test |
| Corrupted financial scale | Series withheld whole with a reason | contract test |
| Slider bound on an unobserved metric | The row leaves the result (rule 16); the API refuses non-positive bounds with 400 | route test |
| ADX in the signal gauge | Counted neutral in both states — trend strength carries no direction (the prototype counted a strong trend as bullish) | contract test |

## Not wired (recorded, not hidden)

- **Max 52W position slider and column** — the contract is complete
  (`max52` on the screener API, `pos52` on its rows), but no feed persists a
  52-week range at screener scale, so the control renders explicitly disabled
  with that reason rather than filtering on a guess. Follow-up: a 52-week
  column in the warm lane.
- **Trend sparkline column** — only rendered "when verified bars exist"; the
  screener carries no per-row bars, so no column is built (the prototype's
  sparklines were sine waves).
- **Stepper through the *filtered* order** — it steps through the registry's
  symbol order (server-rendered links); following the screener's current sort
  needs client state and is a follow-up.
- **`?tf=` deep link** — the chart workspace owns timeframe state.
- **"Back to All Stocks" restoring filter and scroll** — owned by open PR
  #738, not duplicated here.
- **Pins & journal sync (spec §3G)** — no signed-in preferences store exists;
  both stay in this browser, and the surface says so.
- **Named-persona legal gate (spec §7)** — the council answers with the
  registry's published formulas and a fixed disclaimer; `docs/FOUNDER_DECISIONS.md`
  records no named-persona disclaimer decision, so enabling it for all 900
  stocks is an OWNER_ACTION before launch.
- **⌘ Jump on the standalone council page** — the palette is mounted on
  `/stocks`; `/stocks/wisdom/:symbol` switches instruments through its matrix
  card and the shell's search, and says so when a sector is capped.
- **One-tap prompt chips in the council composer (spec §5.6)** — deliberately
  not built: a reply is assembled from the instrument's own bundle, not
  generated per question, so preset questions would imply question-specific
  answers the endpoint cannot give.

## Defects found and fixed while building

- **Dossier islands could stay skeletons forever.** The bundle hook used a
  latest-wins gate shared by instrument key, so a later island mounting
  invalidated an earlier island's valid response. Each hook instance now owns
  its abort controller. Caught by the Playwright run.
- **Explicit sort direction was ignored by the screener API.** In zod 4,
  `enum.default(x).optional()` returns `x` even for a supplied value; `dir`/
  `order` now use plain optional enums. Caught by a route test.
- **Blocked storage aborted every page** (`lib/language.tsx`) — guarded per
  spec §1.2.

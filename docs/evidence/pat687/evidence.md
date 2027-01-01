# PAT687 — PATANJALI mover/verdict quarantine + cross-transport contradiction detector

- **Issue:** [#687 — Accuracy D2: PATANJALI −23.08% cross-transport mismatch](https://github.com/prateekm1007/rishi-terminal/issues/687)
- **Auditor directive comment (2026-12-31 01:45 UTC):** <https://github.com/prateekm1007/rishi-terminal/issues/687#issuecomment-8240970189>
- **Lane / branch:** `builder-pat687` → `fix/pat687-mover-quarantine`
- **Prepared base:** `5a47f4454656039c91268e5badd53ca134326de2` (`origin/main` at worktree cut)
- **Date:** 2026-12-31
- **Scope:** quarantine registry + pure coherence detector + enforcement at the **movers snapshot persistence boundary** and the independent verdict NSE/ledger paths. **No price was clamped, substituted or rewritten; the quote cache and the chart bundle were not touched.**

---

## 1. What was wrong (auditor-confirmed observations, recorded verbatim)

Canonical ECS re-probe 2026-12-31:

| Surface | Observation |
| --- | --- |
| `GET /api/prices?symbols=PATANJALI` (source **yahoo-bulk**) | price **228.45**, change **−23.081%**, changeAbs **−68.55**, observedAt **2026-12-30T10:10:02Z** (15:40 IST close), sessionDate **2026-12-30**, CACHED |
| `GET /api/stock-detail/PATANJALI?tf=1M` | `price_series.provider_meta.regular_market_price` **228.45** but final daily OHLC close **297.00** (prev **294.95**, **+0.70%**); bundle reports **1 incomplete bar dropped** — the 30-Dec bar was dropped, leaving the 29-Dec close as the last bar while meta carries the real 30-Dec print |
| Independent public quote (**ET Markets** widget) | identical **228.45 / −68.55 / −23.08%** at 30 Dec 16:00 IST |
| NSE corporate actions (ISIN **INE619A01035**) | only Interim Dividend **₹1.25 ex-11-Dec-2026**; prior ₹0.80 ex-21-Aug-2026; last bonus **2:1 ex-11-Sep-2025**; **no split/bonus ex-30-Dec-2026**. `297 × 10/13 ≈ 228.46` is a numerical coincidence, not a 3:10 adjustment |
| Exchange clearance | **NOT established** — one-off ECS NSE egress times out (documented **OA-9**) |

These exact numbers, source names and timestamps are embedded in
`QUARANTINED_MOVER_SYMBOLS.PATANJALI.sources` (`lib/movers/quarantine.ts`).

## 2. Population (how many rows/symbols the snapshot implies)

- `MOVERS_LIMIT = 5` (`lib/movers/warm.ts:31`); the snapshot carries **3 ranked lists × 5 = up to 15 mover rows** (`gainers`, `losers`, `movers`) **plus 1 Stock-of-the-Day `pick`** (jsonb on `market_movers_meta`).
- The quarantine registry contains **exactly 1 symbol: `PATANJALI`** — pinned by `Object.keys(...).toEqual(["PATANJALI"])` in the test.
- Boundary regression fixture population: **2 symbols** (`PATANJALI` + one normal `RELIANCE`), **6 list rows** (2 per kind × 3 lists) **+ 1 pick**. After finalization: **1 symbol, 3 list rows (one per kind), and the pick either survives (normal) or is nulled (PATANJALI)**.
- Live universe context (not modified): the registry is the ~898-symbol tracked universe (the movers provenance comment records the 2026-12-28 live counts as 898 screened / 827 observed). Universe/coverage counts on the snapshot are deliberately **not** decremented by the quarantine — the symbol was genuinely observed; it is only held back from serving.

## 3. Enforcement chokepoint (the single movers finalization boundary)

Both snapshot assembly paths in `lib/movers/warm.ts` (NSE winners/losers + computed movers/pick) call **`writeMoversSnapshot`**, and every page/API consumer calls **`readMoversSnapshot`**. The store is therefore the one boundary that covers the NSE and computed derivations and all readers.

- **`lib/movers/store.ts:40`** — pure `sanitizeMoversSnapshot(snap)`: `filterQuarantinedRows` on `gainers`/`losers`/`movers`; pick nulled when quarantined. Order and producer-assigned ranks are preserved (an exclusion, not a re-rank).
- **`lib/movers/store.ts:139` `writeMoversSnapshot`** — guard applied at **`lib/movers/store.ts:143`** (`const safe = sanitizeMoversSnapshot(snap)`) **before** the delete/insert and the meta upsert, so new snapshots never persist PATANJALI rows or pick.
- **`lib/movers/store.ts:189` `readMoversSnapshot`** — guard applied at **`lib/movers/store.ts:243`** (`return sanitizeMoversSnapshot(snapshot)`), so rows/picks already persisted by pre-fix ticks are filtered on serve.

### Downstream consumer audit (grep `gainers|losers|.movers|pick`)

- `app/page.tsx:119` and `app/stock/[symbol]/page.tsx:239` → `readMoversSnapshot()` → `gateSnapshotToSession` → `TodayPanel`/`MoversPanel`: **covered by the read filter**.
- `app/api/prices/route.ts:111` and `app/api/prices/batch/route.ts:133` → `readMoversSnapshot()` → `sessionCandidateFor` (`lib/quoteResolution.ts:137`): PATANJALI is no longer a session candidate for snapshot price replay. The **raw** `/api/prices?symbols=PATANJALI` quote itself is intentionally unchanged — it is the evidence transport, not a ranking; no cache row is edited.
- `components/dashboard/DashboardTail.tsx:206` → `snapshotPriceFace(moversSnapshot, …)`: the passed snapshot is the sanitized read, so the Stock-of-the-Day price face cannot resolve PATANJALI from it.
- `lib/verdicts` does **not** import the movers snapshot (the only `movers` mentions are comments). The verdict pipeline reads NSE **constituents independently** (`fetchNiftyConstituents` → `candidateSetFromNifty`), so the same guard was added minimally there:
  - **`lib/verdicts/candidates.ts:95`** — quarantined raw/canonical symbols are skipped when deriving verdict candidates (covers the independent raw-NSE read).
  - **`lib/verdicts/store.ts:320`** — `readVerdictsToday` filters quarantined produced rows and keeps `count` consistent (covers the Today-panel verdict sentence and any ledger consumer; ledger rows are retained append-only).
  - **`lib/verdicts/rank.ts:74`** — `rowsFromFace` filters before Top-Buy/Short-Radar ranking, so a pre-existing PATANJALI verdict cannot enter the dashboard verdict rankings; coverage/eligibility describe the served pool.
- `lib/scoring/rankings.ts` seed-derived widgets do **not** consume the live movers snapshot and remain behind the existing rankings feature flag / seed gates; they are out of scope for this transport-quarantine (the contradictory 228.45 print never enters the seed engine).

## 4. Coherence detector

`detectQuoteSeriesContradiction` (`lib/movers/quarantine.ts`) flags when both prices are finite and

```
|metaRegularMarketPrice − lastClose| / max(|lastClose|, 1e-9) >= 0.05
```

or the two transports name different symbols. `gapPct` is returned in percent units. A `droppedBars > 0` reason is appended only when a price gap already exists. Exact pinned cases: **228.45 vs 297.00 → 23.08% → contradictory** (with the dropped-bar reason); **228.45 vs 228.5 → ~0.02% → not contradictory**; null/NaN/Infinity never throw; symbol mismatch flags even with equal prices; threshold is inclusive (4.8% clean, 5.0% flags).

## 5. Verification (raw logs in this folder)

| Gate | Result |
| --- | --- |
| **RED** — new test before module existed | suite failed to collect: `Cannot find module '/lib/movers/quarantine'`, **0 tests** (`red-raw.txt`) |
| New file after implementation | **20/20 passed** |
| Required set (quarantine + `movers.panel` + `p0.moversSessionGate` + `verdicts.today` + `movers.compute`) | **5 files / 87 tests passed** |
| Full targeted set (18 files: all movers/verdict/snapshot/price-resolution suites found) | **18 files / 171 tests passed**, exit 0 (`green-raw.txt`) |
| `tsc --noEmit` | **0 errors**, exit 0 (`gates-raw.txt`) |
| `eslint` on the 6 changed/new files | **0 errors, 0 warnings**, exit 0 (`gates-raw.txt`) |
| Extra: `test/clientBoundary.test.ts` | 3 passed / 1 failed — **pre-existing Windows-only** forward-vs-back slash assertion at line 114; the substantive N1 reachability gate **passed** (`client-boundary-windows-note.txt`) |

## 6. Files changed

- **New** `lib/movers/quarantine.ts` — entry interface, registry (1 entry), `isQuarantinedMover`, `filterQuarantinedRows`, `detectQuoteSeriesContradiction`.
- **New** `test/movers.quarantine.test.ts` — 20 tests incl. the store write/read boundary regression with an in-memory Supabase fake.
- `lib/movers/store.ts` — sanitizer + write-before + read filters.
- `lib/verdicts/candidates.ts` — NSE constituent candidate guard.
- `lib/verdicts/rank.ts` — verdict ranking guard.
- `lib/verdicts/store.ts` — verdict ledger read guard.
- `docs/evidence/pat687/*` — this evidence + raw logs.

Untouched as required: `lib/stockDetail/bundle.ts`, `lib/stockDetail/ohlcv.ts`, `lib/registry/*`, `lib/licensing.ts`, `docs/FOUNDER_DECISIONS.md`, `.github/workflows/*`, `scripts/ci/postDeploySmoke.mjs`, `components/dashboard/TodayPanel.tsx`, the quote cache, and all price values.

## 7. Risk and rollback

- **Behavior change:** PATANJALI disappears from the three movers lists, the movers pick, verdict candidate production, the verdict ledger face and verdict rankings until cleared. This is the intended fail-closed quarantine; the raw quote/stock-detail evidence surfaces still show the recorded numbers.
- **No migration / schema / cache change.** The next warmer full-replace write removes PATANJALI from `market_movers`; the read filter hides legacy rows immediately; the verdict ledger keeps its rows (audit trail) but serves none for PATANJALI.
- **Rollback:** revert this PR/commit, or delete the `PATANJALI` key from `QUARANTINED_MOVER_SYMBOLS` and redeploy (the read filter then stops hiding existing rows; the next warmer write repopulates normally).

## 8. Follow-up still blocked

The **chart/quote transport reconciliation** in `lib/stockDetail/bundle.ts` + `ohlcv.ts` (the dropped 30-Dec bar and the `provider_meta.regular_market_price` vs final-close coherence) is explicitly **not in this lane** and remains the follow-up blocked on the **#684 identity/provider lane follow-through** and **official NSE/BSE close + corporate-action clearance (OA-9 egress)**. Note: at run time `#684` itself showed **MERGED** on `origin/main` (`3739548a`, which is ahead of the prepared base `5a47f445`); `git diff 5a47f445..origin/main` shows main's advance touched `lib/registry/*` and `lib/stockDetail/bundle.ts` but **not** `lib/movers/*` or `lib/verdicts/*`, so this branch's changed files do not conflict with current main. Once exchange clearance and transport reconciliation are evidenced, a **reviewed removal PR** deletes the PATANJALI registry key and links #687.

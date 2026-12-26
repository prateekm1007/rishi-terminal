# QUEUE STATE — 2026-12-26T05:45Z refresh (baseline `48c2d72`; 29-PR census)

> Carried onto `ab96ee2` by the session lane after #511 went dirty. Lane
> identifiers are corrected to what actually merged; every status line below
> was re-checked against `git`/`gh` at 15:2xZ (C24/C30).
Single live queue file (C26 handoff discipline — the auditor flagged the
out-of-repo handoff as not done). English-only (C10). Re-read CONSTITUTION.md
v4 (C1–C42) and AGENT.md before acting. One task per branch; C8: at most one
production-relevant merge per hour.

## 2026-12-26T09:40Z — PR-W5 lane CLOSED `[coder-2c5ff2df]`

- **Merged (2 PRs, same lane, C8 windows honoured):** `#554` -> `cc62914`
  (08:24:34Z, 5/5 green) and `#555` -> `28399e2` (09:27Z, 5/5 green).
  Both verified deployed: live `/api/version` read `cc629145` at 08:28:42Z
  and `d3fa2cb` (main HEAD containing `28399e2`) at 09:37:29Z.
- **What changed:** `lib/priceChartContract.ts` gained the instrument-class
  precision contract (INR 2dp + rupee, USD 2dp, FX 4dp, unit-quoted 2dp),
  deterministic grouping, `formatSignedPercent`, IST date/clock and
  `chartQuoteCoherence()` (aligned | divergent | unknown) — the banner names
  BOTH observations when the header quote and the chart series disagree
  (the 360ONE 1,187.70-vs-1,233.7 and TCS opposite-sign cases). The chart
  receives the header's observation; the cross-asset chart
  (crypto/forex/commodities/bonds) no longer prints its seed price while
  loading, prints contract precision + IST ticks, and drops the internal
  `AO` code. `panelChipState` gained `UNSTAMPED`: vendor values with no
  observation time render `VENDOR · NO AS-OF`, never a green LIVE.
- **Live evidence for W5.4:** `/api/fundamentals?symbol=360ONE` returns
  `{"source":"screener","lastUpdated":null}`; the page now reads
  `VENDOR · NO AS-OF` instead of `● LIVE` (verified on production).
- **Still open on the live page (other lanes):** `Mkt Cap 53.5K Cr` and the
  peer-table prices print no currency symbol/precision; two missing spaces
  ("live ordelayed", "marked.Data"); the `Illustrative sample data` banner
  carries a stray `·` separator.
- **Runner limits recorded:** `gh run rerun` is 403 (`actions:write`
  absent) — CI is re-run by pushing; every CI push outside the C8 window
  fails that gate by design.
- **Queue row done:** `#526` and `#538` were already CLOSED.

## Current queue — 2026-12-26T05:45Z `[coder-71526897]` (supersedes 02:11Z)

Baseline `main` = `48c2d72` (#540 merged 2026-12-26T05:19:38Z). Next C8 slot
**2026-12-26T06:19:38Z** (max 1 production-relevant merge/hour; docs-only exempt).
29 open PRs after this refresh's duplicate closures.

1. **Merge order #545 → #532 (auditor-directed; steward comments on both PRs).**
   #545 (`afd516e`, 9 files) first at 06:19:38Z: full rerun of run `51903409014`
   so Lighthouse + Playwright EXECUTE (currently SKIPPED, C42 — skipped is never
   pass), merge only on 5/5 PASS on exact head, then verify live SHA via
   `/api/version` and smoke `/pulse?tab=rotation|currency|markets` (C6).
   #532 (`edee7d1b`, 25 files) second, next C8 slot: update onto post-#545 main,
   rerun 5/5 EXECUTED, merge. Collision proof: trial merge #532+#545 in isolated
   worktree auto-merged clean (0 unmerged, 0 markers); merged tree grepped with
   both intents present (monotonic `forwardBias` + Banking 0/0 Neutral AND null
   `HISTORICAL_CORRELATIONS`). Both Lint reds are the C8 cadence step only
   (all code steps SKIPPED per job-step API — no code verdict yet, either PR).
   Vercel correction: #545 `Vercel – rishi-terminal` was `Canceled by Ignored
   Build Step`, NOT a passing preview deployment; never claim otherwise (C42).
2. **Duplicates closed (branches KEPT for salvage; decisions reversible).**
   PR-W2: #546 + #547 closed → canonical #545 (earliest 05:32Z, C14).
   Salvage lane **W2b**: block-deal as-of/₹, `pctFormat` sub-0.1% precision,
   bond missing-spread copy, LanguageSelector Indic stack (brief/regime-gating
   already covered by #532/#542).
   PR-W5: #544 closed → canonical #543 (earliest 05:09Z, C14; shared files all
   differ). Salvage lane **W5b**: AssetPriceChart seed-flash removal,
   `quoteChartContract` divergence banner.
   PR-W: #541 closed → canonical #542 (C14 deviation, evidenced: #541
   CONFLICTING/DIRTY 43 files vs #542 MERGEABLE 35 files at 05:44Z; 23 shared
   files differ). Salvage lane **PR-Wb**: layout theme-clear, GlobalSearchBar,
   MetricsPanel/TechnicalIndicators, history/timeout hooks (do NOT transplant
   #541's ratchet-baseline cut blindly). #542 serialises after #532 (pulse overlap).
3. **OWNER_ACTION (unchanged, founder-only):** FD-33 reply `ACCEPT`/`DECLINE`;
   env `licence-safe-ingest` set `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` +
   `SUPABASE_PAT`; set `ALERTS_UNSUB_SECRET` if unreachable by runner; flip ON
   "Require a pull request before merging" (rule `88339791`); LIC gates —
   executed vendor licences + free `CMC_API_KEY` + `dbie@rbi.org.in` + public
   contact email.
4. **Handoff (C15):** branch `arena/71526897-rishi-terminal`; pushed HEAD = this
   PR's head; last CI runs #545=`51903409014` (2 PASS/1 cadence FAIL/2 SKIP),
   #532=`51904169490` (same shape); pending: post-window reruns + merges above;
   C8 next safe merge `2026-12-26T06:19:38Z`; next exact command after window:
   `gh run rerun 51903409014 --repo prateekm1007/rishi-terminal`.
5. **06:20Z correction (supersedes slot above):** parallel lane merged #495
   (06:04:23Z) + #537 (06:04:29Z); recorded factually (C42), not relitigated.
   `main` = `05eebe9`. #545 owner-rebased: head `75e4a4c05`, run `51907503553`
   (cadence-only FAIL, Docker+Migrations PASS, Lighthouse/Playwright SKIPPED).
   Old run `51903409014` cannot be rerun ("workflow file may be broken").
   Next C8 slot recomputes from latest merge: **2026-12-26T07:04:29Z**.
   Steward stand-down (C13): active lane merges #545; this session does not race.

## Current queue — 2026-12-26T02:11Z (historical; superseded above)

Full evidence: `docs/PRODUCTION_READINESS_STATUS.md` §13. Baseline `main` =
`6621d86` (#527, migration 042), verified deployed via `/api/version`.
Last production merge 2026-12-25T19:58:45Z → next C8 slot was 20:58:45Z (elapsed
at census; the Merge Steward recomputes from the latest merge at merge time,
max 1 production-relevant merge/hour). Docs-only merges are C8-exempt.

1. **Step 3 triage (owner branches, do not push from another lane):** #526
   (ECB FX, `be519c2`, BEHIND, 2 PASS/1 FAIL/2 SKIP) and #528 (World Bank
   macro, `f481873`, BEHIND, 2/1/2). Update onto `6621d86`, split cadence vs
   code Lint failures, 5/5 EXECUTED on exact head, then C8 merge.
2. **#509** (`fe50925`) — FD-33-gated: update-branch + CI only, **no merge**
   until FD-33 ACCEPT/DECLINE is recorded. **#500** (`83219c7`) serialises
   after #509 on `lib/livePrice.ts`.
3. **Integrity queue (serial, owner rebase first):** #493 → #494 → #495
   (all DIRTY; #494 also Docker FAIL). #488 serialises against #495 on
   `app/api/history/route.ts`. Small lanes #490/#491/#492 (BEHIND) rebase
   onto current main.
4. **Docs-only candidates:** #406/#405 (BEHIND, 5/0/0 on recorded heads) and
   #407 (DIRTY, 5/0/0) — update/clean, then C8-exempt merge eligibility.
5. **Long-tail G:** #347, #348, #350, #357, #358, #362, #374, #390, #421,
   #430 — each needs an explicit rebase/reuse or close-as-superseded decision.
6. **Unowned follow-ups (Step 4):** US10Y static-coupon render; RRVL
   896→895 registry removal + count tests; APLAPOLLO movers quarantine pending
   corporate-action clearance; `/news` absolute dates; Step-1 residuals
   (a)–(d) in STATUS §13.
7. **Migrations:** no open PR carries one; main max = 042. Next candidate
   **043** after a fresh global reservation scan (C28).

**OWNER_ACTION blockers (founder-only, not code status):** set
`SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_PAT` in env
`licence-safe-ingest` (prices stale since 2026-11-23 until dispatched);
FD-33 accept/decline; CMC Basic key issue; RBI DBIE counsel confirmation;
NSE letter archive/scope verification; FBIL/CCIL permission for live G-Sec;
staging project + approved RTO/RPO (C40/C41 NOT SATISFIED).

---

## Disposition of the 2026-12-25 auditor round 3 (historical)

- **#502 merged against the FD gate** (c73d997, 08:46Z, parallel lane). NOT
  reverted (auditor direction 8). FD-24 draft RENUMBERED to **FD-33** (the
  auditor's ATC ruling: the intermediate FD-32 collided with #444's FD-32)
  (FD-24 is the founder's 11 Oct "Top Buy Signals" name decision); the
  violation + non-revert are recorded in docs/FOUNDER_DECISIONS.md. **FD-23
  remains in effect.** The founder's accept/decline on FD-33 is still the
  open owner decision.
- **P0 freshness (this round; carried as #508 → landed as #517, `a358991`,
  2026-12-25T14:21:23Z; #508 and the duplicate carry #519 closed
  superseded):** production served a 23-Nov
  snapshot as Today's (movers + Stock of the Day) because quotes-warm runs
  70–98 ALL failed — the edge answers the warmer's POST with **HTTP 402
  DEPLOYMENT_DISABLED** (a Vercel Hobby execution/quota disable; GET routes
  still serve). Code side: read-time session gate (lib/movers/sessionGate)
  + smoke probe that FAILS on today-claims over foreign-session stamps
  (verified failing against production pre-merge). Platform side:
  **OWNER_ACTION — the owner must clear the execution/quota disable in the
  Vercel dashboard (billing/usage). Until then no snapshot can refresh and
  the homepage honestly shows "Last session" labels.**
- **P1 six defects (PR #509):** evidence bond pp≠%, null-not-0 in
  Watchlist/Compare/WorldMarkets, gurus overlay percent channel + status,
  bonds page pp field, bondAdapter honest null, replay percent persistence.
- **2027 NSE calendar adopted (PR #511):** 10 weekday closures sourced from
  the NSE capital-market circular (NSE/CMTR/78111, 21 December 2026) as mirrored identically by Zerodha and Dhan
  (both retrieved 25 Dec 2026); per-year arrays; year-boundary walk-back
  tested. Muhurat (29 Oct 2027) is a special session, not a closure — not
  modelled (same as 2026). The next December ritual diffs 2028.

## Queue (C8 serial; 5/5 exact-HEAD green required)

1. **#508** (P0 freshness) — head `6f39a28` (INDEXSTRIP #516 merged in; gate ×
   indices coexist; 2947/2947). Merge in the first C8 window ≥13:07:32Z.
2. **#509** (P1 sweep) — FOUNDER-GATED (null-seed extension per the auditor):
   update-branch + CI only; NO merge until FD-33 ACCEPT/DECLINE is recorded.
3. **#511** (calendar + this file + FD renumber) — after #509.
4. **#505** — rebase (CommodityDetailClient conflict vs #502), CI, merge.
5. **#493 → #494 → #495** — serial owner lanes, rebased onto main, C8 spacing.
6. **#444** — HELD: renumber its duplicate migration 037 → 041 (next free)
   after a fresh global reservation scan + explicit DEPLOY_ORDER.

## Frozen (no push/rebase/delete)

arena/7370195a (merged #502), arena/f059a98b, arena/b7e2c410, arena/c3d8e21f
(after merge), the stale arena branches (5472e0ce, 253d79a0, bf40db32),
#489's head (b045c767, closed unmerged).

## Open owner decisions (unactionable by the agent)

1. **FD-33 accept/decline** (the null-seed display contract; one line).
2. **Vercel execution/quota disable** — the warmer's 402 DEPLOYMENT_DISABLED
   since 25 Nov; owner must clear it in the Vercel dashboard.
3. Licensing archive: NSE/BSE filings + NSE Indices letters; verify the
   NSE/MD/DATA/PERM/2026/0847 artifact (status unchanged until then).
4. Production-readiness (C38–C41): staging Supabase project absent; PITR
   restore drill pending; approved numeric RTO/RPO + authority not recorded;
   SLO/error-budget/watchdog instrumentation not begun.
5. The 12th PR check identity (auditor could not identify it; believed to be
   the Vercel Preview Comments bot status, not a required gate).

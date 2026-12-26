# QUEUE STATE — 2026-12-26T02:11Z refresh (baseline `6621d86`; 24-PR census)

> Carried onto `ab96ee2` by the session lane after #511 went dirty. Lane
> identifiers are corrected to what actually merged; every status line below
> was re-checked against `git`/`gh` at 15:2xZ (C24/C30).
Single live queue file (C26 handoff discipline — the auditor flagged the
out-of-repo handoff as not done). English-only (C10). Re-read CONSTITUTION.md
v4 (C1–C42) and AGENT.md before acting. One task per branch; C8: at most one
production-relevant merge per hour.

## Current queue — 2026-12-26T05:35Z refresh (supersedes the 02:11Z section)

Re-checked live against `git`/`gh` at 05:35Z by the `64deab1e` lane (C24/C30):

- **States verified:** #526 and #538 are **CLOSED** (superseded/duplicate —
  the auditor's collision-guard items are already discharged); #533 and
  #535 are **MERGED** (`origin/main` = `1128bee`, migration max 042, next
  free **043** — unchanged). Last production merge: **#535 at
  05:02:13Z → next C8 slot opens 06:02:13Z**.
- **New in queue (PR-W audit lanes, 2026-12-26):** #540 (PR-W1 stocks +
  W3/W4 commits), #541 and #542 (PR-W blind-spot residuals — overlapping
  surfaces; the update-branch pass must reconcile both against
  #536/#537/#539), #543 (PR-W5 stock-chart slice), and the **PR-W2 delta
  lane from this branch** (monotonic rotation labels, null currency
  sensitivity, clock-free brief, block-deal as-of/₹, one world-regime
  vocabulary, sub-0.1% pct precision, bond bps honesty, Indic selector
  fallback — the slice none of #540–#543 touches, collision-checked
  against all eight open diffs).
- **Drain order (C8 pacing, one merge per 60m window, 5/5 EXECUTED on the
  exact head before each):** #532 → #536 → #537 → #539 → #540 → #541 →
  #542 → #543 → the 64deab1e PR-W2 delta PR. Most of these show CI red
  on the **deploy-cadence step only** (C42 FAIL-cadence while merges
  re-arm the window) — rerun failed jobs inside an open window instead
  of force-pushing. #509 stays FD-33-gated (NO merge; #500 serialises
  behind it). Long-tail #492–#495/#490/#491/#488 and the docs lanes
  (#405/#406/#407) keep their earlier rebase-then-merge conditions.
- **OWNER_ACTION blockers unchanged:** FD-33 accept/decline;
  Vercel 402 `DEPLOYMENT_DISABLED`; `licence-safe-ingest` env secrets;
  CMC key; RBI DBIE terms; NSE letter archive; staging/PITR/RTO-RPO
  (C38–C41).

---

## Current queue — 2026-12-26T02:11Z (historical, kept for traceability)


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

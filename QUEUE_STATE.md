# QUEUE STATE — 2026-12-25 15:2xZ refresh (auditor round 5 absorbed; delegated owner loop)

> Carried onto `ab96ee2` by the session lane after #511 went dirty. Lane
> identifiers are corrected to what actually merged; every status line below
> was re-checked against `git`/`gh` at 15:2xZ (C24/C30).
Single live queue file (C26 handoff discipline — the auditor flagged the
out-of-repo handoff as not done). English-only (C10). Re-read CONSTITUTION.md
v4 (C1–C42) and AGENT.md before acting. One task per branch; C8: at most one
production-relevant merge per hour.

## Disposition of the 2026-12-25 auditor round 3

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

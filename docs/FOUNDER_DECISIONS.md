# Founder decisions and licensing scope

This is the single live decisions file required by C26. Licensing confirmations are mirrored in `lib/licensing.ts`; `letterRef` stays null until an instrument is archived. No pending letter is represented here as inspected or as granting unstated terms.

| Decision | Status | Scope / evidence | `letterRef` |
|---|---|---|---|
| NSE/BSE filings and shareholding | `founder-confirmed; letter pending archive` | Founder confirmation, 2026-12-23: NSE and BSE filings and shareholding permission granted. Runtime mirror: `FILINGS_DATA_PERMISSION`. | `null` |
| NSE Indices | `founder-confirmed; letter pending archive` | Founder confirmation, 2026-12-23: Nifty 50 constituents and Nifty 500 TRI. Runtime mirror: `NSE_INDICES_PERMISSION`. | `null` |
| NSE quote API / derived figures | Existing recorded reference | `PRICE_DATA_LICENSE` records `NSE/MD/DATA/PERM/2026/0847`, dated 2026-10-13; the archive artifact is not verified in this checkout. | `NSE/MD/DATA/PERM/2026/0847` |
| SEBI / securities law review | Owner-handled | The owner is a securities lawyer (NLSIU Bangalore) handling SEBI review directly. | Not applicable |

The confirmations above do not invent storage, quotation, attribution, term, or redistribution conditions. Archive the letters and record their actual scope before asserting those conditions.

## Active operational directives (2026-12-23)

| Directive | Scope / owner boundary |
|---|---|
| C8 cadence | At most one production-relevant merge per hour; production PRs remain blocking, separate from quality. The Merge Steward enforces the global queue. |
| D3 reuse | Reuse remote D3 `5764331` / `#468`; do not push a duplicate patch or edit an owner branch without handoff. Migration 038 precedes deploy. |
| D4A reuse | Cherry-pick only `d5829cf8edb28e9b4aabfd45b91e713cf374ff0d`; never `945cad7`. Do not overwrite its remote files. |
| D2B / #443 | The owner branch is DIRTY; migration 037 collides with #467 and must be reconciled/renumbered after #467, not edited without handoff. |
| D1 | Isolate only unique D1 work absent from main; #466 is already cleared. |
| Merge order | #464/C17 `f7d3b4e` → #467/D2 `e01ed8e` → D3 `5764331`; 5/5 and at least 60 minutes between production merges. |
| Security and ownership | D0 / #450 / #451 / Constitution v3 / D1 #466 are cleared; never echo credentials; use isolated worktrees and disjoint scopes. |

These are recorded directives, not claims that owner actions or remote merges have occurred. Recheck live `main` and PRs before reporting current status (C24).

## Supersessions

| Superseded | Superseded by | Effect |
|---|---|---|
| FD-23 (B-28, 11 Oct 2026): heuristic-reference guru scores served on typed static reference values | **FOUNDER DECISION NEEDED** — recorded 2026-12-25: an earlier draft of this row claimed an "Auditor ruling (Stage 0.1, 2026-12-24)" superseded FD-23. An auditor cannot revoke a founder decision; that supersession was unauthorized and is withdrawn. FD-23 remains IN EFFECT until a recorded founder decision changes it. The S0G branch (#489) implements the null-seed contract described in this row as a PROPOSAL awaiting that founder decision; if the founder declines, the display layer reverts to the FD-23 heuristic-reference label on typed static values. |

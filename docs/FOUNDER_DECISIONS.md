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
| Provider keys + research tiers (2026-12-27) | Founder delegated all owner actions for the live-keys loop (`I delegate all owners actions to you`) and supplied six provider keys in-session. Decision recorded: free/research-only tiers (FMP, Finnhub, Alpha Vantage, Twelve Data, CoinGecko Demo) are wired ONLY behind `DATA_MODE=prototype` / `ALLOW_RESEARCH_ONLY_FEEDS=true`, tagged research-only/PROTOTYPE, fail-closed unavailable otherwise; their `FEED_LICENCE_REGISTER` rows stay `unlicensed` and `publicSurface: false` until a commercial instrument is archived in its own PR (`letterRef` unchanged). A working key is not a licence. |

These are recorded directives, not claims that owner actions or remote merges have occurred. Recheck live `main` and PRs before reporting current status (C24).

## FD-33 — null-seed display contract (recorded 2026-12-25; RENUMBERED TWICE per the auditor's ATC ruling — the mis-numbered "FD-24" draft collided with the founder's 11 Oct "Top Buy Signals" FD-24, and "FD-32" collided with #444's FD-32; FD-33 is the final number)

**Status: ACTIVE PROPOSAL — recorded by the delegated agent under the founder's standing instruction ("I delegate all owners actions to you"), EXPLICITLY VETOABLE. The founder may reject it in one line; on rejection the display layer reverts to the FD-23 heuristic-reference presentation and this row is closed as declined.**

**Gate violation, recorded 2026-12-25 (auditor round 3): PR #502 was MERGED at `c73d997` (08:46Z, 25 Dec 2026) by the parallel merge-steward lane WHILE this row's merge gate was in force — no founder accept/decline and no auditor confirmation existed. The merge is NOT reverted (the auditor's direction 8: reverting would restore the invented FX spread and the old percent aliases). This row stays open as a proposal awaiting the founder's decision; the code that shipped under the violated gate implements THIS proposal's null-seed behavior, so a DECLINE means the display layer reverts to FD-23 presentation (labels on typed static values) while keeping the C36/C37 arithmetic-integrity fixes.

- **What it proposes:** on unobserved seed rows, asset-side cards serve no number (unavailable / `score: null`) rather than a heuristic-reference score over typed static values. Every unavailable observation stays visually and semantically distinct from a measured zero (C36). The heuristic-reference output type, founder label, P0-6 vocabulary and closed `dataQuality` set are retained.
- **Why it is recorded rather than merely implemented:** FD-23 (B-28, 11 Oct 2026) is the founder's standing order that heuristic-reference scores and categories RETURN on asset-side cards over reference data. Nulling those inputs conflicts with FD-23's letter. An auditor cannot resolve that conflict (the unauthorized "Stage 0.1 supersession" was withdrawn); only the founder can. The founder's standing delegation covers routine owner actions; where a delegation would REVERSE a recorded founder order, this project records it transparently and vetoable instead of acting silently (C1, C26).
- **Evidence base:** the live QA verdict (2026-12-25) rejected ungrounded on-chain metrics; the four S0G audit-hold defects; Constitution v4 C34–C37.
- **Merge gate:** PRs implementing the null-seed contract (#502's successors) may pass CI but MUST NOT MERGE until the founder records accept/decline on FD-33, or the auditor confirms the founder's explicit decision. (#502 itself merged against this gate — see the violation note above; recorded, not reverted.)

## Licence-safe ingestion lane — OWNER_ACTIONs (recorded 2026-12-25, c3aa9bc6)

The GitHub Actions → Supabase lane (`FEED_LICENCE_REGISTER` in `lib/licensing.ts`, mirrored in `docs/DATA_PROVIDER_MATRIX.md`) is code-complete and fail-closed. The following remain founder-only actions (typed external-authority blockers, not code status):

| # | Action | Why it blocks | Exact step |
|---|---|---|---|
| OA-1 | Clear Vercel 402 `DEPLOYMENT_DISABLED` | Production deploys + the legacy Vercel-cron ingest routes cannot run; the new lane is deliberately independent of this | Vercel dashboard → billing/usage for the project (no CLI/API equivalent) |
| OA-2 | Issue a free CoinMarketCap Basic key | `cmc-crypto` stays mechanically NOT_CONFIGURED until `CMC_API_KEY` exists (no keyless substitute is wired) | Register at coinmarketcap.com → set repo/environment secret `CMC_API_KEY` | **Status 2026-12-27: key present server-side, verified live** — `cmc-crypto` FRESH on Vercel `/api/ingest/licence-safe/status` (BTC/ETH observed 2026-12-27T06:56Z, publicEligible true). Presence by name only; the value's origin is not recorded here. |
| OA-3 | Decide CoinGecko: paid plan ($29/mo) vs CMC Basic switch | CoinGecko public/Demo terms do not grant commercial use; the register blocks it for public surfaces meanwhile | Founder picks one; register row updates in the same PR either way | **Status 2026-12-27: founder supplied a Demo key and ordered the prototype-only fallback** (`coingecko-demo-crypto` register row, `DATA_MODE=prototype` gate). The commercial paid-vs-CMC decision remains open; Demo data never becomes a licensed/LIVE public surface under this row. |
| OA-4 | Verify RBI DBIE reuse terms | `rbi-dbie-macro` stays NOT WIRED (unlicensed) until terms are recorded | Founder/counsel confirms reuse in writing; row flips in that PR |

Not required: a FRED API key (the lane reads keyless fredgraph.csv DGS series). FD-33 above is unchanged by this lane and remains awaiting the founder's accept/decline.

| OA-5 | Set repo secret `VERCEL_TOKEN` and dispatch the one-time sync: `gh workflow run licence-safe-ingest.yml -f mode=sync-secrets -f report_issue=<issue>` (PAT with Actions write; sandbox tokens are integration-scoped and cannot dispatch — verified 403, 2026-12-27) | `VERCEL_TOKEN` is the only store the sandbox cannot reach: Vercel env presence is otherwise verified live via `/api/ingest/licence-safe/status` `configuredEnv`. The sync job probe-verifies each key HTTP 200, then creates only MISSING Vercel (production+preview) and AWS `rishi-terminal/runtime` entries — existing values never overwritten. The weekly `probe-keys` schedule needs no dispatch. The workflow-file changes ship as `docs/evidence/round-live-loop/provider-probe-workflows.patch` in the integration PR because the agent sandbox's GitHub-App token cannot push `.github/workflows/**` (verified 403 `workflows` permission, 2026-12-27); apply + push them with a PAT carrying workflow write, then dispatch. | Set the six provider keys as repo secrets too (same names), then run the command above once; read the report comment. |

## Supersessions

| Superseded | Superseded by | Effect |
|---|---|---|
| FD-23 (B-28, 11 Oct 2026): heuristic-reference guru scores served on typed static reference values | **FOUNDER DECISION NEEDED** — recorded 2026-12-25: an earlier draft of this row claimed an "Auditor ruling (Stage 0.1, 2026-12-24)" superseded FD-23. An auditor cannot revoke a founder decision; that supersession was unauthorized and is withdrawn. FD-23 remains IN EFFECT until a recorded founder decision changes it. The S0G branch (#489) implements the null-seed contract described in this row as a PROPOSAL awaiting that founder decision; if the founder declines, the display layer reverts to the FD-23 heuristic-reference label on typed static values. |

# INTELLIGENCE ROADMAP — the entropy-locked master sequence (2026-10-08)

Founder-ratified 2026-10-08 (round-27 session). This file records the
**master execution architecture** for Rishi Terminal's intelligence program
and classifies the repository against it. It is the second of the three
sources of truth:

```
CONSTITUTION.md   = engineering law        (how work is allowed to happen)
THIS FILE         = intended architecture  (what gets built, in what order)
main              = actual implementation  (what exists)
```

Nothing else becomes a competing source of truth. `docs/ROADMAP.md` (the
round-1–round-2 remediation program) is COMPLETE history, not a competing
sequence; `docs/INTELLIGENCE_INVENTORY.md` is the pre-roadmap audit artifact
(this file supersedes its §4 fit map as the sequencing authority).

## 1. The frozen phase sequence

The phase IDs are immutable; the sequence is not casually reordered.

```
PHASE 0  — close remaining acceptance obligations of the current program
    ↓
PHASE A  — the shared intelligence substrate
  A1  RishiInsight (the canonical insight contract)
  A2  Temporal Memory (observation-state log)
  A3  Events (deterministic event projection)
  A4  Materiality (deterministic materiality engine)
  A5  Thesis (supports/weakens/conflicts/invalidators state)
  A6  ChangeSince (deterministic deltas)
  A7  Insight Cache / deterministic change key
  A8  Evidence / Uncertainty / Contradiction UI (shared primitives)
  A9  Ask Rishi (contextual continuation → existing /api/chat)
  A10 /api/intelligence (the one intelligence API surface)
    ↓
PHASE B  — B1 Per-symbol News Evidence
    ↓
PHASE C  — Dashboard Brief
    ↓
PHASE D  — Screening · Stock Intelligence · Stock Dossier
    ↓
PHASE E  — Watchtower · Since Last Visit
    ↓
PHASE F  — Earnings Copilot · Management Truth Tracker · Corporate Action
    ↓
PHASE G  — News Intelligence
    ↓
PHASE H  — Portfolio Doctor · Portfolio Movers · Stress Lab
    ↓
PHASE I  — Sector Intelligence · Ownership Detective
    ↓
PHASE J  — Research Room · Rishi Council
    ↓
PHASE K  — Short Radar Thesis
    ↓
PHASE L  — Technical Interpreter
```

## 2. The frozen canonical architecture (every intelligence feature enters this exact shape)

```
canonical observation → canonical state → temporal state history
  → deterministic event projection → deterministic materiality
  → deterministic change key → persistent insight cache
  → ONE canonical bounded AI loop → RishiInsight
  → grounding → contradiction / uncertainty → provenance
  → /api/intelligence → existing product surface
  → Ask Rishi → existing /api/chat
```

No feature may create its own version of a primitive: one history, one
event model, one materiality engine, one cache, one insight contract, one
AI router, one evidence model, one provenance model, one spend-control
architecture, one intelligence API, one contextual chat path.

## 3. Classification of the repository

**Snapshot label (repaired 2026-10-09, B1 closeout):** the classification
below was first drawn against the historical baseline `origin/main` =
`345134c` (2026-10-08) and is maintained forward row by row as items
close — the rows, not the baseline, are the live status. Currently:
Phase 0 and A1–A10 **CLOSED** (Phase A complete, as of `origin/main` =
`08ed558`, 2026-10-09); **B1 CLOSED** (as of `origin/main` = `ee90a844`,
2026-10-09 — the first real product surface is live on the stock page);
**C1 CLOSED** (as of `origin/main` = `f89549a`, 2026-10-09 — the
dashboard mounts the ONE surface for the deterministic Stock-of-the-Day
subject); **Phase D PRE-REGISTERED 2026-10-09** (on `origin/main` =
`e8db343`) — the three frozen Phase D items carry their binding
contracts, committed before any evaluation: INT-D1 Screening
(`docs/intelligence/screening.md`), INT-D2 Stock Intelligence
(`docs/intelligence/stockIntelligence.md`), INT-D3 Stock Dossier
(`docs/intelligence/stockDossier.md`); implementation proceeds one
item = one PR in the frozen order, each PR honoring its
pre-registration. **INT-D1 CLOSED 2026-10-09** (as of `origin/main` =
`b3499a1`) — natural-language screening over the ONE engine.
**INT-D2 CLOSED 2026-10-09** (as of `origin/main` = `aea75f6a`; the
implementation #299 → `c238e83` and the styling repair #300 →
`12be644` are included by lineage) — the third real product surface:
the per-row intelligence drawer on `/stocks`. **INT-A8-PRES CLOSED
2026-10-09** (#301 pre-registration + #302 implementation, merged on
`aea75f6a`) — the founder-audit corrective record: the shared A8
presentation (canonical selectors, the sixth primitive
`InsightSummary`, the deterministic per-reason exclusion breakdown,
the designed focus state) repaired at the canonical owner before the
D2 closeout legs. **INT-RECONCILE CLOSED 2026-10-10** (#309, merge
`fd6e8c0`) — the A2 JSONB value round-trip repaired at the root (the
thresholds finally evaluate real numbers; the founder's two audit
findings reconciled EXACTLY from A4's actual verdict classes on the
deployed site: total == Σ(breakdown), events == material + total,
transitions + baselines == events; `non-comparable` 0 occurrences, the
honest pre-window class `insufficient-history` now names the refusal).
**INT-D3 CLOSED 2026-10-10** (#310, merge `42fc24e`) — the fourth real
product surface: the compiled dossier + the FIRST Ask Rishi affordance
mount on the stock page; **Phase D is 3/3 CLOSED in the frozen order.**
The
intelligence surfaces remain honest-missing
until the A4 baseline window (~2026-11-03) opens insight generation.
The baseline `345134c` is recorded for audit lineage only.

**Rule (founder, 2026-10-08): existing code is classified against the
roadmap BEFORE anything is rebuilt. A phase is not complete because files
exist; a phase is not re-done because the roadmap names it. Audit against
the exit gate, repair only what is missing, advance.**

| Item | Repo state (verified this session) | Treatment |
|---|---|---|
| Phase 0 | **CLOSED 2026-10-08** — G7 Driver-1/2 closed (#249, #257+#258, #260 verdict: gate MET −29.4%, mechanism verified); #256 behavioral proof CLOSED (round27 evidence; defect found → #262 root fix + live verification); E4 CLOSED (#265: both batteries 822/896 ≥ 807, 27/27 scheduled runs, zero manual dispatch); NS1 CLOSED (first real scheduled run 2026-10-08: 896/896 rows in 5.012 s, exactly one `ingestion_log` record, delivery-deviation + runbook health-clause error recorded — `docs/evidence/round26/ns1-production-proof.md`); PA2 production ingestion proof CLOSED (26,593 real transitions, idempotent, chained, RLS deny-all) | **Advance to Phase A substrate (A3 next)** |
| A1 RishiInsight | Merged #247 (`e88dd14`): `lib/intelligence/types.ts` — zod-validated, closed vocabularies (5 status / 3 confidence / 3 materiality / 5 model roles / 20-feature registry), honesty couplings, 28 fail-first tests | **Existing — audit/close. Contract complete (code+tests+CI+merged+deployed). Runtime consumers arrive at A8+ by design; no rebuild** |
| A2 Temporal Memory | Merged #253: migration 030 + `lib/intelligence/stateLog.ts` + quote-cache hook. Production ingestion PROVEN live (round27 evidence). **INT-RECONCILE 2026-10-10**: the JSONB value round-trip repaired — the writer had stored `JSON.stringify(value)` (a STRING) into the jsonb columns and the reader returned it verbatim, so every verdict degraded to `non-comparable` (the statistical thresholds never evaluated a number; 160,200 rows verified string-typed read-only). The writer now stores values natively; the reader decodes legacy rows (the exact inverse); the exclusion breakdown states its partition ("Of those,"); an empty `whatChanged`/`evidence` ledger with recorded transitions is explained by verdict in `whyItMatters` (`docs/evidence/round42/int-reconcile.md`) | **Existing — CLOSED** (ingestion proof filed; reader consumers are A6+) |
| A3 Events | **CLOSED 2026-10-08** — merged #263 (`6c61d4ae`, deployed, exact production SHA verified). Strict-audited per round-28 directions 5–7: one hard gap found (seed source-state projected instead of refused) and root-fixed IN the PR (RED→GREEN); entropy guard strengthened to the exact 13-key closed set; byte-stability pinned. Closeout: `docs/evidence/round28/int-a3-closeout.md` | **Done — consumers arrive at A4+** |
| A4 Materiality | **CLOSED 2026-10-08** — merged #270 (`361706f`, deployed, exact production SHA verified). Founder-confirmed statistical set (in-session): price ≥ 3σ of 20-day daily returns OR ≥ 4% intraday; volume ≥ 3× 20-day median; technical regime change confirmed over 2 sessions; portfolio exposure change ≥ 2pp. Fail-closed until ~20-day baselines accumulate (~2026-11-03). 39 fail-first tests incl. the economic invariant (non-material → zero AI spend) and proof of no model call. Closeout: `docs/evidence/round29/int-a4.md` | **Done — consumers arrive at A5+** |
| A5 Thesis | **CLOSED 2026-10-08** — merged #273 (`806f7cd`, deployed, exact production SHA verified). Deterministic ledger model: supports/weakens/conflicts/invalidators + IMPROVING/MIXED/DETERIORATING/UNCLEAR from weighted material evidence and freshness; the model never chooses the state (pinned); founder synthetic case (growth up + margin down + price up -> MIXED) pinned verbatim. Pre-registration: `docs/intelligence/thesis.md`. Closeout: `docs/evidence/round31/int-a5.md` | **Done — consumers arrive at A7/A8** |
| A6 ChangeSince | Delta engine merged #276 (`5afa7b88`, deployed, post-deploy smoke success): the ONE deterministic delta computation over A2 rows with A2-native changeId provenance; pre-registered state/boundary/fail-closed rules; 19 fail-first tests. Substrate merged #279 (`6f78e36`, merge-guard gates 0-6, CI green incl. the Postgres-16 migrations job): migration `031_user_visit_state.sql` + `lib/account/coverage.ts` registration + three-sources CI wiring; RED 8/8 → GREEN; cascade gate-bite caught by the G1 end-state parser + schema pin; battery 178 files / 1932 tests. Production leg COMPLETED 2026-10-09: deploy landed (production serves `ed610d6…`, post-deploy-smoke success), Management PATs re-provisioned and validated, 031 applied via the sanctioned path (exact canonical file, one transaction, PITR timestamp 2026-10-08 23:16:55Z), structural verification exact (RLS on, 4 user-scoped policies, touch_updated_at trigger, FK ON DELETE CASCADE, CHECK 1–32), live mechanical cycle ALL PASS (insert/upsert-merge/trigger advance/delete — zero residue) (`docs/evidence/round31/int-a6.md`, final section) | **Existing — CLOSED** (consumers arrive at A7+/A10) |
| A7 Insight cache / change key | **CLOSED 2026-10-09** — merged #278 (`a3685a7`, rebased onto #281; pre-registration → fail-first RED → module; 9 pins; 179 files / 1941 tests) + audit fix #282 (`433cc34`, DR fix-forward: service_role EXECUTE grants — the 019/022 pattern — before first production application; harness-masking honestly disclosed). Production leg: deploy landed (`433cc342…` = main tip, post-deploy-smoke + live content smoke success), amended 032 applied via the sanctioned path (PITR 2026-10-09 01:28:48Z), structural verification exact (RLS on, 0 policies, ACLs = owner + service_role ONLY), live mechanical cycle ALL PASS through the EXACT app path (service-role rpc: write → hit 1 → regenerate preserves → hit 2 → anon 42501-refused → zero residue) (`docs/evidence/round32/int-a7.md`) | **Existing — CLOSED** (consumers arrive at A8/A9/A10) |
| A8 Shared evidence UI | **CLOSED 2026-10-09** — merged #284 (`36e95b2`, gates 0-6): the ONE presentational mapping (`lib/intelligence/evidence.ts` — all interpretation in the lib, JSX renders closed states only) + five thin server-safe primitives (`components/intelligence/`) + the founder-scoped non-indexed fixture route (`app/evidence-fixtures`, robots-disallowed, parse-or-refuse). RED 15-pin capture → GREEN; gate-bites: biconditional break, fallback word, P0-05 provenance audit (route registered, classified `none`), stale-snapshot regeneration. Battery 180 files / 1957 tests; production `36e95b2e…` verified via C6-live positive controls on the fixture route — every closed state, disclosure mirror, absence pins, non-indexing (`docs/evidence/round33/int-a8.md`) | **Existing — CLOSED** (mounting arrives at Phase B–J; A9/A10 next) |
| A9 Ask Rishi | **CLOSED 2026-10-09** — merged #286 (`8979029`) + production-leg repairs #287 (`87d8b17`, deployed, exact production SHA verified): /api/chat accepts the deterministic A7 change key, resolves the artifact server-side through the ONE cache and the ONE A1 parser, refuses closed (8 named refusals, all before any consumption), and anchors the SAME bounded loop (evidence joined package-first, labelled server-composed context block, wire disclosure); no router change, no new endpoint (aiLoopAudit 8/8; battery 182 files / 2002 tests). Production-leg finding repaired: the A7 reader normalizes the deployed all-null miss row (404 live-verified after 422 was caught by the leg). Real contextual chat (disclosure exact, artifact faithfully reported), refusal legs (400/404), /rishis UI control and zero-residue cleanup all verified on `87d8b17` (`docs/evidence/round34/int-a9.md`) | **Existing — CLOSED** (the affordance mounts on product surfaces at A10+/Phase B–J) |
| A10 /api/intelligence | **CLOSED 2026-10-09** — implementation #289 (`2d5d683`, gates 0-6) + production-leg repair #290 (`08ed558`, deployed = exact main tip): the ONE intelligence API surface — closed Phase-A capability registry (`thesis` deterministic A2→A7 composition, zero AI by construction; `insight` cache-hit parse-or-serve / miss + A4-material → ONE bounded-loop generation / miss + non-material → honest 404, zero spend, A4 gate BEFORE any cache read or spend control — pinned order); chain runner = the ONE substrate composition with caller-injected clock; controls reused (global spend reservation/settlement, the SAME persistent daily quota rpc, per-IP burst) — no second stack. RED import-fail → GREEN; 17 chain pins + 7 route pins; gate bites: A9 single-consumer pin (evidenceMerge moved verbatim, all A9 pins unmodified), the pre-existing secret-gated probe caller disclosed, C8 honored ×2. Battery 184 files / 2028 tests; aiLoopAudit 8/8. Production legs on `08ed558c…`: independent change-key reproduction from 403 live rows EQUALS the deployed artifact's changeKey; thesis positive control (deterministic, no model label, chainMs 869); refusal legs 400/400; insight honest 404 (A4 fail-closed state, zero AI); cache-hit leg unreachable by the pinned ordering until a material chain exists (CI-proven); UI + A9 regression controls PASS; zero-residue cleanup. First leg's honest 503 (PostgREST `+00:00` vs the A1 `Z` window form) repaired fail-first (#290) (`docs/evidence/round35/int-a10.md`) | **Existing — CLOSED** (the first real product surface mounts at B1) |
| B1 Per-symbol News Evidence | **CLOSED 2026-10-09** — merged #292 (`ee90a844`, deployed = exact main tip): THE deterministic symbol match (`lib/intelligence/newsMatch.ts` — word-boundary registry token OR exact company name; no stems/partial tokens; multi-symbol attribution verbatim; empty-source/headline refused; cap 8, pubDate desc, stable-id asc, same-content dedupe; stable evidence id = sha256 over `source\|url\|pubDate\|headline` — the pipeline id is time-seeded and NOT identity-bearing) + the ONE deps pass (`lib/intelligence/newsEvidence.ts` — ONE registry name source, the ONE `/api/news` fetcher, zod-validated boundary, fail-closed to `[]` on any failure; the feed's impact label carried VERBATIM as FEED-provided, never recomputed; news NEVER enters the A2→A7 chain or any spend gate — A4 exclusivity untouched) fed into the EXISTING `EvidenceDeps.news` slot in the chat + intelligence generation paths (inside the refund-protected region), and the FIRST REAL PRODUCT SURFACE (`components/stock/IntelligencePanel.tsx` on the stock page — client fetch of the ONE `/api/intelligence?capability=thesis` rendered through the A8 primitives, honest loading/unavailable states, NO second parser and no zod on the client — a client re-parse measured +90 kB gzip against the fatal 200 kB budget, C9; the ONE A1 parse stays the server boundary). RED (ade2bd0 + 4e14f06: 11 behavioral/scan failures + import-fail) → GREEN 30 pins; battery 186 files / 2058 tests; aiLoopAudit 8/8; bundle 170.9 kB ≤ 171.2 ratchet; PROVENANCE byte-identical. Production legs on `ee90a844…`: `/api/news` live (250 items / 31 feeds; warm edge 63–182 ms); panel mounted on `/stock/RELIANCE` (positive control, honest first byte, deployed bundle carries the ONE-surface fetch URL); thesis 200 deterministic with changeKey EQUAL to the independent 403-row A2 derivation (news added NO chain input — production-proven); refusals 400/400; insight honest 404 (A4 fail-closed, zero spend); A8/A9 regression controls PASS (`docs/evidence/round36/int-b1.md`) | **REMOVED 2026-10-10 per founder direction (round 45, the second removal after the D3 dossier)** — the stock-page product surface (the section headed "Rishi Intelligence" — the `IntelligencePanel` mount) removed by the founder's explicit order; the SUBSTRATE STAYS INTACT and green: the news-evidence substrate (the matching rule, the stable evidence id, the deps pass feeding the chain — production-proven in the CLOSED record), the chain, `/api/intelligence` (capability=thesis included — no endpoint change), the cache, the A8 primitives, the fixture route, the C1 brief, and the D2 badge/drawer; the exact-surface scan shrunk to the two remaining consumers (the pin updated, never the gate deleted); the B1 mount/panel pins retired WITH THE FOUNDER ORDER NAMED (rule 23 permits retirement on removal, never silent deletion). Removal record + revert range: `docs/evidence/round45/b1-removal.md` |
| C1 Dashboard Brief | **CLOSED 2026-10-09** — merged #294 (`f89549a`, deployed = exact main tip): the SECOND real product surface — the dashboard (`DashboardTail`, inside the ranked branch after the Stock of the Day section) mounts `components/dashboard/DashboardBrief.tsx`, a thin client component fetching the ONE `/api/intelligence?capability=thesis` for the SERVER-resolved deterministic Stock-of-the-Day subject (the client invents no subject; U4-off → no brief, absence is the honest state) rendered through the A8 primitives (composition order unchanged, NO second parser, no zod, no chain import, honest loading/unavailable states); the exact-surface scan pins the set of `/api/intelligence` consumers to EXACTLY {B1 panel, C1 brief} — a third undeclared consumer breaks the build; zero first-load JS on "/" (the brief rides the ssr:false tail chunk — measured 159.1 kB vs the 159.0 baseline, within tolerance). RED (2187a1d: 6 failures) → GREEN 7 pins; battery 187 files / 2065 tests; aiLoopAudit 8/8; PROVENANCE byte-identical; C8 cadence honored ×2 before the window opened. Production legs on `f89549a…`: `/api/version` = exact merge commit; SOD discovered live from the RSC payload (CANBK); hydrated DOM positive control — `data-dashboard-brief="ready"`, subject CANBK, badges `status=unknown / confidence=low / materiality=low / modelStatus=deterministic`, provenance "deterministic artifact, no model involved" (unknown renders as unknown, never upgraded); the captured network log shows the ONE-surface fetch (thesis&subject=CANBK → 200; wallMs 1769 / chainMs 1428; page TTFB warm 73–77 ms); refusals 400/400; insight honest 404 (A4 fail-closed, zero spend); B1 panel + A8 fixtures regression controls PASS (`docs/evidence/round37/int-c1.md`) | **REMOVED 2026-10-11 per founder direction (round 45, the third removal after the D3 dossier and the B1 stock-page panel)** — the dashboard product surface (the standing section headed "Rishi Intelligence — <subject>": the `DashboardBrief` mount inside the `DashboardTail`) removed by the founder's explicit order ("remove the whole Rishi Intelligence segment"); the SUBSTRATE STAYS INTACT and green: the chain, `/api/intelligence` (capability=thesis included — no endpoint change), the cache, the A8 primitives, the fixture route (with its Ask Rishi mount), and the D2 badge/drawer (the ONE remaining declared product surface); the exact-surface scan shrunk to the one remaining consumer (the pin updated, never the gate deleted) and moved to `test/intelligenceScreenerDrawer.test.ts` — the surviving consumer's file; the C1 component/mount pins retired WITH THE FOUNDER ORDER NAMED (rule 23 permits retirement on removal, never silent deletion) while the Ask Rishi contract pins and the D3/B1 absence records moved verbatim into that file; the a8-presentation dashboard-brief leg retired with its subject named; the rendered-page absence pins live in `test/smoke/dashboard-brief-removed.spec.ts` (RED watched on the mounted tree — the ssr:false tail race caught and corrected in the RED leg itself). Removal record + revert range: `docs/evidence/round45/c1-removal.md` |
| INT-D1 Screening | **CLOSED 2026-10-09** — merged #297 (`c6952d6` → merge `b3499a1`, deployed = exact main tip): the deterministic natural-language layer `lib/screener/nl.ts` compiles a closed vocabulary INTO the ONE expression grammar (field synonyms → the ONE `SCREENER_FIELDS` registry; comparator phrases → the existing operators; between-ranges normalized and fully parenthesized; null-phrases → the parser's is-null forms, consensus only; sector phrases → the EXACT stored sector strings, value table CI-pinned to the live data, all 57 names reachable, bare "it" deliberately excluded — "sector it" resolves; ZERO AI tokens, pinned pure, imports ONLY from './parser'); the ONE query route `POST /api/screener/query` grows the explicit `mode` field ("expression" = the pinned byte-compatible default incl. missing/unknown fallback | "natural" → nlToQuery → the UNCHANGED parse→evaluate path, 200 echoes the TRANSLATED expression in `query`); the query bar gains the honest two-way toggle (no auto-detection), the "understood as:" verbatim line + `data-screener-understood` DOM contract, and expression-mode saved-screen replay (saves store the TRANSLATED expression — replayable regardless of the producing mode). RED-1 10 failed / 7 baseline passed (`3cb12df`) + RED-2 import-fail (`161fdd0`) captured raw → GREEN 34/34 pins (translation per phrase class, refusals incl. ambiguous magnitudes and injection payloads, the every-success-parses property, determinism, sector-vocabulary pins, 10k fuzz, route byte-compat + parity, UI pins); battery 188 files / 2099 tests; aiLoopAudit 8/8; routeAudit PASS (no new endpoint); ratchet holds. Production legs on `b3499a1…`: natural query 200 (`market cap above 50000 crore and roe above 15` → `((mktcap > 50000) and (roe > 15))`, count 276, wallMs 1357→644); parity positive control — direct expression query of the same string = count 276 + identical symbol set; expression mode byte-compatible (keys exactly [count, elapsedMs, ok, rows], no `query`); refusal 400 with the safe vocabulary message; empty input 400; hydrated DOM positive controls on the deployed page (`data-screener-understood` + "understood as:" verbatim, 276 stocks match; refusal renders as a refusal); the captured network log shows the ONE query POST; /stocks TTFB warm p50 80 ms (`docs/evidence/round38/int-d1.md`) | **Done — natural language compiles INTO the ONE grammar; next: INT-D2 Stock Intelligence by its pre-registration** |
| INT-D2 Stock Intelligence | **CLOSED 2026-10-09** — implementation #299 (`7ef6427` → merge `c238e83`) + styling repair #300 (`4c3f733` → merge `12be644`, a production-leg catch: this tree has NO utility-CSS pipeline — the badge touch target and the drawer geometry existed only in dead class names; styling moved INLINE per the tree's established convention, zero behavior change): the THIRD real product surface — `IntelligenceBadge.tsx` (the per-row OPENER on `/stocks`: static, NO computed intelligence value, fetches NOTHING, no intelligence imports — the A8 absence discipline at breadth) + `IntelligenceDrawer.tsx` (the B1 pattern verbatim, breadth-adjusted: ONE `/api/intelligence?capability=thesis&subject=<symbol>` fetch per opened subject, user-initiated; 12 s bounded wait through the SAME AbortController serving close/switch — timeout → honest unavailable vs close → no setState; the mount re-keys per subject so no state bleeds) rendered through the A8 composition, NO second parser/zod/chain/router; mounted ONCE via `next/dynamic` ssr:false (the drawer chunk is NOT among /stocks first-load script tags — zero first-load JS); the exact-surface scan grows (in #299, never silent) to EXACTLY {B1 panel, C1 brief, D2 drawer} — a fourth undeclared consumer breaks the build. RED 10 failed / 6 baseline passed (`49fc35f`, round 39) → GREEN 16/16 pins; battery 189 files / 2108 tests; aiLoopAudit 8/8; routeIntegrity PASS; bundle /stocks 162.8–162.9 vs 162.0 ratchet (+0.8 within tolerance). Production legs on `12be644…` (9 main + supplement legs ALL PASS: breadth ZERO fetches/896 openers, drawer ONE fetch + composition, re-key discipline, forced-failure honest unavailable, badge 50×28, designed focus, fixed/z-50 geometry, mid-flight abort) and the FINAL closeout legs on `aea75f6a…` (13/13 API + 5/5 committed presentation spec + 3/3 D2 supplement — `docs/evidence/round41/int-d2.md`, incl. the live per-reason uncertainty breakdown from the INT-A8-PRES repair) | **Done — the screener's 896 rows each open the ONE surface; next: INT-D3 Stock Dossier by its pre-registration** |
| INT-D3 Stock Dossier | **CLOSED 2026-10-10** — merged #310 (`feb07d0` RED → `fb3babf` GREEN → `56b7b55` PROVENANCE regeneration; merge `42fc24e`, deployed = exact main tip, merge-guard gates 0–6 on the exact head, cadence 71.9 min after #309): the FOURTH real product surface — `IntelligenceDossier.tsx` mounted inside the existing Rishi Intelligence section on `/stock/[symbol]` directly after the B1 panel (fetches THE ONE `/api/intelligence?capability=insight` — the generated capability's first product mount; `404 → ABSENT` (`data-dossier-insight="absent"`), other failures → `error`, verifiably different, both visually nothing; ready renders through the ONE canonical `ReadyComposition`; NO second parser/zod/chain; introduces no third verdict voice on a page that already carries two seed voices) + `AskRishi.tsx` (the FIRST affordance mount over the EXISTING `/api/chat` with the approved change-key reference plus the route's own REQUIRED persona selector, disclosed in the RED commit; refusals render as refusals; mounts ONLY on a changeKey-bearing artifact; no conversation state machine); the exact-surface scan grows (in #310, never silent) to EXACTLY {B1 panel, C1 brief, D2 drawer, D3 dossier} — a fifth undeclared consumer breaks the build. RED 11/11 pins fail raw (`docs/evidence/round42/red-d3-output.txt`) → GREEN; union battery on `56b7b55` (with #309's root repair — the first battery run of that union): 194 files / 2155 tests ALL PASS, tsc 0, eslint 0/283 ratchet exact, encoding/stocks(896)/parity(0) clean, build 0, ISR PASS, bundle `/stock/[symbol]` 171.6 vs 171.2 ratchet (+0.4 within tolerance). Gate record: the C8 cadence bite honored on the first post-rebase run (window opened #309+60 min; run-level rerun on the exact head); the U5 PROVENANCE drift gate surfaced the rebase's committer-date stamp (snapshot 2026-10-09 → 2026-10-10, counts unchanged) and was remediated by the gate's own instruction (`56b7b55`); quota ledger checked before both merges (≈41 events headroom, zero 402s). Production legs on `42fc24e…` (deployed 05:12:18Z; the build also cleared the `f7a2eb4` deploy debt): API 9/9 (deploy gate, thesis regression deterministic, the designed insight 404 zero-spend, chat forged-ref 400 BEFORE generation, missing-msg 400, bad-persona 400, latency, /stocks 200); browser 4/4 (B1 panel positive control FIRST, dossier ABSENT ⟺ the ONE insight fetch 404ing, affordance count 0, no placeholder text; D2 supplement holds with D3 on the page); presentation 5/5 against production; visual positive control `prod-dossier-absent.png` (panel READY with the scoped Totals + "Of those excluded: 403 (insufficient-history)" partition; the dossier section renders visually nothing below). **Standing post-window obligation: the first REAL generated artifact at the ~2026-11-03 A4 window gets a production leg (ready phase, affordance on the changeKey, ONE-chat end-to-end, spend accounting) — NO code change and NO redeploy owed at the window** (`docs/evidence/round42/int-d3.md`) | **REMOVED 2026-10-10 per founder direction (round 45)** — the product surface (the stock-page dossier section) removed by the founder's explicit order; the SUBSTRATE STAYS INTACT and green: the chain, `/api/intelligence` (capability=insight included — no endpoint change), the cache, the A8 primitives, the fixture route (with its Ask Rishi mount), the B1 panel, the C1 brief, the D2 drawer; the exact-surface scan shrunk to the three remaining consumers (the pin updated, never the gate deleted); the D3 mount tests retired WITH THE FOUNDER ORDER NAMED (rule 23 permits retirement on removal, never silent deletion) except the Ask Rishi component contract, which moved verbatim (its surviving mount is the fixture route); the standing post-window unlock leg reverts to substrate-level proof (API 200 + cache population + fixture route) — the ready-phase/affordance production leg has no product surface to prove after the removal. Removal record + revert range: `docs/evidence/round45/d3-removal.md` |


## 4. Execution rules (binding on every PR from here)

1. **One roadmap item = one task = one PR = one closeout.** Never
   A3+A4+A5 in one PR; never A3, A3.1, A3-redux, A3-final.
2. **Roadmap IDs are permanent identifiers.** PR titles:
   `INT-A3 deterministic intelligence event projection`; evidence:
   `docs/evidence/int-a3-<round>.md` (or the round directory with the
   item in the filename); PR body carries `Roadmap item: A3;
   Dependencies: A1, A2`.
3. **No downstream implementation before its substrate.** A4 depends on
   A3; Dashboard Brief depends on A1–A10. A coder may not start an item
   because it looks easy — a missing prerequisite STOPS the downstream
   item and surfaces the prerequisite (or escalates
   `FOUNDER DECISION NEEDED` when the block is not a coder decision).
4. **No roadmap reinterpretation during coding.** A3 means deterministic
   projection — never "LLM decides an event happened". A4 means
   deterministic materiality — never "LLM decides importance". A7 means a
   deterministic change key + persistent cache — never in-memory
   memoization. A9 means the existing /api/chat — never a new endpoint.
5. **Every item runs the same loop:** read CONSTITUTION → read the item +
   dependencies → read the existing implementation → search for duplicate
   primitives → define the negative test → RED → root fix → GREEN →
   regression → full CI → merge → deploy → exact production SHA → real
   production execution → real UI verification → grounding → provenance →
   latency → raw evidence → ITEM CLOSED.
6. **Definition of Complete is strict:** code + fail-first test +
   regression + CI + merged + deployed + exact SHA + real prod execution +
   real prod UI + grounding + provenance + latency + evidence. Anything
   less is IMPLEMENTED, not CLOSED.
7. **Unexpected discoveries follow the hard protocol:** missing
   prerequisite → stop downstream, work the prerequisite; broken existing
   primitive → fail-first regression + repair (never a silent replacement);
   duplicate architecture → stop, determine canonical, consolidate;
   founder/legal/security decision → `FOUNDER DECISION NEEDED` + BLOCKED on
   that item; genuine roadmap-order impossibility → an explicit
   architecture change record in this file (never a quiet reorder inside
   a PR).
8. **Production automation is part of the architecture:** no manual SQL,
   no manual cron dispatch, no manual cache mutation, no dashboard repair.
   The chain is code → migration/repository automation → CI → merge →
   deployment → scheduled/requested production execution → automated
   evidence.

## 5. Standing blocked items (not coder decisions)

- **G3** (`029_quotes_warm_schedule_pin.sql`): stays unapplied until the
  founder comments `APPROVED: pg_cron` (the live DB scheduler currently
  running is the production authority).
- **G7 future drivers** (serial financials compositions, repair stage):
  pre-registered iteration, founder-authorized only (the #260 verdict's
  recorded candidate).
- **A4 materiality thresholds** (raised 2026-10-08, round 28; RESOLVED
  2026-10-08, round 29): the founder confirmed the directive-10
  statistical rules verbatim in-session (decision logged in the #270 PR
  thread per C10). Pre-registration: `docs/intelligence/materiality.md`;
  implementation: #270 (`361706f`, deployed, production SHA verified);
  closeout: `docs/evidence/round29/int-a4.md`. The PA3 branch's static v1
  was not selected. A5 is next.
- **NS1 health semantics** (raised 2026-10-08, round 28): does the
  nightly consensus snapshot (computed from the static seed registry)
  count as "fundamentals ingestion" for `/api/health`? #267 (merged)
  says yes; #266's evidence says the label lies (rule 2) and the G6
  honest-null state should be restored. Recommended default: `git revert
  e5e75b76`. Escalation on the #267 thread. Phase 0 closure is unaffected
  either way.

## 6. Round-46 founder audit (2026-10-11) — the P0 integrity & legal program

The founder's full-product audit (delivered 2026-10-11, tracker 6.5/20)
orders: clear every P0 before starting new work; evidence per fix
(screenshots, test output, deployed commit SHAs). Intake record, production
ground truth, and escalations: `docs/evidence/round46/audit-intake.md`.
The audit's checklist item 19 (dossier "Resolving intelligence…") is MOOT on
the current production `d824ed9c970c` — the segment was removed in round 45
(#331) before this audit's probe build.

| ID | Scope (founder's finding) | Fix direction (founder's words) | Status |
|---|---|---|---|
| P0-1 | Verdicts on placeholder data: STRONG BUY (77) beside the illustrative-placeholder footer; "v2.0 · HIGH Data" beside "illustrative seed inputs"; whole-number PE/ROE | Add `dataQuality` (live, delayed, seed, missing); seed rows show no verdict; the badge reads that field | **CLOSED 2026-10-11** — PR #334 (merge `3c1f096b`, deployed = exact main tip, six checks green + merge-guard 0-6, cadence 131.2 min): the closed `live \| delayed \| seed \| missing` vocabulary in `lib/dataQuality.ts` (client-safe, the N1 boundary gate untouched), THE verdict gate on `getStockScore` (seed/missing → consensus null), every verdict surface honest-empty on the seed universe (stock-page NO VERDICT record, /stocks badge reads the field, dashboard disabled panel, SOD null, nightly snapshots gated), the QVPS "HIGH Data" coverage misnomer renamed `coverage` (rule 2); fail-first RED + GREEN raw, 10 test files + 4 smoke specs re-pinned WITH THE ORDER NAMED, C6 SSR + hydrated legs ALL PASS on production with screenshots. Record + revert: `docs/evidence/round46/p0-1-data-quality.md` |
| P0-2 | Zeros scored as facts (KWALITY 76 on 0.0x/0.0%; DFL 73; EASEMYTRIP 72; DISH 71; seven more at 69; SBIN D/E 0.00 seed zero passes 6 frameworks while Nemish returns no verdict) | null, never 0; no_verdict on missing inputs | **CLOSED 2026-10-11** — the SCORER VERDICT CONTRACT (`lib/scoring/scorers/verdictGuards.ts`): all 20 scorers declare their required fields as data; a placeholder zero in any of them yields `score: null` (the Nemish X6 guard generalized panel-wide); SBIN D/E 0.00 can earn no debt-free pass and KWALITY placeholder P/E+ROE no verdict, identically on every framework; 649/896 records remain engine-evaluable (measured, `docs/evidence/round46/p02-population.txt`); observed data and live zeros still score (G5). **PR #337 merged as `827c14a9bb8c`** (deployed = exact main tip, six checks green, C6 hydrated legs 8/8 on production; the C8 cadence gate bit twice pre-window — honored). Record: `docs/evidence/round46/p02-null-never-zero.md` — P0-2b (the DATA-LAYER leg, founder order "the data layer carries nulls, never zeros"): the 147-rewrite surgery (pe 68 / roe 53 / Banking de 22 / Banking opm 4 to null; plausible zeros preserved), null-native Stock/Metrics/wire types, `unknownAmong` null class + the `observed()` guard lift — PR #338 merged as `e96bd4eec` (reconciled onto the post-closeout main; battery 201 files / 2245 tests + smoke 54/54 + parity 0/896 on the reconciled head `adc5564`).
| P0-3 | Banks scored on non-bank metrics (SBIN on D/E, OPM, FCF, P/NCAV 69.62x, current ratio; Greenblatt "doesn't apply to banks" yet SBIN passes at 66) | Sector gate on all 20 scorers | **CLOSED 2026-10-11** — THE SECTOR GATE (`lib/scoring/scorers/sectorGate.ts`, consumed via `sectorRefusal` in `lib/scoring/scorers/verdictGuards.ts`): the closed lender vocabulary `Banking \| NBFC \| Finance` (84 seed rows) × the closed inapplicable-field list `de \| opm \| fcf \| ca \| tl` (the fields behind D/E, OPM, FCF, P/NCAV, current ratio); every scorer consults it BEFORE the P0-2 placeholder guard — inapplicability is structural (no observation cures a metric the sector does not have); Greenblatt declares `lenderPolicy: "refuse"` and refuses every lender row; the 4 field-gated survivors (Kacholia, Philip Fisher, Porinju, John Templeton) are exactly the contracts needing no inapplicable field; a fully-observed bank therefore yields NO consensus (4 < MIN_VALID_SCORERS 12, fail-closed C2); SBIN's Greenblatt 66 → no verdict; the gate is a no-op off the lender vocabulary (positive control: observed fixtures score 20/20 on FMCG/Energy/IT/Pharma/Fintech). Fail-first RED 9F/2P (`docs/evidence/round46/red-p03-sectorGate-vitest.txt`), GREEN 202 files / 2256 tests, rule-23 re-pin: the X6 Nemish census 248 → 296 (48 lender rows newly refuse: NBFC 31, Finance 5, Banking 12 — `docs/evidence/round46/p03-lender-census.txt`). Record: `docs/evidence/round46/p03-sector-gate.md` |
| P0-4 | Passes with missed targets (SBIN Greenblatt 66: EY 7.9% vs >10%, ROC 13.2% vs >25%; SBIN Kacholia 75: growth 24% vs >25%; RELIANCE Buffett 64: OPM 18% vs >20%; RELIANCE Kacholia 68: ROCE 16% vs >20%) | Fail these, or label "pass with exceptions" | PENDING |
| P0-5 | Two contradictory verdicts on one page (RELIANCE 70 vs QVPS 44 "Avoid · REDUCE"; SBIN 80 vs 57 "Fair · HOLD") | One headline verdict; divergence explained in one sentence | PENDING |
| P0-6 | Buy/sell wording (STRONG BUY, Long/Short, REDUCE, Avoid, "Value Plays", "Pharma Short Mode", "Growth Trap Mode") | Framework-fit wording ("15+ of 20 frameworks agree"); counsel review before public launch — FOUNDER DECISION NEEDED (counsel) | PENDING |
| P0-7 | Real people as sources (Jhunjhunwala quote on /rishis; "Michael Saylor philosophies" on /crypto; Rogers/Rule/Yergin on /commodities; the Graham/Buffett misattribution in RELIANCE commentary) | Remove real-name quotes/attributions; label personas "simulated"; correct the attribution | PENDING |
| P0-8 | "Live" claims vs unofficial sources (Delayed · Yahoo Finance (unofficial); /pricing "live prices"; "Observation time not disclosed") | Source + as-of on every price; drop "live" unless licensed — FOUNDER DECISION NEEDED (licensing) | **PARTIAL 2026-10-11** — the licensing decision arrived (founder directive, the NSE display/non-display research): "Treat any price-based score as unresolved until NSE answers in writing." THE PRICE-LICENSE GATE (`lib/licensing.ts` + `priceBased` on every scorer contract + `licenseRefusal` consulted by all 20 scorers after the sector and placeholder guards): 18 of 20 frameworks declare price-based (audited by grep — only Damani and Munger never read P/E, price or market cap), they refuse every row while `PRICE_DATA_LICENSE.status = "unresolved"` (fail-closed, rule 6), consensus is unreachable (2 valid < 12), the stock page withholds the QVPS and its metadata names the hold; the ONE switch flips only in the PR recording NSE's written answer. The seed-world refusal reasons keep their exact text (sector/placeholder refusals precede the license gate). RED→GREEN raw + gate-bite proof + battery 203 files / 2263 tests: `docs/evidence/round47/p0-8-license-gate.md`. REMAINS PENDING: source + as-of on every price, the "live" copy on /pricing, /forex, /crypto, /news (display leg — the two enquiries to NSE Data & Analytics and Angel One are drafted for the founder to send) |

Execution order (dependency-driven, one item = one PR, C7):
**P0-1 → P0-2 → P0-3 → P0-4 → P0-5 → P0-6 → P0-7 → P0-8.** All P1/P2
findings stay QUEUED behind the eight P0s per the founder's directive.

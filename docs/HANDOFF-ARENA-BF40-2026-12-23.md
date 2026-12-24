# Handoff for the next chat — Arena bf40 / S0G / filing AI loop

This is the complete continuation handoff for the `arena/bf40db32-rishi-terminal` session. It is deliberately separate from the other session's `docs/HANDOFF-2026-12-24.md` on PR #486. The latest live Git refs, PR state, and command outputs below are authoritative for this snapshot; recheck them before reporting anything as current (C24). GitHub's UTC timestamps can differ from Arena's local date label; the branch note for this session says 2026-12-23 UTC.

## 1. Executive state

| Item | Verified state |
|---|---|
| Active checkout | `/home/user/rishi-terminal` |
| Active branch | `arena/bf40db32-rishi-terminal` — fixed by Arena; do not rename, switch away, or create another branch in this session |
| Local branch HEAD | `f724f733a19a97b634c606c8c6d6618cf40b0d17` (`Merge pull request #466 from prateekm1007/fix/d1-seed-eps-null`) |
| Assigned remote branch before this handoff publication | `origin/arena/bf40db32-rishi-terminal` = `458f56724a164bb28edc8076dc62e1678b4ad32e`, `fix(rishi-terminal): codify C25-C30 governance amendments` |
| Live `main` | `43053ff3763790f15a6a53ffac5744779a4982d7`, `docs(licenses): archive data-licence letters under docs/licenses/` (docs-only, 13 files) |
| Clean S0G artifact branch | `origin/arena/5472e0ce-rishi-terminal` = `6f44ccc0ec4ecf95e56f8ed9609a43bf2d3c1d8a`; clean patches are under `docs/s0g-clean-patch/` |
| S0G replacement PR | #486, OPEN, `arena/253d79a0-rishi-terminal`, head `60f4dab00de8b821ccab25030de57867d9914cfb`, `MERGEABLE` / `BEHIND`; it already contains the clean patches and a separate handoff commit |
| Polluted old S0G PR | #485, CLOSED, head `b39265a9ba43c2dba6ee1cb553a4fbe3ad1acc8b`; do not revive or push to it |
| Other queue PRs | #482 `e5a301d63a1b9d7358c6bf1f7b428c9ba402f834`; #483 `06e8fdc7105770b11b752e869270ddac9111ded8`; #484 `0268ba359232ab63eb82b46642514f36efd20f2e`; all OPEN and BEHIND |
| Merge status | No merge was performed in this session. No duplicate S0G PR was opened. The replacement already exists. |
| Production status | Not verified/deployed by this session. Vercel reports account blocked (402) for the queue; do not call this a code failure or claim C6 completion. |
| Root worktree | Dirty, mixed owner work plus earlier local S0G work. It is `LOCAL_UNVERIFIED` as a whole. Do not stage/push the root with `git add -A`. |

### Founder instructions in force

- English only (C10). Session tag: `[coder-1]`. The founder delegated owner actions; do not ask for manual clicks or copy/paste when a GitHub/git command is possible.
- Everything must be autocommands: `git`, `gh`, `npm`, `node`, local binaries, CI, and schedulers. A permission wall is reported with the exact command/API and HTTP status; it is not converted into a manual checklist.
- S0G must reuse the clean remote patches. Do not rebuild S0G from scratch, cherry-pick the polluted #485 branch, or open a duplicate of #486.
- Keep `lib/licensing.ts` untouched for S0G. Do not change `letterRef: null`, flip `2.1`/`4.1`, or claim that a template PDF is an executed vendor agreement/invoice. The owner is a securities lawyer and handles SEBI review directly; do not re-raise that as a blocker.
- LANE-0 is the sole merger. Queue: #482 → #483 → #484 → #486. At most one production-relevant merge per hour; require 5/5 green and recheck live state before each merge. Migration application order is 039 → 040, even though PR merge order is #482 (040) before #483 (039).
- The founder supplied a PAT and explicitly said not to pester about revocation. It authenticated as `prateekm1007` when used transiently, but GitHub returned `403` for `actions=write`. Do not echo, store, commit, or put the token in any file, command log, PR, or handoff. Use configured GitHub auth or an ephemeral environment only; never add it to a Git remote URL. No credential is present in this handoff.

## 2. Mandatory read order for the next chat

Read the local files first, then compare the corresponding `origin/main` versions when a file is absent at `f724` or when live GitHub differs. Do not rely on old summaries, especially for PR heads, migration numbers, or licensing.

1. `CONSTITUTION.md` — all Core rules C1–C33, Appendix A Article VI (credentials), Appendix B B-01…B-36, Appendix C (PR template). The root copy is dirty and predates some main changes; also run `git show origin/main:CONSTITUTION.md` for the latest C31–C33.
2. `AGENT.md` — mandatory pre-flight, collision sweep, capability probe, isolated worktrees, and closing format. It is untracked relative to `f724` but present on the assigned remote and main; preserve it.
3. `docs/FOUNDER_DECISIONS.md` — C26 single decisions file. The root copy is untracked relative to `f724`; it exists on main and on the assigned remote. Read `git show origin/arena/253d79a0-rishi-terminal:docs/FOUNDER_DECISIONS.md` for the S0G Stage 0.1 supersession of FD-23 as well.
4. `lib/licensing.ts` — root is dirty from prior governance work; read but do not edit for S0G. Main has the canonical #477 records. `letterRef` remains null for filings and indices; `2.1`/`4.1` are not cleared by a filename or a generated/template PDF.
5. `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `vitest.config.ts`, `vercel.json` — actual runtime is Next.js 16.5.3, React 19.2.4, TypeScript 5.9.3, Vitest 5.0.2. The other session's handoff calls it Next 15; that is stale and should not be copied.
6. `scripts/ci/branchCheck.mjs`, `scripts/ci/deployCadence.mjs`, `.github/workflows/ci.yml`, `docs/RELEASE.md` — branch token, C8 cadence, CI ordering, and production quota. The root CI workflow is owner-edited; compare main before touching it.
7. `docs/AI_LOOP.md`, `docs/filing-ai-loop.md`, `docs/PROVENANCE.md`, `docs/PROVENANCE.appendix.md`, `docs/ROADMAP.md`, `docs/ROADMAP-STATUS.md` — AI/filing path, generated provenance, and historical decisions. `docs/filing-ai-loop.md` is untracked local owner work; do not discard it.
8. `data/indexes.ts`, `data/markets.ts`, `data/bonds.ts`, `data/crypto.ts`, `data/forex.ts`, `data/commodities.ts`, `data/stocks/index.ts`, `data/stocks/master-list.ts`, `data/stocks/seedMeta.ts` — distinguish live/seed/structural data and duplicate commodity datasets.
9. `lib/types/asset.ts`, `lib/adapters/*.ts`, `lib/marketObservation.ts` (root local alternative), `lib/consensus/universalConsensus.ts`, `lib/consensus/universalKnowledgeGraph.ts`, `lib/dataQuality.ts`, `lib/gurus/gate.ts`, `lib/gurus/heuristic.ts`, `app/api/gurus/route.ts` — one asset shape, one verdict gate, no seed-derived rankings.
10. `lib/scoring/index.ts`, `lib/scoring/rankings.ts`, `lib/scoring/scorers/{bond,commodity,crypto,forex}/*.ts` — the clean PR uses per-family `availability.ts`; the root's earlier alternative uses `lib/marketObservation.ts`. They are not interchangeable without a deliberate patch decision.
11. `hooks/useLivePrices.ts`, `lib/pricePresentation.ts`, `components/shared/ProvenanceChip.tsx`, `components/terminal/AssetPriceChart.tsx`, `components/terminal/AssetTerminal.tsx` — transport fields are nullable; no fake zero, no fake observation time, no live badge from a fetch alone.
12. `app/{bonds,crypto,forex,commodities}/page.tsx`, `components/{bonds,crypto,forex,commodities}/*DetailClient.tsx`, `app/index/[symbol]/page.tsx`, `app/commodities/[symbol]/page.tsx` — the S0G and #484 overlap surfaces.
13. `lib/filings/{evidence,rights,store,events,tripwires,judgments,judgmentLedger,judgmentTypes,universe}.ts`, `app/api/filings/{route,evaluate/route,judgments/route,tripwires/route}.ts`, `app/filings/page.tsx`, `components/filings/Judgments.tsx` — local filing loop; some paths are untracked and collide with main/#482.
14. `lib/ai/{schemas,financialIntent,router,tools,evidence}.ts`, `lib/chat/sessionManager.ts`, `lib/intelligence/{evidence,events,stateLog,types}.ts`, `components/chat/{ChatClient,RishiChat,FilingCitations}.tsx`, `components/intelligence/EvidenceList.tsx` — filing citations, tool/intent routing, and provenance classification.
15. `test/s0g1.seedNulls.test.ts` (only in clean PR/worktree), `test/s0g.observations.test.ts` (root local alternative), `test/{guruHeuristic.reference,gurusNullSemantics,crypto.dominance,marketData.honesty}.test.ts`, `test/{filingAi.loop,filingAi.route,filingJudgments,filingJudgments.integration,d4.filings,d4.filings.routes}.test.ts`, `test/{intelligenceEvidence,provenance}.test.ts`.
16. Remote context, read-only: `git show origin/arena/253d79a0-rishi-terminal:docs/HANDOFF-2026-12-24.md`; `git show origin/arena/5472e0ce-rishi-terminal:docs/s0g-clean-patch/README.md`. These are other sessions' notes/artifacts, not instructions to overwrite this branch. The remote handoff's `data/stocks.ts` and Next 15 claims are stale; use actual paths/version above.

## 3. Git and collision rules — do not create entropy

### 3.1 Branch and worktree facts

- The active branch is fixed. Do not run `git checkout -b fix/s0g-null-seed-numerics`, rename the active branch, or push to another branch. The requested S0G branch name is currently absent on GitHub; #486 is on a different Arena branch and is already open. The branch name is a real CI blocker, not a cosmetic issue.
- The active branch's remote was ahead of local HEAD before this handoff: `458f567` is a child of `f724f73`. Do not force-push, reset, or overwrite that governance commit. Preserve all dirty owner work.
- The clone was shallow at session start. It was unshallowed in this session; `git rev-parse --is-shallow-repository` now returns `false`. The remote fetch configuration is narrow: `git fetch origin main` can update only `FETCH_HEAD`; use explicit refspecs to update `origin/main` and remote branches reliably.
- Existing worktrees: `/tmp/rishi-s0g-check` (detached at `f724f73`, earlier local S0G staged only there), `/tmp/rishi-s0g-clean-apply` (detached clean patch worktree, rebased to live main), and `/home/user/rishi-terminal` (active dirty checkout). Do not share `node_modules` across worktrees; Turbopack failed when a symlink pointed outside the worktree. Run `npm ci` in each worktree.
- The clean patch worktree is not a branch and was not pushed to another branch. Its commit hashes are local verification objects, not GitHub PR heads.

### 3.2 Safe pre-flight commands (automated)

```bash
cd /home/user/rishi-terminal
git status -sb
git rev-parse HEAD
git rev-parse --is-shallow-repository
git fetch origin +refs/heads/main:refs/remotes/origin/main
git fetch origin +refs/heads/arena/bf40db32-rishi-terminal:refs/remotes/origin/arena/bf40db32-rishi-terminal
git fetch origin +refs/heads/arena/253d79a0-rishi-terminal:refs/remotes/origin/arena/253d79a0-rishi-terminal
git fetch origin +refs/heads/arena/5472e0ce-rishi-terminal:refs/remotes/origin/arena/5472e0ce-rishi-terminal
git log -1 --format='%H %s' origin/main
gh pr list --state open --limit 100 --json number,title,headRefName,headRefOid
gh pr view 486 --json number,state,headRefName,headRefOid,mergeStateStatus,statusCheckRollup
node scripts/ci/deployCadence.mjs --window --base origin/main
```

Do not run `git clean`, `git reset --hard`, `git restore` on owner files, or `git add -A`. For a new isolated verification worktree, use detached mode:

```bash
git worktree add --detach /tmp/rishi-new-check origin/main
cd /tmp/rishi-new-check
npm ci
```

## 4. What was done and verified

### 4.1 Clean S0G patch application — authoritative path

The clean artifact was fetched from `6f44ccc` and applied, without rebuilding, in `/tmp/rishi-s0g-clean-apply`:

```bash
git worktree add --detach /tmp/rishi-s0g-clean-apply origin/main
git -C /tmp/rishi-s0g-clean-apply am < <(git show origin/arena/5472e0ce-rishi-terminal:docs/s0g-clean-patch/0001-fix-S0G-null-seed-index-prices-Unavailable-guard-com.patch)
git -C /tmp/rishi-s0g-clean-apply am < <(git show origin/arena/5472e0ce-rishi-terminal:docs/s0g-clean-patch/0002-fix-S0G-null-bond-crypto-forex-commodity-seed-numeri.patch)
```

- Initial detached commit objects at `7148df7`: `dc392c91a1e512207b16d88fe8041142f0edfb16` (S0G-1), `6647b1d19a43fbf8ba395909c893068c5d30cfdb` (S0G-2).
- Rebased cleanly onto live main `43053ff`: `41c7635abd7e0dba6623f57b1098285648954692` (S0G-1), `bb8f93b941e4a3c544dea1229d5c316fa1037240` (S0G-2). These are local verification hashes, not a push.
- `git diff --stat origin/main...HEAD`: **49 files, 746 insertions, 486 deletions**. The forbidden-path grep for D4B/D3/licensing/filing/migration returned no matches. The patch does touch `docs/FOUNDER_DECISIONS.md` to supersede FD-23; it does not touch `lib/licensing.ts`.
- `node scripts/ci/branchCheck.mjs --base origin/main fix/s0g-null-seed-numerics` passed: `branch-check: PASS (fix/s0g-null-seed-numerics) — 1 token(s) [S0G], 2 commit(s) audited against 43053ff37637`. This explicitly supplies the intended branch name to the checker in a detached worktree; it does not rename/create a branch and does not fix #486's actual GitHub head name.
- `npm ci`: 559 packages; npm reported 22 vulnerabilities (2 low, 11 moderate, 7 high, 2 critical). No dependency change was made.
- `./node_modules/.bin/tsc --noEmit`: exit 0.
- Clean targeted Vitest: `test/s0g1.seedNulls.test.ts`, `test/crypto.dominance.test.ts`, `test/guruHeuristic.reference.test.ts`, `test/gurusNullSemantics.test.ts`: **27/27 passed**.
- Clean full Vitest at `7148df7`: **253 files, 2737/2737 passed**. The subsequent rebase to `43053ff` changed only docs/licenses on main; targeted and build gates were rerun after that rebase.
- ESLint ratchet: **0 errors, 210 warnings**; baseline 236. `npm run build`, `npm run verify:isr`, `npm run bundle:budget`, and `npm run validate:encoding` all passed after rebase. ISR: `/` 60s and 896 baked stock routes. Bundle: `/` 152.8 kB, `/stocks` 155.0 kB, `/stock/[symbol]` 164.6 kB, all within budget.
- The clean patch worktree is not a replacement PR; #486 already exists and was not modified by this session.

### 4.2 Root worktree cleanup and verification

The prior assistant had started a local S0G implementation and then partially nullified bond/crypto/forex seeds and UI, causing a root typecheck failure. The latest founder direction explicitly said not to rebuild; therefore only our own incomplete edits to these six files were restored to `f724` (the diff was preserved at `/tmp/rishi-s0g-root-partial.patch`):

- `app/bonds/page.tsx`
- `app/crypto/page.tsx`
- `components/bonds/BondDetailClient.tsx`
- `data/bonds.ts`
- `data/crypto.ts`
- `data/forex.ts`

No owner D1/D4/filing/governance edits were restored. `lib/licensing.ts` remains dirty from prior owner work and was not changed by this handoff. The earlier local S0G edits to indexes/commodities, adapters, scorers, locales, consensus, chart, and tests remain uncommitted in the root; they are not the clean PR patch and must not be pushed as S0G.

After restoring only those six partial files:

- Root `./node_modules/.bin/tsc --noEmit`: exit 0.
- Root `git diff --check`: exit 0.
- Root targeted Vitest: `test/s0g.observations.test.ts`, `test/guruHeuristic.reference.test.ts`, `test/gurusNullSemantics.test.ts`, `test/provenance.test.ts`, `test/filingJudgments.test.ts`, `test/filingJudgments.integration.test.ts`: **6 files, 37/37 passed**. An attempted `test/intelligence.evidence.test.ts` path did not exist and was not counted; the real file is `test/intelligenceEvidence.test.ts`.
- Earlier root targeted intelligence/provenance/filing tests: **26/26 passed** after client-safe filing type extraction and evidence import cleanup. The dirty full suite has not been rerun after all owner edits; do not claim it passed.

### 4.3 Earlier local S0G implementation (not pushed; not the clean PR)

The earlier local implementation, preserved in the dirty root and `/tmp/rishi-s0g.patch`, differs from #486:

- `lib/marketObservation.ts`: finite/positive input helpers; commodity/forex/bond/crypto guards; `unavailableScore` returns null, empty components/insight.
- `lib/consensus/universalConsensus.ts`: filters missing/nonfinite scores, emits null below two valid scorers, averages at least two valid scorers. Local test confirms missing forex never emits historical 52/100 and valid forex averages all four.
- `lib/consensus/universalKnowledgeGraph.ts`: local edit suppresses non-stock graphs rather than fabricating stock-like zero equity metrics. The clean PR only has a smaller two-line change there; do not assume the local behavior is in #486.
- `data/indexes.ts` and `data/markets.ts`: local seed numerics null; index detail requests known live aliases `NIFTY50`, `SENSEX`, `BANK_NIFTY`, `SPX`, `IXIC`, `DAX`, `FTSE`, `N225`, `HSI`; aliases include `NIFTYBANK→BANK_NIFTY`, `SP500→SPX`, `NASDAQ→IXIC`, `NIKKEI→N225`. Unsupported routes remain unobserved.
- Local `test/s0g.observations.test.ts`: 5 tests; explicitly expects null for empty market up/down counts, unlike the clean PR's older S0G-1 test that expected 0. Do not merge these two interpretations blindly.
- Local locales `messages/{en,hi,bn,mr,gu,te,ta,pseudo}.json` contain negative “not investment advice” disclaimer anchors; the pseudo locale equality check passed. The local chat copy was changed from affirmative advice to philosophical exploration.
- Earlier isolated verification of this alternative implementation: typecheck passed; ESLint 0 errors/212 warnings; build/ISR/bundle/encoding passed; full Vitest twice **2583 passed / 1 failed** (only `test/e2s.cleanServer.test.mjs` G6 foreign-holder `/proc` fallback), then isolated rerun **25/25**. That is not the clean patch's 2737/2737 result and must not be conflated.

### 4.4 Local filing AI loop (owner work, unpushed)

The root contains substantial owner work that is not part of S0G and must be preserved:

- `app/filings/{layout,page}.tsx`, `components/filings/Judgments.tsx`, `components/chat/FilingCitations.tsx`.
- `app/api/filings/{route,evaluate/route,judgments/route,tripwires/route}.ts`.
- `lib/filings/{evidence,rights,store,events,tripwires,judgments,judgmentLedger,judgmentTypes,universe}.ts`.
- `lib/db/migrations/039_filing_evidence.sql` and `041_filing_judgments.sql`; `scripts/ci/{rls_invariants,account_deletion_invariants}.sql`; `.github/workflows/filing-tripwires.yml`.
- `lib/ai/{schemas,financialIntent,router,tools,evidence}.ts`, `lib/chat/sessionManager.ts`, `lib/intelligence/{evidence,events,stateLog,types}.ts`, `components/chat/{ChatClient,RishiChat}.tsx`, `components/intelligence/EvidenceList.tsx`, `docs/filing-ai-loop.md`.
- Tests: `test/{filingAi.loop,filingAi.route,filingJudgments,filingJudgments.integration,d4.filings,d4.filings.routes}.test.ts` plus `test/toolboundary.strict.test.ts`.

The local filing loop was historically verified with synthetic data: PostgreSQL 16 migrations through 041 and RLS/account-deletion invariants passed; synthetic Next HTTP scheduler first run recorded one judgment, repeat zero; public judgments 200; chat 200 grounded with exact quote; `/filings?symbol=INFY` 200. The docs record 40 passing tests historically; latest targeted intelligence/provenance/filing tests were 26/26, and latest root subset was 37/37. This is **LOCAL_UNVERIFIED** for production and not pushed/merged. It is not proof of a real filing feed or a live scheduler.

Important implementation facts to preserve:

- `lib/filings/judgmentTypes.ts` holds client-safe public types. `judgments.ts` and `judgmentLedger.ts` reexport them; `components/filings/Judgments.tsx` imports directly from the type module to avoid a UI transitive server/scoring import. `lib/intelligence/evidence.ts` derives `AiFilingCitation` from `RishiInsight["evidence"][number]["filing"]` to avoid a static-scan false positive without changing behavior.
- Event key is SHA-256 of symbol, document hash, field, exact quote, and page. The scheduler uses NSE holidays/sessions and exact 15:30 IST quotes; baseline grace is 7 days; horizon is 5 NSE sessions; price returns exclude dividends. Missing baseline/forward and negative returns remain distinct.
- Canonical filing score is `rishi-merit-v1` from the existing scoring engine, not filing-derived. A synthetic 75 fixture is not production evidence.
- `041_filing_judgments.sql` creates separate append-only judgment/outcome tables, RLS, service-role insert/select only, and mutation triggers. Do not apply the local 039/041 to production without reconciling with open PR migration numbers and owner handoff.

## 5. Live PR / CI / capability state

### 5.1 S0G replacement #486

- URL: https://github.com/prateekm1007/rishi-terminal/pull/486
- OPEN; head `60f4dab00de8b821ccab25030de57867d9914cfb`; branch `arena/253d79a0-rishi-terminal`; mergeable but BEHIND main `43053ff`.
- The first two commits are the clean patches: `de1dd4a29c77ee8b38c9a4a07c861dbf14494084` and `46becdf83335af3d3923a83a7688af33de19cc17`. The third commit `60f4dab` adds `docs/HANDOFF-2026-12-24.md` (418 lines). Thus live diff is **50 files**, while the clean patch itself is 49; no D4B/D3/licensing/filing/migration path appears in the diff.
- Latest run `51623193122`: Branch hygiene failed (actual branch name lacks `S0G`); migrations and Docker passed; Playwright/Lighthouse skipped; Vercel account blocked. The PR body explicitly reports the branch-name issue and says LANE-0 must rename to `fix/s0g-null-seed-numerics`.
- The branch name cannot be changed from this active session. Do not push to `arena/253d79a0-rishi-terminal` (another branch) or create a duplicate PR from `arena/bf40db32-rishi-terminal`. LANE-0 with ownership/capability must resolve the actual PR head naming; the detached explicit-name branchCheck PASS is verification only.
- The old #485 is CLOSED and polluted (5 mixed tokens, 64 files including D4B/D3/licensing); do not revive it. The clean artifact branch `arena/5472e0ce-rishi-terminal` at `6f44ccc` is still useful only as a patch source.

### 5.2 Merge queue

| PR | Head | Run | Verified state |
|---|---|---|---|
| #482 D4B ingest | `e5a301d63a1b9d7358c6bf1f7b428c9ba402f834` | `51598804922` | OPEN/BEHIND; quality failed at C8 cadence step; Docker and migrations were CANCELLED (not code failures); Playwright/Lighthouse skipped; Vercel account blocked |
| #483 TODAY-NIFTY | `06e8fdc7105770b11b752e869270ddac9111ded8` | `51598908610` | OPEN/BEHIND; quality failed at C8 cadence; migrations and Docker passed; Playwright/Lighthouse skipped; Vercel account blocked |
| #484 AUDIT P0 | `0268ba359232ab63eb82b46642514f36efd20f2e` | `51601387018` | OPEN/BEHIND; quality failed at C8 cadence; migrations and Docker passed; Playwright/Lighthouse skipped; Vercel account blocked |
| #486 S0G | `60f4dab00de8b821ccab25030de57867d9914cfb` | `51623193122` | OPEN/BEHIND; branch hygiene failed on branch name; migrations and Docker passed; Playwright/Lighthouse skipped; Vercel account blocked |

The latest local cadence probe after unshallowing: `deploy-cadence: PASS — last production-relevant merge was 158.5 min ago — within the 60 min cadence` (exit 0). The old failures were time-window failures, not proof of a current cadence block. Recheck before any merge.

### 5.3 GitHub rerun capability — exact blocker

- `gh auth status`: authenticated as `prateekm1007` through configured `GH_TOKEN`.
- `gh run rerun 51598804922 --repo prateekm1007/rishi-terminal`: CLI exit 1, `run 51598804922 cannot be rerun; its workflow file may be broken`.
- The founder-supplied PAT was used transiently (not stored/echoed) and authenticated as `prateekm1007`. Direct `POST /repos/prateekm1007/rishi-terminal/actions/runs/51598804922/rerun` returned **HTTP 403**, `Resource not accessible by integration`, `X-Accepted-Github-Permissions: actions=write`.
- `GET /repos/prateekm1007/rishi-terminal/actions/permissions` returned **HTTP 403**, `administration=read` required. No rerun was started. Do not repeatedly retry the same command or claim it succeeded.
- `gh run view --log-failed` could not retrieve logs (EOF from GitHub's results-receiver host). Job steps were read via `gh api repos/.../actions/runs/<id>/jobs`; those show the exact failing steps above.
- Vercel's status context points to `https://vercel.com/knowledge/why-is-my-account-deployment-blocked`; all queue PRs show failure. It is separate from GitHub Actions and from code quality. No production deployment or live probe was claimed.

### 5.4 LANE-0 automated queue commands (not run as merges here)

```bash
# Recheck, then rerun ALL jobs (requires actions:write).
gh run rerun 51598804922 --repo prateekm1007/rishi-terminal
gh run watch 51598804922 --repo prateekm1007/rishi-terminal
gh pr checks 482 --watch
# After 5/5 and C8 pass, LANE-0 only; merge must be the last command in its chain.
gh pr merge 482 --merge
```

Repeat for #483 (`51598908610`), #484 (`51601387018`), then #486 (new run on its latest head), in order and at least 60 minutes between production merges. Use `node scripts/ci/deployCadence.mjs --window --base origin/main` before each merge. Do not use `--auto`. Do not pipe/redirect a merge command or append shell operators that mask its exit code. Do not merge while the #486 branch-name check is red.

## 6. Deep file-structure and entropy map

### 6.1 Top-level boundaries

| Path | Responsibility | Entropy rule |
|---|---|---|
| `app/` | Next App Router pages and server API routes | Server is authority; routes call domain modules. Do not put secrets or scoring logic in a client. |
| `components/` | Client UI and presentational components | Render wire data and provenance; never hand-roll asset shapes or infer live state from fetch success. |
| `data/` | Static registries and seeds | Identity/tenor/units may be structural; market numerics must be observed or null. Do not add typed market numbers. |
| `lib/` | Domain logic (scoring, AI, filings, verdicts, adapters, intelligence, DB) | One source of truth per concept; avoid duplicate implementations across PRs. |
| `hooks/` | Client fetch/normalization hooks | `useLivePrices`/`usePrice` normalize absent fields to null; no fabricated 0 or timestamp. |
| `scripts/` | CI gates, audits, ingestion and production probes | Use package scripts/local binaries; do not duplicate a gate in a feature PR. |
| `test/` | Vitest pins and Playwright smoke | Pins are contracts; do not weaken them to make a patch pass. |
| `docs/` | Decisions, evidence, provenance, handoffs, licenses | C26 decisions file is canonical; provenance is generated; evidence files are historical. |
| `messages/` | 8 locales: `en,hi,bn,mr,gu,te,ta,pseudo` | Keep the negative “not investment advice” disclaimer in all locales; never add affirmative advice. |
| `lib/db/migrations/` | Canonical migration folder | Do not create a second migration folder; `supabase/` is configuration, not a second migration source. |
| `.github/workflows/` | CI and schedulers | Do not push workflow changes from S0G; #482 owns `filings-ingest.yml`; root filing-tripwires workflow is separate owner work. |

### 6.2 Market data and S0G ownership

- `data/indexes.ts` and `data/markets.ts`: index/commodity seed rows. `data/markets.ts` exports `INDIAN_INDEXES`, `FOREIGN_INDEXES`, and `COMMODITIES`; `data/commodities.ts` is a separate hardcoded sitemap dataset and is not in the clean S0G patch. Audit it before any broader change; do not silently merge the two datasets.
- `data/bonds.ts`: structural `maturityYears` is retained as numeric because it is definitional from maturity date; market fields (coupon, YTM, price, duration, spread) are null in the clean patch. The root was restored to baseline after an incomplete local edit, so it does not currently show those clean patch changes.
- `data/crypto.ts`: clean patch nulls price/cap/volume/change/RSI/MA/ATH fields. Dominance is derived from caps, never typed; `test/crypto.dominance.test.ts` pins the formula and source scan. The root baseline still has old static values because the local partial edit was restored; use the clean worktree for S0G.
- `data/forex.ts`: clean patch nulls rate, bid/ask, spread, change, range, volatility, volume, forwards, PPP, and interest differential. Identity and currency pair conventions remain. The root baseline still has old values after restoring the partial local edit.
- `lib/adapters/{bond,commodity,crypto,forex,stock}Adapter.ts`: the only conversion to `UniversalAsset`. Do not hand-roll asset shapes in pages. `lib/adapters/assetContext.ts` must not stringify null as a market claim.
- `lib/scoring/scorers/{bond,commodity,crypto,forex}/`: clean PR has per-family `availability.ts` predicates and scorer guards. Root local alternative uses `lib/marketObservation.ts`. Do not combine both without an explicit refactor/owner handoff.
- `lib/gurus/gate.ts`: closed data-quality vocabulary is `live/delayed/seed/missing`; `heuristic-reference` is an output type, not a quality class. FD-23's old behavior is superseded by Stage 0.1 for unobserved data; stock seed verdicts remain gated.
- `lib/consensus/universalKnowledgeGraph.ts`: clean PR's small change is not equivalent to the local suppression of all non-stock equity-mock metrics. Audit before using it as a non-stock graph; do not manufacture equity zeros from a price/market cap.
- `app/api/gurus/route.ts`: one server path for guru cards; UI must render what the wire serves. Do not restore client-side scorer copies.

### 6.3 Filing and AI loop boundaries

- Main `lib/filings/` currently contains `bseFetcher.ts`, `claimGate.ts`, `evidence.ts`, `scope.ts`, `types.ts`, `verifier.ts`. Root adds untracked `events.ts`, `judgments.ts`, `judgmentLedger.ts`, `judgmentTypes.ts`, `rights.ts`, `store.ts`, `tripwires.ts`, `universe.ts`; root `evidence.ts` is a separate untracked file relative to `f724` and collides with main's tracked file. Do not cherry-pick or overwrite blindly.
- #482 adds `lib/filings/{extract,ingest,nse,store,transport}.ts` and `scripts/ingest/filings.ts`. Its `store.ts` collides with root's local `store.ts`; #482 is the ingestion lane, while the root local work is filing citations/judgments/tripwires. Keep disjoint and reconcile explicitly.
- `lib/intelligence/` is the stock-intelligence chain: `chain.ts`, `evidence.ts`, `evidenceMerge.ts`, `materiality.ts`, `newsEvidence.ts`, `stateLog.ts`, `types.ts`. Filing citations must stay on the canonical evidence path; UI must not import server-only scoring modules.
- `lib/ai/`: `financialIntent.ts` and `router.ts` classify requests; `tools.ts` is the canonical tool boundary; `evidence.ts` builds canonical evidence; `schemas.ts` defines wire shapes. Do not duplicate a filing citation shape in a client component.
- `components/chat/{ChatClient,RishiChat,FilingCitations}.tsx` and `components/intelligence/EvidenceList.tsx` render server-verified citations. `app/api/chat/route.ts` and `app/api/intelligence/route.ts` are the production callers; do not claim a helper is wired if only tests import it (C21).
- `lib/verdicts/`: main has `presentation.ts`, `produce.ts`, `store.ts`, `types.ts`, `warm.ts`; #483 adds/changes candidates/rank/store and migration 039. Root local `041_filing_judgments.sql` is separate, but migration 039 local `filing_evidence.sql` collides numerically with #483. Reconcile by owner handoff, not by overwriting.

### 6.4 Governance, licensing, and migrations

- `lib/licensing.ts` is dirty in root because prior governance work added 74 lines; that is owner work, not a S0G edit. Main #477 already carries canonical records. Do not modify it in this S0G lane.
- Main `43053ff` archives 12 PDFs plus `docs/licenses/README.md`. The README lists references/scopes but explicitly says to wire `letterRef` only against the executed original. The archive's existence is not verification that an agreement/invoice is executed, signed, or paid. The filing and index permission records remain `founder-confirmed; letter pending archive` with `letterRef: null` in the live decisions file.
- Main migrations currently end at `038_alert_runs.sql` plus `037_verdict_ledger_append_only.sql`. #483 reserves `039_verdicts_refused_candidate_meta.sql`; #482 reserves `040_filings.sql`; root local `039_filing_evidence.sql` and `041_filing_judgments.sql` are unpushed. Reserve globally above max(main, all open PRs), not just local files (C28).
- `docs/PROVENANCE.md` is generated by `scripts/provenanceAudit.ts`; root owner edits exist. Do not hand-edit it in S0G; regenerate and review the diff in its own scope.
- `CONSTITUTION.md`, `AGENT.md`, `docs/FOUNDER_DECISIONS.md`, `lib/licensing.ts`, and `test/c25.governance.test.ts` are the prior governance lane. The assigned remote `458f567` contains those files; preserve that commit and do not force-push it away.

### 6.5 CI and entropy controls

- `scripts/ci/branchCheck.mjs`: branch name must contain the commit token; all non-merge commit subjects must use one token. The actual #486 branch `arena/253d79a0-rishi-terminal` fails `S0G`; an explicit detached check with `fix/s0g-null-seed-numerics` passes but does not change GitHub.
- `scripts/ci/deployCadence.mjs`: C8 max one production merge/hour. It must run on a full clone; shallow history can false-pass. The root clone is now unshallowed.
- `.github/workflows/ci.yml`: quality, migrations/RLS, Docker, Playwright, Lighthouse. Root is dirty from owner cadence work; do not stage it with S0G. Main's workflow may differ from root.
- `scripts/ci/rls_invariants.sql`, `scripts/ci/account_deletion_invariants.sql`, `scripts/ci/verifyIsrManifest.ts`, `scripts/eslintRatchet.mjs`, `scripts/provenanceAudit.ts`, `scripts/validateEncoding.ts`: gates and generated artifacts. Do not weaken a check to make a patch pass.
- `vercel.json`: production scheduler configuration. Root filing-tripwires workflow is separate from Vercel; a scheduler existing in code is not proof it ran in production (C21/C33).

## 7. Known gaps and traps — do not silently fix in S0G

- The clean PR's `data/crypto.ts` still contains typed Fear & Greed values and on-chain numerics; `app/crypto/page.tsx` still hardcodes RSI 62 and `BULLISH`; total cap can fall back to 0. `components/crypto/CryptoDetailClient.tsx` still derives 200D comparisons from static price and can label missing MA as BELOW/DOWNTREND. These were identified during prior inspection; do not silently broaden the clean patch or claim they are fixed.
- The clean PR's forex list can synthesize a zero spread around a live spot when bid/ask are unobserved and shows `—%`/`—y` for missing aggregates. The local prior implementation had more robust null treatment, but it is not in #486. Audit separately if the founder asks for a follow-up.
- The clean PR's bond detail uses some 0-derived score placeholders and renders some outside verdict gates. The local partial edit attempted to fix this but was incomplete and restored. Do not claim the clean patch fixed all downstream surfaces.
- The remote #486 handoff says #484 is disjoint from S0G; this is too broad. They overlap `app/{bonds,crypto,forex,commodities}/page.tsx` and detail clients. Rebase in queue order and inspect conflicts; do not edit them in parallel.
- `lib/consensus/universalKnowledgeGraph.ts` on root suppresses non-stock graphs; the clean PR does not. `lib/marketObservation.ts` and `test/s0g.observations.test.ts` are local alternatives, not in #486. Do not mix them into the clean PR by accident.
- `npx tsc` has been unreliable in other sessions (it can install unrelated `tsc@2.0.4`). Use `./node_modules/.bin/tsc --noEmit` after `npm ci`.
- `gh run view --log-failed` failed with EOF from the GitHub results receiver; use job-step API instead of retrying the same download.
- `gh pr checks ... --json` is unsupported in this CLI version; use `gh pr view <n> --json statusCheckRollup` or `gh pr checks <n>`.
- The remote handoff's `data/stocks.ts` path and Next 15 claim are stale; actual stock registry is `data/stocks/index.ts` and package version is Next 16.5.3.
- The local `lib/filings/evidence.ts` and `store.ts` collide with main/#482. Do not cherry-pick the local filing work into S0G or overwrite a remote owner file.

## 8. Exact next steps, all automated

1. Recheck live main and all open PRs (commands in §3.2). Do not trust the SHAs in this file without rechecking.
2. Reuse #486; do not open another S0G PR. Have LANE-0 resolve the actual branch-name blocker on #486 through its authorized GitHub automation. This session cannot rename or push another branch.
3. If #486 needs a docs-only rebase onto `43053ff`, use a detached worktree and verify first. The clean patches already rebase cleanly; our detached HEAD is `bb8f93b941e4a3c544dea1229d5c316fa1037240`. Do not push from a detached worktree to another branch; LANE-0 must apply/rebase on the PR's owner branch with handoff.
4. Rerun #482 ALL jobs only when a credential with `actions:write` is available. The supplied PAT authenticated but returned 403; do not keep retrying or claim a rerun. Then #483, #484, #486 in order, requiring 5/5 and C8 spacing.
5. Keep licensing untouched. The 12 archived PDFs are not proof of executed agreements; gates 2.1/4.1 remain unchanged until actual executed vendor agreements/signed letterhead/paid API invoices are verified.
6. Preserve and separately reconcile the root filing loop. It is `LOCAL_UNVERIFIED` and collides with #482 and #483 migration numbers. Do not stage/push it with S0G or this handoff.
7. After merges and a real deploy, automate `/api/version` and route smoke checks; do not claim C6 completion from local tests. The founder's requested routes: `/`, `/stocks`, `/api/alerts`, `/bonds`, `/forex`, `/crypto`, `/commodities`, `/pulse`, and `/evidence-fixtures` (404 expected). Vercel is currently blocked; this sandbox's outbound access is limited, so production probes must run where that host is reachable.
8. Keep every owner action command-driven. No manual GitHub clicks, no manual copy/paste of code, no UI-only workflow steps. If a capability is missing, report the exact blocker and stop that action; continue unblocked verification.

## 9. Verification commands for the next chat

```bash
# In the clean detached worktree
cd /tmp/rishi-s0g-clean-apply
npm ci
./node_modules/.bin/tsc --noEmit
npm run lint:ratchet
./node_modules/.bin/vitest run test/s0g1.seedNulls.test.ts test/crypto.dominance.test.ts test/guruHeuristic.reference.test.ts test/gurusNullSemantics.test.ts
./node_modules/.bin/vitest run
npm run build
npm run verify:isr
npm run bundle:budget
npm run validate:encoding
git diff --check
git diff --stat origin/main...HEAD
git diff --name-only origin/main...HEAD | grep -Ei 'D4B|D3|licensing|filing|migration' || true
node scripts/ci/branchCheck.mjs --base origin/main fix/s0g-null-seed-numerics
```

For root owner filing work, use a separate isolated worktree and stage only that lane's files. Do not use the clean S0G worktree to validate or publish root filing changes. The root `git status -sb` is intentionally dirty; `git diff --cached --name-only` must be empty unless the next chat explicitly stages a single lane.

## 10. Publication and handoff discipline

- This handoff is a documentation-only artifact for the active `arena/bf40db32-rishi-terminal` branch. It must not be bundled into #486 or any S0G PR.
- The current branch's remote was `458f567` before publication. If a docs-only commit is published, it must be based on that remote tip in an isolated detached worktree, stage only this file, and push non-force to `arena/bf40db32-rishi-terminal` only. The exact publication SHA is available from `git log -1 -- docs/HANDOFF-ARENA-BF40-2026-12-23.md` and from the closing response; do not infer it.
- No merge, production deployment, licensing flip, or live filing/AI run is claimed by this handoff. The local filing loop is `LOCAL_UNVERIFIED`; clean S0G is independently verified but remains blocked on the actual #486 branch-name check and queue permissions.

# CONSTITUTION — Rishi Terminal (v4)

> **Agent pre-flight (required before your first edit):** print (a) your session tag
> (e.g. `[coder-1]`), (b) your claimed task token, (c) the open-PR / remote-branch
> collision check for that token, and (d) your target file list. (C11–C16.)

**Ratified 2026-10-05** from the founder's amendment proposal (12 amendments plus a
"keep as is" set, delivered in-session; the PR that carries this file is the record).
**C25–C30 amendment:** founder directive, 2026-12-23.
**C34–C42 amendment:** founder directive, 2026-12-25.
Supersedes v1 (Articles I–VI, rules 1–37). Nothing was weakened by the restructure:

- Every v1 rule keeps its original number in **Appendix A** — cross-references like
  "rule 24" still resolve.
- Every v1 Evidence line is preserved in the **Appendix B incident log** (B-01…B-46);
  rules now point at log entries instead of carrying them inline.
- The founder's keep-as-is set — fail-first tests, root-cause fixes, default-deny,
  never weakening a check, honesty and provenance — is carried unchanged in C1–C5.

**How to read this document**

- **Core (C1–C42, with C17 reserved)** — the rulebook. Re-read every session, before
  writing code and before opening a PR.
- **Appendix A** — the full rulebook (v1 rules 1–37, normative text preserved).
  Read on demand: before working in an area it governs (credentials → Article VI is
  mandatory reading first), before arguing a Core rule's edge case, before proposing
  a new rule.
- **Appendix B** — the incident log. Read it when tempted to bend a rule "just this
  once", and when adding a rule (an incident is the strongest justification a rule
  can carry).
- **Appendix C** — the PR template and evidence-economy rules.

Every rule is **Logic** (it follows from how systems fail) or **Evidence** (it
already failed in this repo and an auditor caught it). Rules with evidence were paid
for. Do not repeat the incident.

An independent auditor will clone the repo and re-run everything you claim. Assume
that, always.

---

## North Star — what every task serves

A market terminal where **every claim quotes its filing, every thesis has automated
tripwires, and every judgment is publicly scored against what happened next.**

- **Claim:** document URL, hash, publication date, exact quote and page, verified by
  code. Otherwise the UI says "Not found in filings".
- **Tripwire:** a user-confirmed condition, evaluated server-side on a schedule, that
  fires with the browser closed and is logged. Factual wording, never buy or sell.
- **Score:** permanent record (C22). Public performance claims wait for legal review
  (rule 31).

Until all three work end to end, no new AI surfaces, personas or asset classes
without a founder order. *Logic: more surface on unsourced data adds more to fix.*

## Core — read every session

**C1 — Verified truth only.** (rules 1–5)
Never state what you have not verified — this covers code comments, UI text, docs,
CI step names, commit messages, PR descriptions. Label data by what it is
(placeholder, illustrative, stale, live); missing data renders as `—`, never `0`,
`NaN`, or a plausible guess; never fabricate. If a task's premise is false, say so
with evidence. Say "I don't know" or `BLOCKED: <what I need>` — never stub success
to keep moving.

**C2 — Fail closed; the server is the authority.** (rules 6–10)
Missing secret, missing config, unparseable input: refuse (401/403/503), never fall
through to "allowed". The client is untrusted — the server decides identity, tier,
price, amount, prompt, quota; anything hidden only in the browser is public. Secrets
never enter the repo or the browser. Validate at every trust boundary
(registry-checked symbols, capped lengths and batch sizes, zod-parsed upstream
payloads). Errors: generic outward, detailed inward.

**C3 — Money and state changes are atomic, idempotent, retry-safe.** (rules 11–13)
One transaction, one winner; a failure midway must leave a state that a retry can
complete. Anything that spends money or quota needs auth, a persistent rate limit,
and an atomic counter — in-memory state on serverless is not state. Authorization
lives in the database too: RLS keyed to the real identity, tier columns
trigger-protected.

**C4 — Design integrity.** (rules 14–19)
One source of truth per concept, enforced mechanically, not by good intentions. Fix
the root cause, not the symptom. `null` is a real value — never coerced to 0. Delete
dead code. Render paths are deterministic (seed by IST calendar date for daily
variation). Text is UTF-8, no BOM, always.

**C5 — Verification is fail-first, and every gate must bite.** (rules 20–25)
Execute; do not assume. Write the test, watch it fail on the bug, fix, then watch it
pass — paste both raw outputs (command, exit code, output). Test the ugly paths
first: unauthenticated, forged, replayed, oversized, concurrent, missing env var,
upstream 500, empty and zero data. Never weaken a check to make it pass — if a gate
is wrong, fix the gate in its own PR with justification. Prove every new gate bites
(deliberate violation on a scratch branch, shown failing) before relying on it.

**C6 — Done = merged + deployed + live.** [amendment 2, 2026-10-05]
An item is done only when all three hold, each with evidence pasted in the PR:

- **Merged** — the commit is on `origin/main`.
- **Deployed** — `curl -s https://rishi-terminal.vercel.app/api/version | jq -r .sha`
  equals the latest deployment-relevant main SHA. Docs-only merges are skipped by the
  ignored-build-step by design; they do not redeploy and do not owe a deployment.
- **Live** — positive-control probes pass against the deployed site: the expected
  NEW content is present, not merely a defect string absent.
- Logic: "merged" was reported as done twice while production still served the
  pre-fix build (B-20, B-21).

**C7 — One item, one PR, one branch.** [amendments 4 + 8]
Before opening a PR, list open PRs and recent branches, and close anything
superseded in the same session (B-23). Always branch from `origin/main`, and assert
the branch name carries the task token before the first commit (`npm run
check:branch`) (B-25). Commit subjects carry the same token (`fix(TOKEN): …`). One
PR per item; small PRs.

**C8 — Deploy budget.** [amendment 3]
At most one production-relevant merge per hour; related PRs are stacked and land in
sequence. Docs-only merges are exempt (the ignored build step skips them). Before
merging, check remaining Vercel quota against the ledger in `docs/RELEASE.md`. When
quota is exhausted anyway, retry sporadically — the counter expires on
oldest-event age, not on a fixed clock (B-22, B-26).

**C9 — An optimization may not trade away a stated goal.** [amendment 5]
Every size/speed/budget gate gets a paired guard on what the optimization could
sacrifice: bundle budget ↔ first-byte content (B-24); ISR speed ↔ price freshness;
caching ↔ honest labels. When a legitimate optimization breaks a stated goal, the
goal is renegotiated with `FOUNDER DECISION NEEDED` — never silently re-anchored,
never fixed by weakening the check.

**C10 — Evidence discipline.** [amendments 6, 7, 9, 10, 11, 12]
- Every zero-count acceptance grep is paired with a **positive control** proving the
  surrounding content exists (B-18: a missing panel passes any absence check).
- Measure the **user-facing metric**: page TTFB p50/p95, cold + warm, over 10 pages
  (`scripts/measureTtfb.sh`) and Lighthouse LCP — a single API's p95 never stands in
  for the page (B-19).
- PRs use the fixed template — What / Why / Proof / Risk / Rollback, 15 lines max
  (Appendix C). One evidence file per round (`docs/evidence/roundN/`), not one per
  claim. Historical evidence files are never rewritten.
- **Tiered verification**: before every push run the fast gate (typecheck, lint +
  ratchet, tests for changed files); CI runs the full battery on every PR; hand-run
  the full battery only before reporting a round or merging.
- **Decision protocol**: escalate with a recommended default, keep working on
  unblocked items, and proceed with the default when the founder has not answered by
  the next session — if and only if the action is reversible and the decision is
  logged in the PR thread (B-26). Irreversible actions (data migrations, secret
  rotation, vendor selection) still wait.
- **English only**: code, comments, commits, PRs, docs, and replies to the founder.
- Scope discipline (fix what the task says, no drive-bys), read before you write
  (Next.js 16 docs — your memory of Next.js is out of date), leave the repo clean,
  docs are part of the change, and escalate what is not yours to decide — rules
  26–31 in Appendix A.

**C11 — Exclusive task leasing & single-owner branches.** [multi-agent amendments]
One task token = one owner agent = one branch = one PR. Before starting any task,
check all open PRs and remote branches for that task token and claim ownership in
the handoff/board before coding. Never push to, amend, rebase, force-push, or
cancel CI on another agent's branch unless the owner explicitly hands off or the
Founder/Auditor declares it stalled.

**C12 — Isolated worktrees & staged-file gate.** [multi-agent amendments]
Every agent session runs in its own isolated clone or `git worktree` — never share
a working directory or `node_modules`/lockfile state between tasks or agents.
Before every commit and push, run `git diff --cached --name-only` (and
`git diff --stat origin/main...HEAD`) and confirm every file belongs strictly to
the active task token: zero stray test files, zero accidental `package-lock.json`
leakage.

**C13 — Disjoint file scopes & single merge steward.** [multi-agent amendments]
Agents may work in parallel only when their target file sets are disjoint. If two
tasks touch the same hot file (e.g. `app/api/fundamentals/route.ts`,
`package.json`, `docs/PROVENANCE.md`, `lib/scoring/*`), serialize them — the second
waits until the first merges, then rebases onto `origin/main`. Only one designated
Merge Steward merges to `main`, enforcing C8 (max 1 production-relevant merge/hour)
and keeping `main` conflict-free.

**C14 — First-PR-wins duplicate resolution.** [multi-agent amendments]
If two agents accidentally open PRs for the same task token, the earliest opened PR
survives (unless Auditor/Founder rules otherwise). The second agent immediately
stops work on that item, closes its duplicate PR with a linking comment, and
deletes its duplicate branch — never race or counter-push.

**C15 — Agent session attribution & handoff protocol.** [multi-agent amendments]
Because agents may share the same GitHub PAT, every PR comment, review note, and
handoff log must begin with an explicit session tag (e.g. `[coder-1]`, `[coder-2]`,
`[auditor]`) so actions are traceable. Before ending or pausing a session, write one
structured handoff snapshot containing: `active branch`, `exact HEAD SHA`,
`last CI run ID + status`, `uncommitted/pending work`, `C8 next safe merge time
(UTC)`, and `next exact command`.

**C16 — Read-only audit boundary & stop-on-conflict.** [multi-agent amendments]
Auditing/verifying agents operate read-only on builders' branches (they run tests
in separate checkouts and comment raw evidence — never push fixes to a builder's
branch). Any unexpected workflow file, secret risk, billing block, unexplained
force-push, or cross-agent conflict triggers an immediate halt and
`FOUNDER DECISION NEEDED` escalation.

- Logic: shared-coordinate failures already hit this repo — duplicate PRs for one
  item (B-23) and work landed on the wrong branch (B-25). Exclusive leasing,
  isolated worktrees, disjoint scopes, and attributed handoffs make the next
  collision visible before it becomes a push.

*C17 is reserved for the duplicate-PR gate proposed in #464.*

**C18 — Test every data surface with its upstream down.** The test asserts an
explicit unavailable state, no numbers and no caching. Badges such as `LIVE` come
from the data's source and age, never from HTTP success. *Evidence: B-29.*

**C19 — A named formula is checked against an independent reference.** RSI, MACD,
ADX, CAGR and the like are tested on a fixed series against values not produced by
the code under test. Short history returns `null`. Multi-series inputs are filtered
by whole row. *Evidence: B-30.*

**C20 — Check the whole dataset and the whole response.** Cross-field invariants
(for example EPS against price and P/E) run over every record, not a sample. When a
judgement is suppressed, every field derived from it is suppressed, and the test
asserts the whole payload. *Evidence: B-31.*

**C21 — Reachable, or not built.** (extends C6) Before calling a feature done, name
its user path, its production caller and, if periodic, its scheduler, and prove one
end-to-end run. Code reached only by tests is reported as `NOT WIRED`.
*Evidence: B-32.*

**C22 — Scored judgments are append-only.** Verdicts and outcomes live in separate
insert-only tables, enforced by triggers and revoked `UPDATE`/`DELETE`/`TRUNCATE`
(the service role bypasses RLS). Writes ignore conflicts. Store the input values and
engine version. Keep losses and missing results, and compare like-for-like returns
(dividends included on both sides or neither). *Logic: an editable track record
proves nothing. Evidence: B-32.*

**C23 — A workflow is production code that holds secrets.** Never serialize the
`secrets` context or send it to an outside host. Never approve a run GitHub has held.
An unexpected workflow triggers C16. Sweeps for a malicious file search file
contents on every remote branch, not one filename on `main`. *Evidence: B-33.*

**C24 — State only current status, as pass or fail.** Every plan, handoff and report
names the `origin/main` SHA it checked and re-checks PR state before calling work
open or merged. Report progress as gates passed or failed, not self-assigned scores.
*Evidence: B-34.*

- **C25 — Unpushed Is Not Done:** No task, test pass, or fix may be reported as completed unless committed and pushed to a remote branch with a verifiable commit SHA and `git diff --stat`. Uncommitted local work must be labeled `LOCAL_UNVERIFIED`.
- **C26 — Single Live Decisions File:** All active founder orders, licensing confirmations (`founder-confirmed; letter pending archive` vs. `letterRef` archived), and legal scope live in one versioned file (`docs/FOUNDER_DECISIONS.md` + mirrored in `lib/licensing.ts`). Never assert a source is "blocked" or "approved" from memory without reading it at the start of the turn.
- **C27 — Collision-Free Ownership Across All Open PRs:** Before creating a branch or editing code, the agent must verify **all** open PRs (not just recent ones — e.g., `#443`) and active `arena/*` heads by task token **and** target file paths. If another PR or commit already implements the task, rebase/reuse it; never start a parallel duplicate.
- **C28 — Global Migration Number Reservation:** New SQL migrations must reserve the next number above `max(main, all open PRs)`, never just `max(main)`. Any PR adding a migration must declare `DEPLOY_ORDER: apply NNN before deploy` in its PR header.
- **C29 — Data-Provenance & License Isolation:** Never derive rankings, scores, or badges from `placeholder`/`seed` rows (e.g., seed `mktcap`). Never bundle an unlicensed source (e.g., `lib/scrapers/screener.ts`) inside a PR for a licensed or core-ledger feature — split it into a separate PR.
- **C30 — Verbatim Counts & Honest Comments:** Test and browser counts (e.g., `20/20`, `10/10`) must come verbatim from tool output or a committed artifact path — never rounded or recalled. Comments must describe actual runtime behavior (e.g., `ON CONFLICT DO NOTHING` / `ignoreDuplicates: true`, never *"not an upsert"* if calling `.upsert()`).

*Evidence (C25–C30): B-31–B-34 and the 2026-12-23 auditor findings: unpushed duplicate work, stale licensing assertions, overlapping migration 037s, seed-derived rankings, and non-verbatim counts/comments.*

Credentials are governed by Article VI (rules 32–37, Appendix A): two stores only
(local vault + HF mirror), rule-37 caches, tokens never in the repo. Read it before
any credential handling.

---

## Proof rules (C31–C33) — read with the Core

*C25–C30 are reserved for the amendment proposed in #470.*

**C31 — Verify against the evidence itself.** Text used to check a quote is extracted
by code from the hashed bytes, never supplied by a caller or a model. A quote starts
and ends on sentence boundaries, so a negation, qualifier or digit cannot be cut
away. *Logic: a matching hash says nothing about text that did not come from those
bytes. Evidence: B-35.*

**C32 — Attack every gate before trusting it.** A verifier, guard or permission check
ships with tests that try to make it say yes wrongly. For quotes: invented page text,
a dropped negation, a truncated number, a word fragment. For file guards: a renamed
file. *Evidence: B-33, B-35.*

**C33 — A pillar item closes on one real run, not on its parts.** A core, schema or
helper PR is labelled `PARTIAL` and the item stays open. It closes when the production
path has run end to end on a running host and the output is in the PR. A schedule on a
blocked host is not running. *Evidence: B-36.*

## Financial-data truth and production reliability (C34–C42) — part of the Core

**C34 — Dimensional and Instrument Identity Integrity.**
Every published financial observation and derived metric must remain bound to its
canonical instrument identity and measurement definition. That includes asset class,
instrument, venue, source symbol, value, currency, unit and scale, relevant contract
or maturity, measurement period, observation time and data status.

Commodity contracts, FX pairs, bonds, equities, indexes and crypto must not be treated
as interchangeable merely because their symbols or numeric values look similar.

A conversion must use an explicit, deterministic and tested conversion factor. A value
must never be displayed with another instrument's unit or currency. An issuer's equity
history must never be substituted for a bond's history. A yield must not be represented
as a bond price.

Missing or ambiguous identity or measurement metadata means `null` or `UNAVAILABLE`,
not an educated guess.

*Evidence: B-37–B-40.*

**C35 — Observation Provenance and Temporal Integrity.**
Every observation must distinguish the upstream observation time from the fetch time
and serve time.

`LIVE` requires a genuine upstream observation, a valid source identity and freshness
within a defined, asset-specific freshness budget. HTTP 200, a successful cache read,
or a recent fetch timestamp alone cannot establish liveness.

Freshness rules must account for the actual market calendar, trading session,
timezone, weekends, holidays and asset-class operating schedule. Static, reference,
seed, delayed, stale and unavailable values must retain distinct states.

Missing source timestamps cannot be silently replaced with the current time.

*Evidence: B-38, B-43, B-44.*

**C36 — Snapshot Coherence and Financial Arithmetic.**
Values used together in a calculation must belong to compatible observation snapshots,
measurement periods, units, currencies and constituent definitions.

A complete aggregate must not silently include only the available subset of its
constituents. Either require complete valid observations or explicitly disclose partial
coverage, including its numerator and denominator. A partial aggregate must never be
labelled a complete market total.

Enforce relevant mathematical invariants, including:

- An exhaustive positive constituent total cannot be below its largest positive
  constituent.
- Bid, ask, mid and spread must be arithmetically coherent.
- Absolute price change and percentage change are different fields and must never alias
  one another.
- Price, volume and market capitalisation used together must have compatible
  provenance and observation bases.

Missing inputs propagate to the dependent result as `null`; they must never be
substituted with stale seed data to manufacture a complete answer.

*Evidence: B-39, B-41, B-42.*

**C37 — Whole-Universe Financial Reconciliation.**
A change to an instrument mapper, market-data source, financial field, formula, scorer
or dataset must trigger deterministic validation over the entire affected universe, not
a handful of representative records.

The checks must cover relevant cross-field relationships, source mappings,
denominations, currency, periods, corporate actions, contract specifications,
instrument identity, maturity and derived metrics.

Each field must have a documented source and an appropriate, justified reconciliation
tolerance. Do not invent one generic tolerance for every financial measure.

An anomalous record must be quarantined and excluded from every affected calculation,
ranking and verdict until independently cleared. Labelling is a disclosure requirement,
not permission to calculate with bad data and not a substitute for exclusion. Record
the reconciliation evidence and the clearance decision; never silently clamp an
anomalous record, replace it with zero, or allow it to influence a ranking or verdict
while it awaits clearance.

Every new data-integrity gate must have a fail-first test and an explicit positive
control. Evidence must include the total population checked and the actual
failing-record count.

*Evidence: B-42; extension of C19 and C20.*

**C38 — Measured Production SLOs and Error Budgets.**
Every critical production journey and scheduled workflow must have documented
service-level indicators, service-level objectives, measurement windows, denominators,
owners and escalation actions.

At minimum, measure:

- Production availability and successful user journeys.
- User-facing latency, including p50, p95 and p99.
- Data freshness and coverage by asset class and source.
- Upstream errors, timeouts, rate limits and schema failures.
- Scheduled ingestion and alert execution, including missed runs.
- Cache freshness and the proportion of records actually refreshed.

Targets must be quantitatively defined from measured baselines and explicitly approved.
Do not invent SLA percentages, SLO targets or burn thresholds, or claim compliance
without instrumentation.

An approved error budget must be calculated over its approved measurement window from
the approved SLO, traffic or scheduled-run denominator and observed failures, by the
separation below. Monitor burn rate against that budget with actionable alerts
addressed to the named owner. When the approved budget is exhausted, or a defined
critical burn threshold is crossed, production release and related changes are
restricted until the budget recovers or the threshold clears under the approved
policy — an exhausted or rapidly burning budget is an operational stop signal, not a
dashboard curiosity. The only exception is an emergency change
under an attributed, documented authorization naming the authorizer,
scope, expiry and remediation; it must never be silent, retroactively
invented or self-approved by the change author.

Metrics must be separated by critical service, provider and asset class. A healthy
average must not conceal a failing financial-data category.

*Logic: a service cannot demonstrate reliability through unmeasured availability or
freshness.*

**C39 — Autonomous Production Monitoring.**
Every critical scheduled task must execute without an open browser, user session or
manual operator trigger.

Monitoring must detect failed or missed executions, data staleness, incomplete
coverage, abnormal upstream responses and broken production user journeys. Recovery
must use bounded, idempotent retry and appropriate backoff or circuit-breaking
behavior.

Critical monitoring and every critical scheduled workflow must additionally have an
independent heartbeat or watchdog, independent of the potentially failed process it
watches. The watchdog must detect missed executions — including expected heartbeats
that never arrive — and failure of the monitoring or alerting path itself, and must
alert through a path that does not depend solely on that failed process. A silent
watchdog, a heartbeat generated by the process it claims to verify, and a successful
manual run are each insufficient proof that monitoring is alive; the watchdog's own
liveness must be evidenced, and its failure must be treated as a monitoring failure,
not as a pass.

A legitimate market-closed or holiday no-op must be explicitly distinguishable from a
failed execution. A no-op must not be reported as a successful data refresh.

A manually triggered successful run cannot substitute for proof that the scheduled
production workflow works autonomously.

*Evidence: B-21, B-32, B-44.*

**C40 — Recovery and Disaster-Recovery Proof.**
Critical production systems must have documented recovery procedures and approved
numeric Recovery Time Objectives (RTO) and Recovery Point Objectives (RPO). The
approved values, the authority that approved them, the drill evidence and every
outstanding limitation must be recorded in the appropriate operational documentation;
this Constitution requires that such approved values exist and be evidenced, and it
does not invent them.

*As-of baseline, 2026-12-25 (inspected operational record; this amendment does not
imply these requirements are satisfied):*

- *PITR restore drill: `PENDING`, as recorded in `docs/ROADMAP-STATUS.md` (L5-05).*
- *Approved numeric RTO: `NOT ESTABLISHED` in the inspected operational record
  (`docs/RELEASE.md` records no approved numeric RTO value).*
- *Approved numeric RPO: `NOT ESTABLISHED` in the inspected operational record
  (`docs/RELEASE.md` records no approved numeric RPO value).*
- *Approving authority: `NOT RECORDED` in the inspected operational record.*
- *C40 recovery proof and C41 certification are `NOT SATISFIED` until the RTO/RPO
  values are approved, recorded with their approving authority, and the required
  drills pass. No target or approval is invented here.*

Demonstrate recovery through actual drills, not documentation alone. Test provider
outage, malformed or partial payloads, rate limiting, stale data, database
unavailability, missed schedules, failed deployments and backup restoration.

Restore drills must use an isolated environment. Staging must never be connected to
production merely to make a test pass.

Record the measured recovery time, data loss where applicable, recovery outcome and
any remaining limitations in that operational documentation, against the approved
RTO/RPO values and approval authority. A backup that has never been restored is not
demonstrated recoverability.

*Logic: availability without recoverability is incomplete production reliability.*

**C41 — Sustained Unattended Production Certification.**
Tests, green CI and a successful deployment do not independently establish production
readiness.

Before the product can receive final production-readiness certification, require at
least **30 consecutive calendar days** of observed unattended production operation.

Record the qualifying period's exact starting timestamp and deployed SHA before it
begins. The clock may start only after its prerequisites have passed: the exact SHA
is deployed, the approved SLOs and error budgets are instrumented, the required
recovery and restoration drills have been performed, and the starting state is
independently accepted as ready to qualify. A period that began before those
prerequisites passed does not count, however long any part of it ran.

The qualifying period must demonstrate:

- All critical scheduled workflows execute successfully or perform a correctly
  classified expected no-op.
- The approved production SLOs are met.
- Critical positive-control probes and user journeys pass.
- Market-open, market-closed and relevant asset-class schedules behave correctly.
- No unresolved P0 or P1 financial-integrity or production-reliability defects remain.
- Evidence is linked to the exact deployed SHA and immutable run artifacts.
- Required recovery and restoration drills have been performed.

A material P0/P1 defect or a qualifying SLO breach recorded during the period
invalidates the entire qualifying period; days already elapsed in a failed period do
not carry over. The failed period's evidence must be preserved — never erased,
rewritten or silently reset. Certification may be pursued only in a fresh 30-day
qualifying period that starts, with its own recorded starting timestamp and deployed
SHA, after the defect or breach has been remediated and independently accepted.
Do not restart or reset a qualifying window silently.

*Evidence: AUDIT-13 production-readiness snapshot, PR #499, §7–§8.*

**C42 — Required-Gate Status Honesty.**
Every required CI and release check must be reported separately as `PASS`, `FAIL`,
`BLOCKED` or `SKIPPED`.

A skipped, blocked, missing or unexecuted required check is never a pass. A cadence
gate failure must be distinguished from a code-test failure, but it still blocks the
required release evidence until the remaining checks execute successfully.

All required checks must apply to the exact candidate SHA. Lighthouse and Playwright
evidence must not be claimed when those jobs did not run.

*Evidence: B-45; extension of C5, C6, C10 and C24.*

## Appendix A — Full rulebook (v1 rules 1–37, numbering unchanged)

Normative text preserved from v1; each rule's Evidence line moved to Appendix B and
replaced by a pointer. Rules without a pointer rest on Logic alone.

### Article I — Truth

**1. Never state what you have not verified.** This covers code comments, UI text,
PR descriptions, docs, CI step names, commit messages. (Evidence: B-01, B-02, B-03.)

**2. Names must describe behavior.** A function, flag, config comment, or label that
says more than the code does is a lie. Rename it or make it true. (Logic.)

**3. Label data by what it is.** Placeholder, illustrative, stale, live: say which.
Never render seed data as live, never stamp today's date on old data. Missing data
renders as `—`, never `0`, `NaN`, or a plausible guess. (Evidence: B-04.)

**4. Never fabricate.** No `Math.random()`/`Math.sin()` producing market numbers, no
invented analysts, ratings, citations, patents, or backtests. If you cannot source
it, the value is `null` and the UI says so. (Evidence: B-05.)

**5. Say "I don't know" or `BLOCKED: <what I need>`.** Never stub success to keep
moving (no "demo mode returns verified: true"). (Logic.)

### Article II — Safety (fail closed, server is the authority)

**6. Default deny.** Missing secret, missing config, unparseable input: refuse
(401/403/503). Never fall through to "allowed".
- Logic: the failure you did not test is the one that runs in production.
- Evidence: B-06.

**7. The client is untrusted. The server decides** identity, tier, price, amount,
prompt, quota. Anything hidden only in the browser is public. (Evidence: B-07.)

**8. Secrets never enter the repo or the browser.** `NEXT_PUBLIC_*` is for values
safe to publish. `.env*` ignored (only `.env.example`, no BOM). "The token expired"
is luck, not a control. (Evidence: B-08.)

**9. Validate at every trust boundary.** Registry-check symbols, cap lengths and
batch sizes, parse upstream payloads with `zod`. No `any` on data that crosses a
boundary. (Logic.)

**10. Errors: generic outward, detailed inward.** Log detail server-side. Never echo
upstream `details`/`raw`, stack traces, or SQL errors to the client. (Logic.)

**11. Money and state changes are atomic, idempotent, and retry-safe.** One
transaction, one winner. A failure midway must leave a state that a retry can
complete.
- Logic: networks fail between any two statements.
- Evidence: B-09.

**12. Anything that spends money or quota needs auth, a persistent rate limit, and
an atomic counter.** In-memory state on serverless is not state. (Evidence: B-10.)

**13. Authorization lives in the database too.** Row-level security keyed to the
real identity, and columns like `tier` protected by trigger. Assume someone will
call the REST API directly with the anon key. (Logic.)

### Article III — Design

**14. One source of truth per concept.** One scoring engine, one tier model, one
ticker registry, one migrations folder, one metrics resolver. Enforce it
mechanically (`no-restricted-imports`, tests), not by good intentions.
(Evidence: B-11.)

**15. Fix the root cause, not the symptom.** If you are patching a display to hide a
bad value, find where the value is made. (Evidence: B-12.)

**16. `null` is a real value.** Degenerate inputs (zero revenue, empty arrays,
delisted tickers) return `null`/"insufficient data" and every consumer handles it.
Never coerce null to 0. (Logic.)

**17. Delete dead code.** Unused code with fabricated data is a loaded gun waiting
for the next import. (Evidence: B-13.)

**18. Render paths are deterministic.** No `Math.random()`, `Date.now()` or
locale-dependent formatting in SSR/render code. Seed by IST calendar date if you
need daily variation. (Logic.)

**19. Text is UTF-8, no BOM, always.** Edit source only with Node/TS or a UTF-8
editor. Never PowerShell `Set-Content`/`>`/`Out-File` on source files. Run
`npm run validate:encoding`. (Evidence: B-14.)

### Article IV — Verification

**20. Execute; do not assume.** Claims about behavior require running the code. "It
should work" is not evidence. (Logic.)

**21. A test must be able to fail.** Write the test, watch it fail on the bug, then
fix, then watch it pass. Paste both outputs. (Logic.)

**22. Test the ugly paths first:** unauthenticated, forged, replayed, oversized,
concurrent, missing env var, upstream 500, empty and zero data. Happy-path-only
suites missed every defect in this repo. (Evidence — general: B-06, B-09, B-10.)

**23. Never weaken a check to make it pass.** No rule downgrades, `eslint-disable`,
`@ts-ignore`, `skip`, `ignoreBuildErrors`, loosened thresholds, deleted tests. If a
gate is wrong, fix the gate in its own PR with justification. (Evidence: B-15.)

**24. Prove every gate bites.** After adding a check, introduce a deliberate
violation on a scratch branch and show CI fail. A gate that cannot fail is theater.
(Logic.)

**25. Paste raw output.** No summaries like "verified" or "all pass". Command, exit
code, output. (Logic.)

### Article V — Discipline

**26. Scope: fix what the task says.** No drive-by features, refactors, or
reformatting. One commit per task ID (`fix(R2): …`). Small PRs. (Logic; C7 adds the
branch-side rules.)

**27. Read before you write.** Read the existing module before creating another.
Grep for an existing helper. This is Next.js 16: read `node_modules/next/dist/docs/`
before touching routing, proxy/middleware, caching, or auth conventions. Your memory
of Next.js is out of date. (Logic.)

**28. If a task's premise is false, say so with evidence** and adjust. Do not
implement a fix for a problem you have not reproduced. (Logic.)

**29. Leave the repo clean.** No `.bak`, `.backup`, `*_test.html`, files named after
shell fragments. If you write an ignore pattern, test that it matches.
(Evidence: B-16.)

**30. Docs are part of the change.** Update `docs/DATA_SOURCES.md` and comments when
behavior changes. Mark superseded docs as superseded. (Logic.)

**31. Escalate what is not yours to decide:** what is paid vs free, legal/regulatory
exposure (SEBI research/advice rules), data licensing, choice of third-party
vendors. Write `FOUNDER DECISION NEEDED: <question>` and stop on that item.
(Logic; C10 adds: with a recommended default, and keep working on unblocked items.)

### Article VI — Credential provisioning

**32. Credentials live in two places, and only these.** The local vault
`download/rishi-credentials.txt` (chmod 600, outside the git repo) is the working
copy. The durable mirror is the **private** HuggingFace dataset repo
`prateekm1/rishi-terminal-credentials` (blob stored base64-obfuscated; restore
instructions in that repo's README). (Evidence: B-17.)

**33. Lookup order after any sandbox reset or missing-credential state:** (1) read
the local vault; (2) if absent, fetch `rishi-credentials.b64` from the HF mirror
with the HF token and decode it; (3) only if both fail, ask the founder. Do not
re-ask the founder for tokens that are already provisioned in either location.
(Logic.)

**34. Tokens never enter the repo.** No token values in git-tracked files, code,
logs, commit messages, or PR text; `git ls-files | grep -E "(^|/)\.env"` still shows
only `.env.example`. The HF mirror is the one sanctioned out-of-repo store. (Logic.)

**35. The HF token is the root secret.** Every other credential is recoverable from
the mirror, but the mirror is only reachable with the HF token. Treat its loss as
unrecoverable-from-infrastructure: report `BLOCKED: credentials unrecoverable` and
ask the founder. (Logic.)

**36. Founder policy (do not relitigate):** do not request rotation of provisioned
tokens; do not lecture about chat exposure. Remind the founder only when a token is
actually about to be used, saying which one and why. (Founder policy.)

**37. Operational caches are derived, never canonical.** Single-value credential
caches used by tooling live under `/home/z/my-project/.secrets/` (chmod 700 dir,
600 files, outside the git repo): `hf.token` (the root secret — bootstraps the rule
33 mirror fetch after a vault wipe) and `git-credentials` (git credential-store for
push/pull). Each holds exactly one credential, must be regenerable from the vault,
and never counts as a new store; the vault and HF mirror remain the only sources of
truth. *Logic: rule 33 step (2) is unexecutable after a sandbox reset unless the HF
token has a documented local home outside the wiped vault — otherwise every reset
ends in a founder interruption, against rule 36's spirit.* (Evidence: B-17.)

## Appendix B — Incident log

Read on demand. "v1" rows are the evidence lines carried in the v1 rule text
(pre-Round 10, undated there — recorded here without invented dates); "founder
audit 2026-10-05" rows come from the founder's amendment message, cross-checked
against repo evidence where a pointer exists. Historical entries are never
rewritten; supersede with a new entry.

| ID | When | Incident | Rule(s) | Source |
|---|---|---|---|---|
| B-01 | pre-R10 (v1) | `SEED_AS_OF` was set to the day of the refactor while the values were unchanged June placeholders | 1 | v1 rule 1 |
| B-02 | pre-R10 (v1) | CI step said "ratchet enforced" but ran no ratchet | 1, 25 | v1 rule 1 |
| B-03 | pre-R10 (v1) | An audit doc said "all ROE ≤ 100" (false) and "3 duplicates" (actually 43) | 1 | v1 rule 1 |
| B-04 | pre-R10 (v1) | Seed prices (RELIANCE 2500) shown as current; `NaN` scores in the screener | 3, 16 | v1 rule 3 |
| B-05 | pre-R10 (v1) | Fake P&L backtester, synthetic options chain, invented broker ratings with real names | 4 | v1 rule 4 |
| B-06 | pre-R10 (v1) | `CRON_SECRET` unset → ingest open to the world; payment verify returned `verified: true` when the secret was unset | 6 | v1 rule 6 |
| B-07 | pre-R10 (v1) | Paywall in `localStorage`; client-supplied `systemPrompt`; paid Rishi verdicts shipped to every visitor | 7 | v1 rule 7 |
| B-08 | pre-R10 (v1) | Two OIDC tokens committed in a public repo; a Finnhub key exposed via `NEXT_PUBLIC_` | 8 | v1 rule 8 |
| B-09 | pre-R10 (v1) | Transaction marked `paid` before the tier update; every retry saw "already paid" and never granted access | 11 | v1 rule 11 |
| B-10 | pre-R10 (v1) | Read-then-write chat quota (parallel requests beat it); per-IP `Map` limiter | 12 | v1 rule 12 |
| B-11 | pre-R10 (v1) | Two scorers correlated 0.62 (368 of 985 stocks differed by ≥25 points); two tier systems; two migration folders drifted | 14 | v1 rule 14 |
| B-12 | pre-R10 (v1) | NaN masked at display while two scorers still returned NaN; a "duplicates fix" removed 3 of 43 | 15 | v1 rule 15 |
| B-13 | pre-R10 (v1) | Dead modules with fabricated data, zero importers each: `generateAnalystRecs`, `lib/backtest`, `ROTATING_SHORTS`, `AnalystRecommendations` | 17 | v1 rule 17 |
| B-14 | pre-R10 (v1) | 44 mojibake lines (`â€”` shown to users); 7 BOM files including `.env.example` | 19 | v1 rule 19 |
| B-15 | pre-R10 (v1) | `no-explicit-any` downgraded from error to warning to reach "0 errors" (431 warnings remained) | 23 | v1 rule 23 |
| B-16 | pre-R10 (v1) | `*.bak.*` ignore pattern did not match `.bak-2026…` | 29 | v1 rule 29 |
| B-17 | 2026-10-01 | Sandbox reset wiped the local vault and blocked a push; recovery only avoided a founder round-trip because the tokens happened to be re-sent in chat | 32, 33, 37 | v1 rules 32/37; worklog |
| B-18 | Round 12 | Y4 acceptance grep `Promoter Hold0.0%` passed because the whole panel was missing — a zero count without a positive control proves nothing | C6, C10 | founder audit 2026-10-05 |
| B-19 | Round 11 | "114 ms warm p95" reported as page speed was the single-symbol price API, not the page | C10 | founder audit 2026-10-05 |
| B-20 | Rounds 13–14 | The "Connecting…" homepage fix was reported while production was still pre-fix | C6 | founder audit 2026-10-05 |
| B-21 | Round 12 | The quotes warmer was documented as working but had never run (remediated Round 14 A4: forced dispatch + verification, `docs/evidence/round14/a4-warmer-run.md`) | C6 | founder audit; repo evidence |
| B-22 | 2026-10-03/04 | The 100/day Vercel cap locked production three times; 10 of 12 merges in one six-hour stretch never deployed | C8 | founder audit; `docs/RELEASE.md` ledger, `docs/evidence/round14/rate-limit-catchup.md` |
| B-23 | Rounds 9–13 | #123 and #124 opened for the same item; #83 conflicted with #84 and #86; #32 left open for days | C7 | founder audit 2026-10-05 |
| B-24 | Round 14 | Hitting the 200 kB bundle budget moved metrics, peers and commentary out of the server HTML (first-byte regression; fixed in A1, PR #140) | C9 | founder audit; `docs/evidence/round14/a1-*` |
| B-25 | pre-R9 (v2/N9) | V2 and N9 each landed on the wrong branch and had to be rescued | C7 | founder audit 2026-10-05 |
| B-26 | 2026-10-03/04 | `CRON_SECRET` rotation and the live migration stalled waiting on the founder; deploy-counter lesson: retry sporadically — resets on oldest-event expiry, not a fixed clock | C10 | founder audit; `docs/evidence/round12/y2-cron-secret-recovery.md`, `docs/evidence/commit-o/deploy-blocker-and-closure-runbook.md` |
| B-27 | Rounds 9–14 | The commit-scope registry added a push-blocking step and constant per-task registry maintenance; retired in favor of the branch-name check (founder amendment 10 — a sanctioned gate replacement, not a weakening-by-stealth) | C7 | founder audit; `scripts/ci/commit-scope-registry.json` (retired) |
| B-28 | 2026-10-11 | The founder **reversed P0-5 for asset-side guru cards on reference data** (FD-23, words verbatim: "Crypto cards score and category back on reference data."): the round-47 gate had withheld the crypto and commodity guru scores entirely ("No Verdict — Seed Data"); they return as a labelled heuristic-reference output (score + P0-6 category, verdict content withheld, `Heuristic reference — static reference inputs, not a verdict` + source/attribution/as-of on every card). The closed dataQuality vocabulary is unchanged — "reference" is a separate output type, not a data-quality class. Stock verdicts stay gated on seed data; the stock-side P0-5 rule is untouched. | C1, C5, C10 | founder order 11 Oct 2026; FD-23 in `docs/ROADMAP.md`; `test/guruHeuristic.reference.test.ts` |
| B-29 | 2026-12-23 | The fundamentals route invented quarterly and shareholding history when the scrape failed (public holding −15.3% for TCS) and the charts badged it `LIVE`, with 2,535 tests passing; C1 and rule 4 already forbade it (fixed, F001) | C18 | auditor clone + local run at `afa40d9` |
| B-30 | 2026-12-23 | MACD signal used an SMA (−0.047 against +0.014 by EMA), "ADX" was unsmoothed DX, RSI skipped Wilder smoothing, and OHLC arrays were filtered separately (fixed, F004/F005) | C19 | auditor reference script and code read at `afa40d9` |
| B-31 | 2026-12-23 | 809 of 828 seed records with the four fields had price/PE differing from np/sh by more than 1.5×; `topBull`/`topBear` were still emitted after consensus was suppressed (open at `eaf0e54`) | C20 | auditor data sweep and local run |
| B-32 | 2026-12-23 | At `eaf0e54`: the server alert evaluator had tests but no UI caller and no scheduler in the repo, `/alerts` used browser storage, no code emitted `GUIDANCE`/`FILING` events, the invalidator set was empty, and the verdict ledger used upserts | C21, C22 | auditor code read |
| B-33 | 2026-11-24 to 2026-12-23 | A workflow that sends all secrets to an outside host was pushed straight to `main`; GitHub held its runs and none was seen to execute. Removed from `main` (SEC1), still on `fix/audit-remediation-2026-12`; the added guard matches the filename only | C23 | commit `665fb6c`, public Actions pages, branch sweep |
| B-34 | 2026-12-23 | Plans handed to the coder asked to finish #449 and later to merge #450 after each had already merged | C24 | auditor check against `origin/main` |
| B-35 | 2026-12-24 | At `1cedbbe` the filing verifier (not yet wired) returned `verified` for invented page text under a real file hash, a quote with its negation cut off, `5%` cut from `15%`, and `profitable` cut from `unprofitable`; its tests passed | C31, C32 | auditor probe calling `verifyQuote` |
| B-36 | 2026-12-24 | At `1cedbbe` the verdict ledger had merged with no code writing `verdict_outcomes`, and the filing verifier had no production caller; the Vercel status on #465 read "Account is blocked" while open #476 schedules the alert evaluator in `vercel.json` | C33 | auditor code search and commit status |
| B-37 | 2026-12-25 (AUDIT-13 at `cb393e1`) | Cotton cents/lb interpreted as dollars/lb, exactly 100× unit-conversion magnitude error (68 cents/lb = $0.68/lb served as $68/lb). Production observation at `cb393e1`; correction proposed in #497 (not merged or deployed by this entry) | C34 | [#497](https://github.com/prateekm1007/rishi-terminal/pull/497); AUDIT-13 in [#499](https://github.com/prateekm1007/rishi-terminal/pull/499), baseline `cb393e10201733475510b1d5cde8d2cd00a90fb3` |
| B-38 | 2026-12-25 (AUDIT-13 at `cb393e1`) | Commodity instrument/unit and MCX currency mismatches, plus misleading 52-week range positioning; a live COMEX quote in $/lb was displayed with an LME $/ton label and MCX values received incorrect dollar labels. Correction proposed in #493 (not merged or deployed by this entry) | C34, C35 | [#493](https://github.com/prateekm1007/rishi-terminal/pull/493); AUDIT-13 in [#499](https://github.com/prateekm1007/rishi-terminal/pull/499), baseline `cb393e10201733475510b1d5cde8d2cd00a90fb3` |
| B-39 | 2026-12-25 (AUDIT-13 at `cb393e1`) | Stale pre-redenomination crypto moving average (SKY 200-day average from its pre-redenomination identity) and a partial market-cap total below BTC's own cap from partial market-cap aggregation. Correction proposed in #494 (not merged or deployed by this entry) | C34, C35, C36 | [#494](https://github.com/prateekm1007/rishi-terminal/pull/494); AUDIT-13 in [#499](https://github.com/prateekm1007/rishi-terminal/pull/499), baseline `cb393e10201733475510b1d5cde8d2cd00a90fb3` |
| B-40 | 2026-12-25 (AUDIT-13 at `cb393e1`) | Bond issuer-equity history used as the bond chart and static yield represented as a live price (a bond's history was mapped to its issuer's equity ticker). Correction proposed in #495 (not merged or deployed by this entry) | C34 | [#495](https://github.com/prateekm1007/rishi-terminal/pull/495); AUDIT-13 in [#499](https://github.com/prateekm1007/rishi-terminal/pull/499), baseline `cb393e10201733475510b1d5cde8d2cd00a90fb3` |
| B-41 | 2026-12-25 (AUDIT-13 at `cb393e1`) | Absolute change and percentage change incorrectly aliased (a percentage change was passed through as an absolute price change). Correction proposed in #490 (not merged or deployed by this entry) | C36 | [#490](https://github.com/prateekm1007/rishi-terminal/pull/490); AUDIT-13 in [#499](https://github.com/prateekm1007/rishi-terminal/pull/499), baseline `cb393e10201733475510b1d5cde8d2cd00a90fb3` |
| B-42 | 2026-12-25 (AUDIT-13 at `cb393e1`) | Whole-universe equity reconciliation: 809/828 tested records had P/E inconsistencies exceeding 50%; market-cap-to-price-times-shares ratios ranged from 0.002 to 5; no corresponding cross-field invariant test existed at that baseline. Historical measurement at `cb393e1`, not a measurement of any later deployed version; no repair is recorded as merged or deployed by this entry | C36, C37 | AUDIT-13 in [#499](https://github.com/prateekm1007/rishi-terminal/pull/499), baseline `cb393e10201733475510b1d5cde8d2cd00a90fb3`; see also B-31 |
| B-43 | 2026-12-25 (AUDIT-13 at `cb393e1`) | Forex bid/ask precision rendered distinct values identically; stale static forwards were shown beside live spot; four US bond records had directionally inconsistent price/yield relationships | C35, C36 | AUDIT-13 in [#499](https://github.com/prateekm1007/rishi-terminal/pull/499), baseline `cb393e10201733475510b1d5cde8d2cd00a90fb3` |
| B-44 | 2026-12-25 (AUDIT-13 at `cb393e1`) | Health treated a legitimate market-holiday no-op as stale ingestion because freshness used wall-clock thresholds rather than market-calendar awareness | C35, C39 | AUDIT-13 in [#499](https://github.com/prateekm1007/rishi-terminal/pull/499), baseline `cb393e10201733475510b1d5cde8d2cd00a90fb3` |
| B-45 | 2026-12-25 (AUDIT-13/PRR at `cb393e1`) | Required browser and Lighthouse jobs were skipped after preceding failures or blocks; those runs did not constitute a complete CI acceptance pass. A skipped job is not evidence of a successful test | C42 | AUDIT-13 in [#499](https://github.com/prateekm1007/rishi-terminal/pull/499) and PRR in [#496](https://github.com/prateekm1007/rishi-terminal/pull/496), baseline `cb393e10201733475510b1d5cde8d2cd00a90fb3` |
| B-46 | 2026-12-25 (AUDIT-13 at `cb393e1`) | The production-readiness audit did not establish a 30-day unattended production acceptance artifact. Recorded as missing certification evidence, not as proof of an outage | C41 | AUDIT-13 in [#499](https://github.com/prateekm1007/rishi-terminal/pull/499), §7–§8; PRR in [#496](https://github.com/prateekm1007/rishi-terminal/pull/496), baseline `cb393e10201733475510b1d5cde8d2cd00a90fb3` |

## Appendix C — PR template and evidence economy

Every PR description uses the fixed template (`.github/pull_request_template.md`),
15 lines max across the five sections:

```
## What
## Why
## Proof
## Risk
## Rollback
```

- **What** — the change, one to three lines.
- **Why** — the task ID, the defect, or the amendment that justifies it.
- **Proof** — raw command output (command, exit code, output) for the acceptance
  commands, including the positive control (C10) and fail-first evidence for new
  gates (C5).
- **Risk** — what could break, and the paired guard that covers it (C9).
- **Rollback** — the exact command or the revert range.

Evidence economy: one evidence file per round (`docs/evidence/roundN/<topic>.md`),
not one per claim — PR descriptions carry pointers, not payloads. "Proof" lines
that name a production state must come from the deployed site, not the local
machine, whenever the claim is about production (C6).

---

## Checklists

### Before you code

- [ ] Agent pre-flight printed: session tag, claimed task token, open-PR /
      remote-branch collision check result, target file list (C11, C15).
- [ ] I re-read the task and its acceptance commands.
- [ ] I grepped for existing code that already does this.
- [ ] I read the relevant Next.js 16 docs if the task touches framework conventions.
- [ ] I know which Core rules and Appendix rules this task can violate.
- [ ] I know what the negative-path test looks like before I write the fix.
- [ ] For data: I have the upstream-down test (C18) and any reference values or
      dataset invariant (C19, C20).
- [ ] For features: I can name the user path, production caller and scheduler (C21).
- [ ] I branched from `origin/main` and the branch name carries the task token
      (`npm run check:branch`).

### Before changing financial data

- [ ] Confirm canonical instrument identity, venue, quote currency, unit and scale.
- [ ] Confirm provider symbol, observation timestamp, fetch timestamp and status.
- [ ] Confirm measurement period, contract, expiry or maturity where applicable.
- [ ] Identify all dependent calculations and consumers.
- [ ] Define independent references and whole-universe invariants.
- [ ] Define the expected null/unavailable behavior before implementing the change.

### Before declaring financial-data acceptance

- [ ] Run full-universe field and cross-field reconciliation.
- [ ] Test unit, denomination, currency and instrument-identity failures.
- [ ] Test mixed snapshots, partial data and stale inputs.
- [ ] Prove arithmetic invariants and nullable propagation.
- [ ] Capture raw fail-first and passing outputs with exact denominators.

### Before production-readiness certification

- [ ] Verify exact deployed SHA.
- [ ] Verify all required CI jobs actually ran.
- [ ] Verify production SLOs and error budgets.
- [ ] Verify unattended schedules and alerting.
- [ ] Complete the 30-day qualifying run.
- [ ] Confirm its recorded start timestamp and deployed SHA, that its prerequisites
      passed before it started, and that any invalidating P0/P1 defect or qualifying
      SLO breach started a fresh period while preserving the failed period's evidence.
- [ ] Complete backup restoration and recovery drills.
- [ ] Independently inspect the immutable evidence.

### Tier 1 — fast gate, before every push

- [ ] `npx tsc --noEmit` exit 0
- [ ] `npx eslint .` 0 errors, warning count not above the ratchet baseline, no rule
      downgraded
- [ ] Tests for the files I changed pass; new tests fail without the fix
- [ ] Diff contains no secrets, no new `any`, no `Math.random()`, no hardcoded
      market numbers, no `NEXT_PUBLIC_*` secrets
- [ ] Commit subjects carry the task token; the branch still carries it
- [ ] `git diff --cached --name-only` and `git diff --stat origin/main...HEAD`
      show only files belonging to the active task token (C12)

### Tier 2 — full battery (CI runs it on every PR; hand-run before reporting or merging)

- [ ] `npx vitest run` all pass
- [ ] `npm run validate:encoding`, `npx tsx scripts/validateStocks.ts`,
      `npx tsx scripts/scoreParity.ts`
- [ ] `npm run build` (plus the ISR manifest gate and the bundle budget)
- [ ] `git ls-files | grep -E "(^|/)\.env"` shows only `.env.example`
- [ ] No claim in code, UI, docs, or PR text that I did not verify
- [ ] Raw command output pasted in the PR description (What / Why / Proof / Risk /
      Rollback)

### Stop and report when

- A required service, secret, or credential is unavailable → `BLOCKED`.
- The task requires a product, legal, or pricing decision →
  `FOUNDER DECISION NEEDED` with a recommended default; keep working on unblocked
  items (C10).
- You find a security or data-integrity defect outside your task → report it; do
  not silently fix it in the same commit.
- Two rules in this document conflict → follow the one that protects users and
  money, and say so.

## Amending this document

Amendments are proposed by the coder or the founder and take effect with the
founder's approval recorded in the PR thread (the 2026-10-05 round was delivered by
the founder in-session; the PR carrying this file is the record). Every new rule
needs a **Logic** or **Evidence** line — an incident-log entry is the strongest
justification a rule can carry. Never remove or weaken a rule to get a PR through;
gate replacements (e.g. B-27, the commit-scope registry → branch-name check) need
the founder's explicit authorization and are recorded in the incident log.



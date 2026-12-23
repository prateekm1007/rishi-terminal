import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const rules = [
  '- **C25 — Unpushed Is Not Done:** No task, test pass, or fix may be reported as completed unless committed and pushed to a remote branch with a verifiable commit SHA and `git diff --stat`. Uncommitted local work must be labeled `LOCAL_UNVERIFIED`.',
  '- **C26 — Single Live Decisions File:** All active founder orders, licensing confirmations (`founder-confirmed; letter pending archive` vs. `letterRef` archived), and legal scope live in one versioned file (`docs/FOUNDER_DECISIONS.md` + mirrored in `lib/licensing.ts`). Never assert a source is "blocked" or "approved" from memory without reading it at the start of the turn.',
  '- **C27 — Collision-Free Ownership Across All Open PRs:** Before creating a branch or editing code, the agent must verify **all** open PRs (not just recent ones — e.g., `#443`) and active `arena/*` heads by task token **and** target file paths. If another PR or commit already implements the task, rebase/reuse it; never start a parallel duplicate.',
  '- **C28 — Global Migration Number Reservation:** New SQL migrations must reserve the next number above `max(main, all open PRs)`, never just `max(main)`. Any PR adding a migration must declare `DEPLOY_ORDER: apply NNN before deploy` in its PR header.',
  '- **C29 — Data-Provenance & License Isolation:** Never derive rankings, scores, or badges from `placeholder`/`seed` rows (e.g., seed `mktcap`). Never bundle an unlicensed source (e.g., `lib/scrapers/screener.ts`) inside a PR for a licensed or core-ledger feature — split it into a separate PR.',
  '- **C30 — Verbatim Counts & Honest Comments:** Test and browser counts (e.g., `20/20`, `10/10`) must come verbatim from tool output or a committed artifact path — never rounded or recalled. Comments must describe actual runtime behavior (e.g., `ON CONFLICT DO NOTHING` / `ignoreDuplicates: true`, never *"not an upsert"* if calling `.upsert()`).',
];

const agentBlock = `## Mandatory Pre-Flight (Execute Before Any Edit)
1. \`git fetch --all --prune\` and read \`CONSTITUTION.md\`, \`docs/FOUNDER_DECISIONS.md\`, and the latest handoff file.
2. Print \`origin/main\` SHA, your current branch name, and whether your session is restricted to one branch.
3. Capability probe: check whether your token can \`actions:write\` (rerun CI) and push new branches. If not, classify blocked actions immediately as \`OWNER_ACTION\` with the exact URL/command — do not burn a turn retrying 403s.
4. Full collision sweep: list ALL open PRs (titles + changed files + migration numbers) and check remote \`arena/*\` tips for existing commits matching your task token. If a matching commit/PR exists, stop and reuse/cherry-pick it — do NOT rebuild.
5. Check licensing status in \`lib/licensing.ts\` + \`docs/FOUNDER_DECISIONS.md\`. Note \`founder-confirmed; letter pending archive\` verbatim where applicable (C1).
6. For multi-part tasks, spawn subagents in isolated \`git worktree\`s with disjoint file scopes (\`npm ci\` per worktree) and assign one Merge Steward.

## Mandatory Closing Report (<= 20 Lines, Zero Fluff)
- Branch + exact pushed HEAD SHA + \`git diff --stat\` (or explicitly state \`LOCAL_UNVERIFIED\`).
- Separate **GitHub Actions status** (pass/fail per job) from **Vercel deploy status** (\`402\` blocked ≠ code failure).
- List any **migration deploy order** (\`037 -> 038 -> 039\`).
- List **exact \`OWNER_ACTION\` blockers** (URL or single CLI command), separated from code status.
- Never repeat/echo credentials or raw tokens.`;

function text(path: string) { return readFileSync(path, 'utf8'); }

describe('C25–C30 governance amendments', () => {
  it('keeps all six invariants verbatim and exactly once', () => {
    const constitution = text('CONSTITUTION.md');
    for (const rule of rules) expect(constitution.split(rule), rule).toHaveLength(2);
  });

  it('puts the mandatory agent protocol at the very top, verbatim', () => {
    expect(text('AGENT.md').startsWith(agentBlock)).toBe(true);
  });

  it('mirrors the confirmed filing and index scopes without inventing archived letters', async () => {
    const decisions = text('docs/FOUNDER_DECISIONS.md');
    const licensing = await import('@/lib/licensing');
    expect(decisions).toContain('founder-confirmed; letter pending archive');
    expect(decisions).toContain('NSE/BSE filings and shareholding');
    expect(decisions).toContain('Nifty 50 constituents');
    expect(decisions).toContain('Nifty 500 TRI');
    expect(decisions).toContain('NLSIU Bangalore');
    expect(decisions).toContain('D4A reuse');
    expect(text('lib/licensing.ts')).toContain('founder-confirmed; letter pending archive');
    expect(text('lib/licensing.ts')).toContain('NLSIU Bangalore');
    expect(Reflect.get(licensing, 'FILINGS_DATA_PERMISSION')).toMatchObject({ record: 'founder-confirmed; letter pending archive', exchanges: ['NSE', 'BSE'], covers: ['company filings', 'shareholding data'], letterRef: null });
    expect(Reflect.get(licensing, 'NSE_INDICES_PERMISSION')).toMatchObject({ record: 'founder-confirmed; letter pending archive', covers: ['Nifty 50 constituents', 'Nifty 500 TRI'], letterRef: null });
  });
});

/**
 * C7B (D4B-BSE follow-up, CI gate bug) — the branchCheck CI step must
 * pass the PR's actual base branch, or a STACKED PR fails branch
 * hygiene for the base PR's commit.
 *
 * The incident (first stacked PR in repo history, #472 stacked on #471,
 * CI run 51485592237): the CI step runs
 *   node scripts/ci/branchCheck.mjs "${{ github.head_ref }}"
 * with NO --base, so branchCheck resolves its audited range against the
 * DEFAULT base — the merge-base with origin/main. For a stacked branch
 * (forked from another PR's head, not from main) that merge-base is
 * BELOW the base PR's commits, so the audited range contains both PRs'
 * commits and the gate fails with "multiple task tokens in one branch:
 * D4B-BSE, D4A" plus "branch does not carry commit token 'D4A'" — a
 * false violation: the D4A commit belongs to PR #471, which carries its
 * own branchCheck run; the stacked PR's own commits carry exactly one
 * token (D4B-BSE).
 *
 * The gate's own documentation says stacked PRs are legitimate:
 * CONSTITUTION C8 ("related PRs are stacked and land in sequence") and
 * branchCheck.mjs's own rule-4 comment ("a legitimately stacked PR
 * merged ahead of this one moves main without making this branch
 * wrong"). The gate already HAS the mechanism — the documented `--base
 * <ref>` flag (used by the D4A PR's own hand-run proof) — the CI wiring
 * simply never passes it.
 *
 * THE FIX IS NOT A WEAKENING (rule 23 — never weaken a check to make it
 * pass; C23):
 *   - For every PR with base=main (all 470+ PRs in this repo's history),
 *     `github.base_ref` = "main" and the gate's DEFAULT range is the
 *     merge-base with origin/main — the fork point — which is exactly
 *     what `--base origin/main` resolves to. Identical audit.
 *   - For a stacked PR, `--base "origin/${{ github.base_ref }}"` audits
 *     exactly the commits THIS PR carries; the base PR's commits stay
 *     audited by the base PR's own CI run. One token per PR still holds
 *     — the actual C7 invariant. The false multi-token failure
 *     disappears; every real violation (a drive-by commit with a second
 *     token ON THIS PR) still fails identically, because such a commit
 *     is in THIS PR's range whatever the base is.
 *   - The push event (branches: [main]) is unaffected: the step is
 *     pull_request-only.
 *
 * Rule 21/24 (fail-first + prove the gate bites): this pin was watched
 * RED against the pre-fix ci.yml (missing --base) and GREEN after; the
 * positive control below proves branchCheck on a REAL stacked pair
 * passes with the base flag and still fails on a same-PR drive-by
 * commit (the gate still bites for the reason C7 exists — B-23).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const REPO = path.resolve(__dirname, "..");

/** Scratch git repo proving both directions on a real stacked pair. */
const SCRATCH = path.join(REPO, "..", "c7b-scratch-repo");
/** Bare remote so `git fetch origin main` resolves EXACTLY like CI. */
const SCRATCH_REMOTE = path.join(REPO, "..", "c7b-scratch-remote.git");

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8", cwd });
}

/**
 * Run branchCheck capturing stdout + exit code — the gate exits 1 on a
 * violation, so expected-FAIL runs cannot use execFileSync (it throws).
 */
function runBranchCheck(cwd: string, ...args: string[]): { out: string; status: number } {
  const r = spawnSync(process.execPath, [path.join(REPO, "scripts/ci/branchCheck.mjs"), ...args], {
    encoding: "utf8",
    cwd,
  });
  return { out: `${r.stdout}${r.stderr}`, status: r.status ?? -1 };
}

/** Build the stacked pair: main <- D4A (base PR) <- D4B-BSE (stacked PR),
 *  with a bare `origin` whose `main` is the fork point — the exact
 *  topology of #471/#472 at CI run 51485592237. */
function buildStackedPair(withDriveBy: boolean): void {
  rmSync(SCRATCH, { recursive: true, force: true });
  rmSync(SCRATCH_REMOTE, { recursive: true, force: true });
  execFileSync("git", ["init", "--quiet", "--bare", SCRATCH_REMOTE], { encoding: "utf8" });
  mkdirSync(SCRATCH, { recursive: true });
  git(SCRATCH, "init", "--quiet", "-b", "main");
  git(SCRATCH, "config", "user.email", "test@example.invalid");
  git(SCRATCH, "config", "user.name", "C7B Test");
  write(SCRATCH, "f.txt", "base\n");
  git(SCRATCH, "add", ".");
  git(SCRATCH, "commit", "--quiet", "-m", "init");
  git(SCRATCH, "remote", "add", "origin", SCRATCH_REMOTE);
  git(SCRATCH, "push", "--quiet", "origin", "main");
  // The base PR's branch + commit (token D4A).
  git(SCRATCH, "checkout", "--quiet", "-b", "feat/d4a-base");
  write(SCRATCH, "d4a.txt", "d4a\n");
  git(SCRATCH, "add", ".");
  git(SCRATCH, "commit", "--quiet", "-m", "feat(D4A): base PR commit");
  git(SCRATCH, "push", "--quiet", "origin", "feat/d4a-base");
  // The stacked PR's branch + commit (token D4B-BSE).
  git(SCRATCH, "checkout", "--quiet", "-b", "feat/d4b-bse-stacked");
  write(SCRATCH, "d4b.txt", "d4b\n");
  git(SCRATCH, "add", ".");
  git(SCRATCH, "commit", "--quiet", "-m", "feat(D4B-BSE): stacked PR commit");
  if (withDriveBy) {
    // THE VIOLATION: a second-token commit ON THE STACKED PR.
    write(SCRATCH, "driveby.txt", "drive-by\n");
    git(SCRATCH, "add", ".");
    git(SCRATCH, "commit", "--quiet", "-m", "fix(X9): drive-by commit that must fail the gate");
  }
}

function write(cwd: string, rel: string, content: string): void {
  mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
  writeFileSync(path.join(cwd, rel), content);
}

afterAll(() => {
  rmSync(SCRATCH, { recursive: true, force: true });
  rmSync(SCRATCH_REMOTE, { recursive: true, force: true });
});

describe("C7B — the branchCheck CI step passes the PR's actual base (stacked PRs)", () => {
  it("ci.yml invokes branchCheck with --base origin/<base_ref> on pull_request", () => {
    const ci = readFileSync(path.join(REPO, ".github/workflows/ci.yml"), "utf8");
    // The step must pass BOTH the head ref and the PR's actual base —
    // pinned as a regex so whitespace changes cannot silently drop the
    // flag (B-16's lesson: a pattern that does not match the drift).
    const pin =
      /run: node scripts\/ci\/branchCheck\.mjs --base "origin\/\$\{\{ github\.base_ref \}\}" "\$\{\{ github\.head_ref \}\}"/;
    expect(pin.test(ci), "the branchCheck step must audit the PR's own range: --base origin/<base_ref> <head_ref>").toBe(true);
  });

  it("positive control — a real stacked pair: with the base flag the gate PASSES; the old default-base invocation FAILS", () => {
    buildStackedPair(false);

    // The OLD invocation (no --base; default merge-base with main):
    // audits BOTH commits → must FAIL with the multi-token error — this
    // is the exact false failure seen on CI run 51485592237.
    const oldRun = runBranchCheck(SCRATCH, "feat/d4b-bse-stacked");
    expect(oldRun.status).toBe(1);
    expect(oldRun.out).toContain("FAIL (feat/d4b-bse-stacked)");
    expect(oldRun.out).toContain("multiple task tokens");

    // The FIXED invocation (--base origin/<base_ref>): audits ONLY the
    // stacked commit → must PASS with the single real token.
    const fixedRun = runBranchCheck(
      SCRATCH,
      "--base",
      "origin/feat/d4a-base",
      "feat/d4b-bse-stacked",
    );
    expect(fixedRun.status).toBe(0);
    expect(fixedRun.out).toContain("PASS (feat/d4b-bse-stacked)");
    expect(fixedRun.out).toContain("1 token(s) [D4B-BSE], 1 commit(s) audited against");
    // The base branch's own audit still sees ITS token (CI passes the
    // base ref; a plain main-based PR's --base origin/main is the same
    // range the default merge-base produced). CI audits a branch with
    // HEAD ON that branch (actions/checkout), so check it out first —
    // branchCheck's range is base..HEAD, and HEAD must be the audited
    // branch's tip.
    git(SCRATCH, "checkout", "--quiet", "feat/d4a-base");
    const baseRun = runBranchCheck(SCRATCH, "--base", "origin/main", "feat/d4a-base");
    expect(baseRun.status).toBe(0);
    expect(baseRun.out).toContain("[D4A]");
  });

  it("the gate still bites — a second-token drive-by commit on the STACKED PR fails even with --base", () => {
    // C5 rule 24: the fix must not turn the gate into theater. A
    // drive-by commit (the B-23 violation C7 exists for) is in THIS
    // PR's range regardless of the base, and must still FAIL.
    buildStackedPair(true);
    const run = runBranchCheck(
      SCRATCH,
      "--base",
      "origin/feat/d4a-base",
      "feat/d4b-bse-stacked",
    );
    expect(run.status).toBe(1);
    expect(run.out).toContain("FAIL (feat/d4b-bse-stacked)");
    // Token order is the Set's iteration order — assert both tokens
    // present on the multi-token line, not a fixed order.
    expect(run.out).toMatch(/multiple task tokens in one branch: (D4B-BSE, X9|X9, D4B-BSE)/);
  });
});

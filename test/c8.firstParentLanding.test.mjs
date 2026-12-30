/**
 * C8 — the cadence gate must see EVERY landing on main's first-parent line,
 * not only two-parent merge commits.
 *
 * Audit 2026-12-30: PR #667 reached main as a one-parent squash commit and
 * `git log --merges` never listed it, so the gate treated the previous
 * merge as the last production landing and would have allowed a second
 * production merge inside the hour. This suite builds a REAL throwaway git
 * repository shaped like main (base → squash landing → docs-only landing →
 * two-parent merge) and reads it through the same `mergeHistory` the gate
 * uses, so the proof is against git's actual behaviour, not a fixture that
 * mirrors the code.
 *
 * Rule 24 (prove the gate bites): the first test is the deliberate
 * violation — a production landing 30 minutes after another production
 * landing — and it is exercised on a one-parent commit.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { evaluateCadence, evaluatePrMerge, isProductionRelevant, mergeHistory } from "../scripts/ci/deployCadence.mjs";

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 30, 6, 0, 0); // 2026-12-30T06:00Z

let dir;
let previousCwd;
function git(...args) {
  return execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}
function commitAt(file, content, message, when, { noVerify = true } = {}) {
  mkdirSync(join(dir, file, ".."), { recursive: true });
  writeFileSync(join(dir, file), content);
  git("add", "-A");
  const date = new Date(when).toISOString();
  const env = { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
  // execFileSync with env for the dates (git reads them from the environment)
  execFileSync("git", ["commit", ...(noVerify ? ["--no-verify"] : []), "-m", message], { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"] });
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "c8-first-parent-"));
  // deployCadence.mjs shells out to git in the process cwd — point the
  // process at the throwaway repository so the module reads THAT history.
  previousCwd = process.cwd();
  process.chdir(dir);
  git("init", "-q", "-b", "main");
  git("config", "user.email", "c8@test.local");
  git("config", "user.name", "c8-fixture");
  // 06:00Z — base landing (production file)
  commitAt("lib/base.ts", "export const base = 1;\n", "base", T0);
  // 06:30Z — a ONE-PARENT squash landing touching production code: the #667 shape
  commitAt("lib/phase.ts", "export const phase = 2;\n", "feat(v81-phase2): squashed landing (#667)", T0 + 30 * MIN);
  // 06:31Z — a docs-only landing (deploy-exempt)
  commitAt("docs/evidence/x.md", "# evidence\n", "docs: evidence", T0 + 31 * MIN);
  // 07:00Z — an ordinary two-parent merge commit touching production code
  git("checkout", "-q", "-b", "feature");
  commitAt("app/page.tsx", "export default () => null;\n", "feat: on a branch", T0 + 50 * MIN);
  git("checkout", "-q", "main");
  // 07:00Z — a two-parent merge commit. `--no-commit` then an explicit
  // `commit` with pinned dates keeps the merge commit's timestamp
  // deterministic (git merge itself stamps "now" for the committer).
  git("merge", "--no-ff", "--no-commit", "-q", "feature");
  const mergeDate = new Date(T0 + 60 * MIN).toISOString();
  execFileSync("git", ["commit", "-q", "--no-verify", "-m", "Merge pull request #fixture from feature"], {
    cwd: dir,
    env: { ...process.env, GIT_AUTHOR_DATE: mergeDate, GIT_COMMITTER_DATE: mergeDate },
    stdio: ["ignore", "pipe", "pipe"],
  });
});

afterAll(() => {
  process.chdir(previousCwd);
  rmSync(dir, { recursive: true, force: true });
});

describe("C8 — mergeHistory sees squash and direct landings, not only merge commits", () => {
  it("lists all four first-parent landings, newest first", () => {
    const history = mergeHistory("main");
    expect(history.map((h) => h.subject.split(" ")[0])).toEqual([
      "Merge", "docs:", "feat(v81-phase2):", "base",
    ]);
  });

  it("FAIL-FIRST: the #667-shaped one-parent squash landing is in the history and is production-relevant", () => {
    const squash = mergeHistory("main").find((h) => h.subject.includes("#667"));
    expect(squash).toBeDefined(); // undefined under the old `--merges` filter
    expect(git("cat-file", "-p", squash.sha).split("\n").filter((l) => l.startsWith("parent "))).toHaveLength(1);
    expect(isProductionRelevant(squash.sha)).toBe(true);
  });

  it("CONTROL: the docs-only one-parent landing is present but NOT production-relevant", () => {
    const docs = mergeHistory("main").find((h) => h.subject.startsWith("docs:"));
    expect(docs).toBeDefined();
    expect(isProductionRelevant(docs.sha)).toBe(false);
  });

  it("CONTROL: the ordinary two-parent merge is present and is production-relevant", () => {
    const merge = mergeHistory("main").find((h) => h.subject.startsWith("Merge"));
    expect(merge).toBeDefined();
    expect(git("cat-file", "-p", merge.sha).split("\n").filter((l) => l.startsWith("parent "))).toHaveLength(2);
    expect(isProductionRelevant(merge.sha)).toBe(true);
  });

  it("BITES: a production landing 30 min after another production landing fails the cadence (both one-parent)", () => {
    const history = mergeHistory("main").map((h) => ({ ...h, relevant: isProductionRelevant(h.sha) }));
    const verdict = evaluateCadence(history, T0 + 61 * MIN);
    // 06:00 base → 06:30 squash = 30 min: the newest relevant pair the gate judges
    expect(verdict.ok).toBe(false);
    expect(verdict.message).toContain("C8 allows at most one per 60 min");
  });
});

describe("C8 — the PR-time gate rejects a production PR inside the 60-minute window", () => {
  it("FAILS when the last production landing was 30 min ago (#667 at 06:30Z, PR at 07:00Z)", () => {
    const last = { sha: "ce863c31", ts: T0 + 30 * MIN, relevant: true, subject: "feat(v81-phase2) (#667)" };
    const verdict = evaluatePrMerge({ lastRelevantTs: last.ts, prRelevant: true, now: T0 + 60 * MIN });
    expect(verdict.ok).toBe(false);
    expect(verdict.message).toContain("earliest safe merge 2026-12-30T07:30:00.000Z");
  });

  it("PASSES once the window has elapsed, and a docs-only PR owes no pacing", () => {
    const last = { sha: "ce863c31", ts: T0 + 30 * MIN, relevant: true };
    expect(evaluatePrMerge({ lastRelevantTs: last.ts, prRelevant: true, now: T0 + 90 * MIN }).ok).toBe(true);
    expect(evaluatePrMerge({ lastRelevantTs: last.ts, prRelevant: false, now: T0 + 31 * MIN }).ok).toBe(true);
  });
});

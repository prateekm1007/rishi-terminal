/**
 * C17 — no two OPEN PRs may share the same task token (auditor order
 * 2026-12-23; enforces C11/C14: one token = one owner = one PR,
 * first-PR-wins).
 *
 * The decision logic is the exported pure function findTokenCollisions
 * (scripts/ci/duplicatePRGate.mjs, the deployCadence pattern) — the rule
 * is unit-gated without network and without ever creating real duplicate
 * PRs. The first case is the deliberate violation (Rule 24 / C5: prove
 * the gate bites — the fixture FAIL output it produces is recorded in the
 * PR body's Proof section).
 *
 * Token extraction is pinned against branchCheck.mjs's SUBJECT_RE
 * behavior on five REAL PR titles from this repo's merge history
 * (origin/main, `git log --merges`), plus the same regex's documented
 * rejects.
 */
import { describe, expect, it } from "vitest";
import {
  TOKEN_RE,
  extractToken,
  findTokenCollisions,
} from "../scripts/ci/duplicatePRGate.mjs";

describe("C17 — findTokenCollisions (the pure decision function)", () => {
  it("BITES: two open PRs with the same token → collision found (first-PR-wins reads off the head)", () => {
    const { collisions, untokened } = findTokenCollisions([
      { number: 460, title: "fix(F004): correct RSI/MACD/ADX to standard methods" },
      { number: 461, title: "fix(F004): retrigger CI — the RSI fix rebased" },
    ]);
    expect(collisions).toHaveLength(1);
    expect(collisions[0].token).toBe("F004");
    expect(collisions[0].prs.map((p: { number: number }) => p.number)).toEqual([460, 461]);
    expect(untokened).toHaveLength(0);
  });

  it("PASSES: same token but one PR closed → no collision (a closed PR owns nothing, C14 already resolved it)", () => {
    const { collisions } = findTokenCollisions([
      { number: 460, title: "fix(F004): correct RSI/MACD/ADX to standard methods", state: "open" },
      { number: 459, title: "fix(F004): abandoned first attempt", state: "closed" },
    ]);
    expect(collisions).toHaveLength(0);
  });

  it("PASSES: unrelated tokens → no collision", () => {
    const { collisions } = findTokenCollisions([
      { number: 460, title: "fix(F004): correct RSI/MACD/ADX to standard methods" },
      { number: 461, title: "fix(F005): whole-row OHLC filter" },
      { number: 462, title: "docs(C11): multi-agent coordination amendments" },
    ]);
    expect(collisions).toHaveLength(0);
  });

  it("PASSES: a title without a token is ignored as a collision source, reported as untokened (C7 governs title format)", () => {
    const { collisions, untokened } = findTokenCollisions([
      { number: 460, title: "Update dependencies" },
      { number: 461, title: "Update dependencies again" },
    ]);
    expect(collisions).toHaveLength(0);
    expect(untokened.map((p: { number: number }) => p.number)).toEqual([460, 461]);
  });

  it("normalizes like branchCheck: F004 vs f004 (and C-11 vs C11) is ONE token", () => {
    const { collisions } = findTokenCollisions([
      { number: 460, title: "fix(F004): correct RSI/MACD/ADX" },
      { number: 461, title: "fix(f004): the same task, lowercased" },
    ]);
    expect(collisions).toHaveLength(1);
    expect(collisions[0].prs).toHaveLength(2);
  });
});

describe("C17 — extractToken matches branchCheck's SUBJECT_RE on real PR titles", () => {
  // Five real titles from this repo's merged PR history (origin/main,
  // `git log --merges --format='%s %b'`): the merge body's first line is
  // the PR title GitHub recorded.
  const REAL_TITLES: ReadonlyArray<{ title: string; token: string }> = [
    { title: "chore(F003): upgrade next to 16.5.3 and clear production vulnerabilities", token: "F003" },
    { title: "docs(C11): multi-agent coordination amendments", token: "C11" },
    { title: "fix(SEC1): remove exfil workflow zzz_ci.yml and guard its return", token: "SEC1" },
    { title: "feat(TODAY-VERDICTS): the full Today panel — real verdicts on live fundamentals", token: "TODAY-VERDICTS" },
    { title: "fix(FD22-AWAITING): the awaiting state SHOWS 'Top Buy Signals' and 'Short Radar'", token: "FD22-AWAITING" },
  ];

  it("extracts the token from all five real titles", () => {
    for (const { title, token } of REAL_TITLES) {
      expect(extractToken(title)).toBe(token);
    }
  });

  it("TOKEN_RE is byte-identical in grammar to branchCheck's SUBJECT_RE", () => {
    // The C7 subject grammar, copied verbatim from branchCheck.mjs. If
    // branchCheck ever changes, this pin fails and forces the gates to
    // move together (one token definition, two gates).
    const SUBJECT_RE = /^([a-z]+)\(([A-Za-z0-9][A-Za-z0-9._-]*)\):\s*(\S.*)$/i;
    for (const { title, token } of REAL_TITLES) {
      expect(SUBJECT_RE.test(title)).toBe(true);
      expect(TOKEN_RE.test(title)).toBe(true);
      expect(SUBJECT_RE.exec(title)?.[2]).toBe(token);
    }
    // Documented rejects (branchCheck's own grammar): lowercase-only
    // tokens are fine, but no type word, no colon, or an empty subject
    // must not parse.
    for (const bad of ["F004: no type word", "fix(F004) no colon", "fix(F004): "]) {
      expect(TOKEN_RE.test(bad)).toBe(false);
      expect(extractToken(bad)).toBeNull();
    }
  });
});

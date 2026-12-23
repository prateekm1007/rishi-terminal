#!/usr/bin/env node
/**
 * Fail-first proof driver for the C17 gate (Rule 24 / C5 — prove the gate
 * bites BEFORE trusting its pass). In-memory fixture only: no real PRs
 * are created, no network is touched. Prints the exact output the gate
 * emits for a duplicate-token fixture (reusing the gate's own pure
 * decision function and print style), so the recorded lines are the
 * gate's lines, not a description of them.
 *
 * Usage: node scripts/ci/c17-fail-first-proof.mjs
 */
import { findTokenCollisions } from "./duplicatePRGate.mjs";

// The fixture: two OPEN PRs sharing token F004 (the B-25/B-23 shape C11
// exists for — a second agent claimed an already-leased task), one
// unrelated token, one untokened title (must be reported, not collided).
const fixture = [
  { number: 460, title: "fix(F004): correct RSI/MACD/ADX to standard methods", state: "open" },
  { number: 461, title: "fix(F004): the same task taken by a second agent", state: "open" },
  { number: 462, title: "docs(E501): roll PROVENANCE snapshot", state: "open" },
  { number: 463, title: "Update dependencies", state: "open" },
];

const verdict = findTokenCollisions(fixture);

// The gate's FAIL branch, byte-for-byte (duplicatePRGate.mjs main()).
if (verdict.collisions.length > 0) {
  console.error(
    `duplicate-pr-gate: FAIL — token(s) owned by 2+ open PRs (C17 → C11/C14: one token, one owner, one open PR; first-PR-wins)`
  );
  for (const c of verdict.collisions) {
    console.error(`  ✗ token '${c.token}' claimed by ${c.prs.length} open PRs:`);
    for (const pr of c.prs) {
      console.error(`      #${pr.number}  ${pr.title}`);
    }
  }
  process.exitCode = 1;
} else {
  console.error("fixture unexpectedly clean — the proof driver did not bite");
  process.exitCode = 2;
}

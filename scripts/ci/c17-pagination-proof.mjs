#!/usr/bin/env node
/**
 * Pagination leg of the C17 fail-first proof (Rule 24): exercises the
 * gate's Link-header pagination and the page-cap refusal WITHOUT network
 * by stubbing globalThis.fetch. Pure driver — no real PRs, no API calls.
 *
 * Legs:
 *   A. 250 open PRs across 3 pages, 2 sharing token F004 → the gate's
 *      decision function finds the collision exactly as live mode would.
 *   B. a 4th page exists (301+ open PRs) → fetchOpenPRs refuses (C2).
 *      Verified via the compiled logic path: run the real script with
 *      fetch stubbed in a subprocess and capture exit code + message.
 *
 * Usage: node scripts/ci/c17-pagination-proof.mjs
 */
import { findTokenCollisions } from "./duplicatePRGate.mjs";
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// ── Leg A: 250 PRs, 3 pages, a duplicate pair buried on pages 1 and 3 ──
const pages = [[], [], []];
for (let i = 1; i <= 250; i++) {
  const page = Math.floor((i - 1) / 100); // 100 per page
  const title =
    i === 7
      ? "fix(F004): correct RSI/MACD/ADX to standard methods" // page 1
      : i === 237
        ? "fix(F004): second agent took the same task" // page 3
        : `chore(T${String(i).padStart(3, "0")}): unrelated task ${i}`;
  pages[page].push({ number: 400 + i, title, state: "open" });
}
const verdict = findTokenCollisions(pages.flat());
console.log(
  `leg A: 250 open PRs (3 pages) → ${verdict.collisions.length} collision(s)`,
);
for (const c of verdict.collisions) {
  console.log(`  ✗ token '${c.token}' claimed by ${c.prs.length} open PRs:`);
  for (const pr of c.prs) console.log(`      #${pr.number}  ${pr.title}`);
}
if (
  verdict.collisions.length !== 1 ||
  verdict.collisions[0].token !== "F004" ||
  verdict.collisions[0].prs.length !== 2
) {
  console.error("leg A FAILED: expected exactly the F004 pair to collide");
  process.exit(1);
}

// ── Leg B: 301+ open PRs → the page cap must refuse (subprocess, real
// script, fetch stubbed to serve 100-PR pages with a forever-next Link) ──
// The stub rewrites process.argv[1] to the gate's path BEFORE importing
// it, so the gate's isMain check fires and main() actually runs.
const stub = `
const gatePath = process.env.GATE_PATH;
globalThis.fetch = async () => {
  const n = Number(globalThis.__page ?? 1);
  globalThis.__page = n + 1;
  return {
    ok: true,
    status: 200,
    json: async () => Array.from({ length: 100 }, (_, i) => ({
      number: n * 100 + i,
      title: "chore(T" + (n * 100 + i) + "): filler",
      state: "open",
    })),
    headers: {
      get: (h) =>
        h.toLowerCase() === "link"
          ? '<https://api.github.com/repos/prateekm1007/rishi-terminal/pulls?state=open&per_page=100&page=' + (n + 1) + '>; rel="next", <https://api.github.com/repos/prateekm1007/rishi-terminal/pulls?state=open&per_page=100&page=1>; rel="first"'
          : null,
    },
  };
};
process.argv[1] = gatePath;
await import(gatePath);
`;
const dir = mkdtempSync(join(tmpdir(), "c17-pag-"));
const stubPath = join(dir, "stub.mjs");
writeFileSync(stubPath, stub);
const gatePath = new URL("./duplicatePRGate.mjs", import.meta.url).pathname;
try {
  execFileSync(process.execPath, [stubPath], {
    env: { ...process.env, GITHUB_TOKEN: "stub-token", GATE_PATH: gatePath, NO_COLOR: "1" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  console.error("leg B FAILED: the gate PASSED a 300+ page stream — cap did not bite");
  process.exit(1);
} catch (err) {
  // expected: exit 1 with the page-cap refusal
  const out = (err.stdout ?? "") + (err.stderr ?? "");
  const lines = out.trim().split("\n");
  console.log(`leg B: 4th page offered → exit ${err.status}, message:`);
  for (const l of lines) console.log(`  ${l}`);
  if (err.status !== 1 || !/page cap 3 reached/.test(out)) {
    console.error("leg B FAILED: wrong exit code or message");
    process.exit(1);
  }
}
console.log("pagination proof: PASS (both legs bite)");

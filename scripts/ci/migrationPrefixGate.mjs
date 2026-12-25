#!/usr/bin/env node
// scripts/ci/migrationPrefixGate.mjs — CI-MIG (auditor finding #5,
// 2026-12-24): every migration file carries a UNIQUE numeric prefix.
//
// Why: lib/db/migrations/ holds TWO files numbered 030
// (030_observation_state_log.sql, 030_quotes_warm_minute_pin.sql). The
// apply order for that pair is therefore decided by alphabetical luck, not
// by intent, and any reader that sorts by filename inherits the ambiguity.
// docs/RELEASE.md makes migrations append-only, so the two legacy files are
// NOT renamed (renaming an applied migration is itself the violation, and
// would also collide with the queued 039/040 work) — they are FROZEN here
// instead, and the gate refuses any NEW duplicate.
//
// The frozen record is exact: the two filenames below, nothing else, no
// wildcards. If a founder-approved decision ever changes them, the constant
// is updated in the same PR that records the decision — the gate fails until
// then, on purpose (rule 23: a check that can be widened silently is not a
// check).
//
// Scope: uniqueness of prefixes. Contiguity and C28's "reserve above
// max(main, open PRs)" stay human/auditor checks — CI cannot see open PRs'
// migration numbers, and a gate that guesses would fail closed for the wrong
// reason.
//
// Usage:
//   npm run check:migrations
//   node scripts/ci/migrationPrefixGate.mjs [--dir lib/db/migrations]
//
// Exit codes: 0 = PASS, 1 = FAIL (duplicate prefix), 2 = usage/IO error.

import { readdirSync } from "node:fs";
import path from "node:path";

/** The only prefix that may legitimately repeat — frozen legacy state.
 *  Exact filenames; see the header. */
export const FROZEN_DUPLICATE_PREFIXES = Object.freeze({
  "030": Object.freeze([
    "030_observation_state_log.sql",
    "030_quotes_warm_minute_pin.sql",
  ]),
});

/** Pure: the problems in a list of migration filenames.
 *
 *  Returns `[{ kind, prefix?, files, message }]` — empty means clean.
 *  Kinds:
 *    duplicate-prefix   — two+ files share a prefix outside the frozen record
 *    frozen-drift       — a frozen prefix no longer matches its exact pair
 *    malformed-name     — a .sql file that does not start NNN_
 *
 *  Nothing here touches the disk, so the rule is unit-testable and can be
 *  attacked with synthetic input (C32). */
export function findPrefixProblems(filenames, frozen = FROZEN_DUPLICATE_PREFIXES) {
  const problems = [];
  const byPrefix = new Map();
  const malformed = [];

  for (const name of [...filenames].sort()) {
    const m = /^(\d{3})_[A-Za-z0-9][A-Za-z0-9._-]*\.sql$/.exec(name);
    if (!m) {
      malformed.push(name);
      continue;
    }
    const prefix = m[1];
    if (!byPrefix.has(prefix)) byPrefix.set(prefix, []);
    byPrefix.get(prefix).push(name);
  }

  if (malformed.length > 0) {
    problems.push({
      kind: "malformed-name",
      files: malformed,
      message:
        `migration file(s) do not follow NNN_name.sql: ${malformed.join(", ")} — ` +
        `the numeric prefix is how apply order is decided`,
    });
  }

  for (const [prefix, files] of [...byPrefix.entries()].sort()) {
    const frozenPair = frozen[prefix];

    if (files.length === 1) {
      if (frozenPair) {
        problems.push({
          kind: "frozen-drift",
          prefix,
          files,
          message:
            `frozen prefix ${prefix} expected exactly ${frozenPair.length} files ` +
            `(${frozenPair.join(", ")}), found ${files.join(", ")} — if a rename was ` +
            `approved, update FROZEN_DUPLICATE_PREFIXES in the same PR that records it`,
        });
      }
      continue;
    }

    if (!frozenPair) {
      problems.push({
        kind: "duplicate-prefix",
        prefix,
        files,
        message:
          `prefix ${prefix} is used by ${files.length} files (${files.join(", ")}) — ` +
          `one number, one migration; reserve the next number above max(main, open PRs) (C28)`,
      });
      continue;
    }

    const frozenSet = new Set(frozenPair);
    const extra = files.filter((f) => !frozenSet.has(f));
    const missing = frozenPair.filter((f) => !files.includes(f));
    if (extra.length > 0 || missing.length > 0) {
      problems.push({
        kind: "frozen-drift",
        prefix,
        files,
        message:
          `frozen prefix ${prefix} drifted (extra: ${extra.join(", ") || "none"}; ` +
          `missing: ${missing.join(", ") || "none"}) — the frozen record is exact`,
      });
    }
  }

  return problems;
}

function main() {
  const argv = process.argv.slice(2);
  let dir = "lib/db/migrations";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--dir") dir = argv[++i] ?? dir;
    else {
      console.error(`migration-prefix: unknown argument '${argv[i]}'`);
      process.exit(2);
    }
  }

  let entries;
  try {
    entries = readdirSync(dir);
  } catch (e) {
    console.error(`migration-prefix: cannot read ${dir} (${e.code || e.message})`);
    process.exit(2);
  }

  const files = entries.filter((n) => n.endsWith(".sql"));
  if (files.length === 0) {
    // Fail closed: an empty migrations folder is a broken checkout, not a pass.
    console.error(`migration-prefix: FAIL — no .sql migrations found in ${dir}`);
    process.exit(1);
  }

  const problems = findPrefixProblems(files);
  if (problems.length > 0) {
    console.error(`migration-prefix: FAIL (${files.length} migrations in ${dir})`);
    for (const p of problems) console.error(`  ✗ ${p.message}`);
    process.exit(1);
  }

  const frozen = Object.keys(FROZEN_DUPLICATE_PREFIXES).join(", ") || "none";
  console.log(
    `migration-prefix: PASS — ${files.length} migrations, every prefix unique ` +
      `(frozen legacy duplicate: ${frozen})`,
  );
  process.exit(0);
}

// Only run when invoked as a script (the pure function stays importable).
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main();
}

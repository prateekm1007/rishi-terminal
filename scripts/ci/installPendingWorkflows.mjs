#!/usr/bin/env node
// scripts/ci/installPendingWorkflows.mjs — the workflows this audit authored,
// staged where a non-owner can carry them.
//
// Why this exists (2026-12-27): the audit's items 1 and 2 are *schedules* and
// *gates*, and both live in `.github/workflows/`. The Agent's GitHub App cannot
// push that directory — `refusing to allow a GitHub App to create or update
// workflow … without workflows permission` — so the files were authored, left
// byte-exact in `docs/pending-workflows/`, and are installed here by whoever
// holds `workflows: write` (a founder action, tracked with the other owner
// gates).
//
// Staging them in a docs directory rather than quietly dropping them is the
// whole point: the work is reviewable, the YAML is lint-checked like any other
// workflow, and the tethered test (`test/refreshLoop.test.ts`) reads THESE
// copies — so the intent cannot rot while it waits, and the moment the live
// file is installed the two must agree.
//
// Usage:
//   node scripts/ci/installPendingWorkflows.mjs --check   # report drift, exit 1 if any
//   node scripts/ci/installPendingWorkflows.mjs --apply   # copy pending → live
//
// The check is safe in CI today (it only reads). The apply is the owner step.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

import { lintWorkflow } from "./workflowLint.mjs";

const PENDING_DIR = join("docs", "pending-workflows");
const LIVE_DIR = join(".github", "workflows");

function pendingFiles() {
  if (!existsSync(PENDING_DIR)) return [];
  return readdirSync(PENDING_DIR)
    .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
    .sort();
}

function main(argv) {
  const mode = argv[0] === "--apply" ? "apply" : argv[0] === "--check" ? "check" : null;
  if (!mode) {
    console.error("installPendingWorkflows: usage: [--check|--apply]");
    return 2;
  }

  const files = pendingFiles();
  if (files.length === 0) {
    console.log("installPendingWorkflows: nothing staged");
    return 0;
  }

  // A staged workflow is still a workflow: it must parse and pass the same
  // shape gate as the live directory, or the owner is being handed a broken
  // file and the blame lands on whoever installed it.
  const lintErrors = [];
  for (const f of files) {
    const res = lintWorkflow(readFileSync(join(PENDING_DIR, f), "utf8"), relative(process.cwd(), join(PENDING_DIR, f)));
    lintErrors.push(...res.errors);
  }
  if (lintErrors.length > 0) {
    for (const e of lintErrors) console.error(`workflow-lint: ${e}`);
    console.error(`installPendingWorkflows: FAIL — ${lintErrors.length} problem(s) in the staged copies`);
    return 1;
  }

  let drift = 0;
  for (const f of files) {
    const livePath = join(LIVE_DIR, f);
    const pendingText = readFileSync(join(PENDING_DIR, f), "utf8");
    const liveText = existsSync(livePath) ? readFileSync(livePath, "utf8") : null;
    if (liveText === pendingText) {
      console.log(`  ${f.padEnd(26)} installed (identical)`);
      continue;
    }
    if (liveText === null) {
      console.log(`  ${f.padEnd(26)} NOT INSTALLED`);
    } else {
      console.log(`  ${f.padEnd(26)} INSTALLED BUT DIFFERENT from the staged copy`);
    }
    drift += 1;
    if (mode === "apply") {
      mkdirSync(LIVE_DIR, { recursive: true });
      copyFileSync(join(PENDING_DIR, f), livePath);
      console.log(`  ${f.padEnd(26)} applied`);
    }
  }

  if (mode === "apply") {
    console.log("installPendingWorkflows: applied — commit these changes with the `workflows: write` token");
    return 0;
  }

  if (drift > 0) {
    console.log(`installPendingWorkflows: ${drift} staged workflow(s) awaiting an owner with \`workflows: write\``);
    return 1;
  }
  console.log("installPendingWorkflows: PASS — every staged workflow is installed and identical");
  return 0;
}

const invokedDirectly = process.argv[1] !== undefined && process.argv[1].endsWith("installPendingWorkflows.mjs");
if (invokedDirectly) process.exit(main(process.argv.slice(2)));

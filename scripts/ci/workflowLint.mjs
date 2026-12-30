#!/usr/bin/env node
// scripts/ci/workflowLint.mjs — the gate that would have caught quotes-warm.
//
// The defect (found 2026-12-27, ops audit): `.github/workflows/quotes-warm.yml`
// had a step fragment sitting between `on:` and `concurrency:` — a step list
// with no `jobs:` parent. GitHub cannot parse it, so EVERY scheduled run
// failed within seconds, and the failure was invisible in review because the
// file still looked like a workflow (`name:`, `on:`, `jobs:` all present).
// The warmer had not been warming the quote cache, which is the difference
// between the quote panel showing today's price and showing a stale one.
// (The repair itself landed in #557, 2026-12-27T07:48:54Z; see
// docs/OPS_QUOTES_WARM_REPAIR.md. This gate is what stops the next one.)
//
// Nothing in CI looked at the workflow directory at all. This does:
//
//   1. every `*.yml` / `*.yaml` under `.github/workflows/` PARSES as YAML;
//   2. it has `name`, `on`, and `jobs`;
//   3. every job has `runs-on` and a non-empty `steps` list;
//   4. every step has exactly one of `run` / `uses` (a step with neither is
//      almost always an orphaned fragment or a lost `run:` block);
//   5. no job repeats a step name (a copy-paste tell);
//   6. no top-level key outside GitHub's set — this is what flags a fragment
//      that escaped its parent, because the parser surfaces it as a key such
//      as `-` or the fragment's own start.
//   7. deploy-aws-ecs.yml (the production deploy path, FD-34) declares an
//      `on.push.paths` filter equal to ECS_DEPLOY_PATHS — without it every
//      push to main rolls ECS, docs-only merges included (audit 2026-12-30).
//
// Exit codes: 0 = PASS, 1 = FAIL, 2 = usage error.
//
// Usage:
//   node scripts/ci/workflowLint.mjs [dir]
//   npm run check:workflows

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import yaml from "js-yaml";
import { checkDeployEcsWorkflow, ECS_WORKFLOW_FILE } from "./deployEcsPaths.mjs";

/** Top-level keys a GitHub Actions workflow may carry. */
const TOP_LEVEL = new Set([
  "name",
  "run-name",
  "on",
  "permissions",
  "env",
  "defaults",
  "concurrency",
  "jobs",
]);

/**
 * Lint one workflow document.
 * @param {string} text raw file contents
 * @param {string} label path used in messages
 * @returns {{ok: boolean, errors: string[]}}
 */
export function lintWorkflow(text, label) {
  const errors = [];
  const fail = (m) => errors.push(`${label}: ${m}`);

  let doc;
  try {
    // `load` (not `loadAll`) so a document with a second `---` document is a
    // single-document file; workflows are never multi-document.
    doc = yaml.load(text);
  } catch (e) {
    fail(`does not parse as YAML — ${e.message.split("\n")[0]}`);
    return { ok: false, errors };
  }

  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) {
    fail("is not a YAML mapping at the top level");
    return { ok: false, errors };
  }

  const keys = Object.keys(doc);
  for (const k of keys) {
    if (!TOP_LEVEL.has(k)) {
      fail(
        `top-level key "${k}" is not a workflow key ` +
          `(allowed: ${[...TOP_LEVEL].join(", ")}) — an orphaned fragment?`,
      );
    }
  }

  if (typeof doc.name !== "string" || doc.name.trim() === "") fail("has no `name`");

  // js-yaml resolves the YAML 1.1 boolean `on` to `true`; accept either shape.
  const triggers = doc.on !== undefined ? doc.on : doc[true];
  if (triggers === undefined || triggers === null) fail("has no `on:` trigger block");

  const jobs = doc.jobs;
  if (!jobs || typeof jobs !== "object" || Array.isArray(jobs)) {
    fail("has no `jobs:` mapping");
    return { ok: false, errors };
  }

  const jobNames = Object.keys(jobs);
  if (jobNames.length === 0) fail("declares no jobs");

  for (const [jobName, job] of Object.entries(jobs)) {
    const where = `job "${jobName}"`;
    if (!job || typeof job !== "object") {
      fail(`${where} is not a mapping`);
      continue;
    }
    if (job.uses) continue; // reusable-workflow call: no steps by design
    if (!job["runs-on"]) fail(`${where} has no \`runs-on\``);
    if (!Array.isArray(job.steps) || job.steps.length === 0) {
      fail(`${where} has no non-empty \`steps:\` list`);
      continue;
    }
    const seen = new Set();
    job.steps.forEach((step, i) => {
      const at = `${where} step ${i + 1}`;
      if (!step || typeof step !== "object") {
        fail(`${at} is not a mapping`);
        return;
      }
      const hasRun = typeof step.run === "string";
      const hasUses = typeof step.uses === "string";
      if (hasRun === hasUses) {
        fail(`${at} must have exactly one of \`run:\` or \`uses:\``);
      }
      const stepName = step.name ?? (step.uses ? `uses ${step.uses}` : `run ${i + 1}`);
      if (seen.has(stepName)) fail(`${at} repeats the step name "${stepName}"`);
      seen.add(stepName);
    });
  }

  return { ok: errors.length === 0, errors };
}

/** Lint every workflow file in a directory. */
export function lintWorkflowDir(dir) {
  const errors = [];
  let files = [];
  try {
    files = readdirSync(dir)
      .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
      .sort();
  } catch {
    return { ok: false, files: [], errors: [`${dir}: cannot read workflow directory`] };
  }
  if (files.length === 0) errors.push(`${dir}: contains no workflow files`);
  for (const f of files) {
    const text = readFileSync(join(dir, f), "utf8");
    const label = relative(process.cwd(), join(dir, f));
    errors.push(...lintWorkflow(text, label).errors);
    // deploy-aws-ecs.yml is the production deploy path (FD-34): its `on.push.paths`
    // filter must equal ECS_DEPLOY_PATHS, or docs-only merges roll production
    // while the C8 cadence gate calls them exempt (audit 2026-12-30).
    if (f === ECS_WORKFLOW_FILE) errors.push(...checkDeployEcsWorkflow(text, label).errors);
  }
  return { ok: errors.length === 0, files, errors };
}

const invokedDirectly =
  process.argv[1] !== undefined && process.argv[1].endsWith("workflowLint.mjs");

if (invokedDirectly) {
  const dir = process.argv[2] ?? ".github/workflows";
  const { ok, files, errors } = lintWorkflowDir(dir);
  if (!ok) {
    for (const e of errors) console.error(`workflow-lint: ${e}`);
    console.error(`workflow-lint: FAIL (${errors.length} problem(s))`);
    process.exit(1);
  }
  console.log(`workflow-lint: PASS — ${files.length} workflow(s) checked`);
}

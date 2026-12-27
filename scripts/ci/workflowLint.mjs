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
//
// Exit codes: 0 = PASS, 1 = FAIL, 2 = usage error.
//
// Usage:
//   node scripts/ci/workflowLint.mjs [dir]
//   npm run check:workflows

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import yaml from "js-yaml";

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

/**
 * The allowlist of workflows that are ALREADY broken on `main`, with the
 * reason and the owner action. A file listed here may fail the shape checks;
 * anything else failing is a NEW breakage and fails the gate. The list only
 * ever shrinks — when a listed file starts passing, the entry is stale and
 * the gate says so (it does not fail, so applying the repair cannot be
 * blocked by forgetting to edit this file).
 */
export const BASELINE_PATH = "scripts/ci/workflowShapeBaseline.json";

/** Read the allowlist; a missing file is an empty allowlist. */
export function readBaseline(path = BASELINE_PATH) {
  if (!existsSync(path)) return { knownBroken: [] };
  const parsed = JSON.parse(readFileSync(path, "utf8"));
  const knownBroken = Array.isArray(parsed.knownBroken) ? parsed.knownBroken : [];
  return { knownBroken, note: parsed.note };
}

/**
 * Lint every workflow file in a directory.
 * @param {string} dir workflow directory
 * @param {{baseline?: {knownBroken: Array<{file: string}>}}} [opts]
 */
export function lintWorkflowDir(dir, opts = {}) {
  const baseline = opts.baseline ?? readBaseline();
  const allowedFiles = new Set(baseline.knownBroken.map((e) => e.file));
  const errors = [];
  const allowed = [];
  const stale = [];
  let files = [];
  try {
    files = readdirSync(dir)
      .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
      .sort();
  } catch {
    return { ok: false, files: [], errors: [`${dir}: cannot read workflow directory`], allowed, stale };
  }
  if (files.length === 0) errors.push(`${dir}: contains no workflow files`);
  for (const f of files) {
    const label = relative(process.cwd(), join(dir, f));
    const res = lintWorkflow(readFileSync(join(dir, f), "utf8"), label);
    if (res.ok) {
      if (allowedFiles.has(label)) stale.push(`${label} passes now — remove its entry from ${BASELINE_PATH}`);
      continue;
    }
    if (allowedFiles.has(label)) {
      allowed.push({ file: label, errors: res.errors });
    } else {
      errors.push(...res.errors);
    }
  }
  for (const entry of baseline.knownBroken) {
    if (!files.includes(entry.file.split("/").pop())) {
      errors.push(`${BASELINE_PATH} lists ${entry.file}, which does not exist — remove the stale entry`);
    }
  }
  return { ok: errors.length === 0, files, errors, allowed, stale };
}

const invokedDirectly =
  process.argv[1] !== undefined && process.argv[1].endsWith("workflowLint.mjs");

if (invokedDirectly) {
  const dir = process.argv[2] ?? ".github/workflows";
  const { ok, files, errors, allowed, stale } = lintWorkflowDir(dir);
  for (const a of allowed) {
    console.warn(`workflow-lint: KNOWN-BROKEN ${a.file} — allowlisted in ${BASELINE_PATH} (${a.errors.length} problem(s)); see the entry for the owner action`);
  }
  for (const s of stale) console.warn(`workflow-lint: STALE ${s}`);
  if (!ok) {
    for (const e of errors) console.error(`workflow-lint: ${e}`);
    console.error(`workflow-lint: FAIL (${errors.length} problem(s))`);
    process.exit(1);
  }
  const suffix = allowed.length > 0 ? `, ${allowed.length} allowlisted` : "";
  console.log(`workflow-lint: PASS — ${files.length} workflow(s) checked${suffix}`);
}

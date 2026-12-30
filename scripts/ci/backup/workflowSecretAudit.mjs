#!/usr/bin/env node
// scripts/ci/backup/workflowSecretAudit.mjs — the secret-hygiene gate for
// the two backup workflows and their shell scripts (Constitution C23: a
// workflow is production code that holds secrets).
//
// What it refuses, mechanically, on the raw text and on the parsed document:
//   1. any `${{ … }}` expression that serializes (`toJSON(`) or that
//      reaches the `secrets` context other than as `secrets.<NAME>` with
//      NAME on the allow-list — never `secrets[expr]`, never bare `secrets`;
//   2. `set -x` / `set -o xtrace` / `bash -x` / `sh -x` / `printenv` /
//      `env |` anywhere in the text — a trace prints every secret it
//      touches, and a comment saying "set -x" is indistinguishable from
//      the command to a reviewer scanning for it;
//   3. a `permissions` block broader than read (`contents: read` at the
//      workflow level; `actions: read` allowed at job level only);
//   4. an `upload-artifact` step whose path names a plaintext `*.dump` or a
//      bare directory, or that lacks a `retention-days`;
//   5. a shell line under scripts/ci/backup that echoes a secret-bearing
//      variable to stdout.
//
// Usage:
//   node scripts/ci/backup/workflowSecretAudit.mjs <file.yml> [more.yml …]
//   node scripts/ci/backup/workflowSecretAudit.mjs            (the two workflows + the scripts)
// Exit codes: 0 = clean, 1 = problems found, 2 = usage error.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";

/** The secrets the backup workflows may name, individually. Nothing else. */
export const BACKUP_ALLOWED_SECRETS = Object.freeze([
  "PROD_DB_BACKUP_URL",
  "BACKUP_AGE_RECIPIENT",
  "BACKUP_AGE_IDENTITY",
  "BACKUP_S3_BUCKET",
  "BACKUP_S3_ENDPOINT",
  "BACKUP_S3_ACCESS_KEY_ID",
  "BACKUP_S3_SECRET_ACCESS_KEY",
]);

/** Job-level permissions a drill job may hold beyond the workflow default. */
export const JOB_LEVEL_READ_SCOPES = Object.freeze(["contents", "actions"]);

/** File-name shapes an artifact may contain: the encrypted archive, the
 *  manifest and the drill report — never a plaintext dump. */
const ARTIFACT_OK = [/\.age$/, /backup-manifest\.json$/, /drill-report(\*)?\.json$/];

const TRACE_RE = /\bset\s+-[a-z]*x|set\s+-o\s+xtrace|\b(bash|sh)\s+-[a-z]*x\b|\bprintenv\b|\benv\s+\|/g;

/**
 * @typedef {{kind: string, detail: string}} Problem
 */

/**
 * Parse a workflow document with js-yaml (the one place a test needs the
 * parser; js-yaml ships no type declarations, so tests import this).
 * @param {string} text
 * @returns {unknown}
 */
export function parseWorkflow(text) {
  return yaml.load(text);
}

/**
 * Extract every `${{ … }}` expression from raw text.
 * @param {string} text
 * @returns {string[]}
 */
export function expressions(text) {
  return [...text.matchAll(/\$\{\{([\s\S]*?)\}\}/g)].map((m) => m[1].trim());
}

/**
 * Audit one workflow file.
 * @param {string} text raw file contents
 * @param {string} label path for messages
 * @param {{allowedSecrets?: readonly string[]}} [options]
 * @returns {{ok: boolean, problems: Problem[]}}
 */
export function auditWorkflowSecrets(text, label = "workflow.yml", { allowedSecrets = BACKUP_ALLOWED_SECRETS } = {}) {
  /** @type {Problem[]} */
  const problems = [];
  const fail = (kind, detail) => problems.push({ kind, detail: `${label}: ${detail}` });

  // ── raw text ─────────────────────────────────────────────────────
  for (const t of new Set([...text.matchAll(TRACE_RE)].map((m) => m[0]))) {
    fail("trace", `shell trace / environment dump pattern '${t}' is present`);
  }

  for (const expr of expressions(text)) {
    if (/\btoJSON\s*\(/.test(expr)) {
      fail("serialize", `expression '\${{ ${expr} }}' serializes with toJSON — never serialize a context`);
    }
    for (const m of expr.matchAll(/\bsecrets\s*(\.\s*([A-Za-z0-9_]+)|\[[^\]]*\])?/g)) {
      if (m[2] === undefined) {
        fail("secrets-context", `expression '\${{ ${expr} }}' reaches the whole secrets context${m[1] ? ` as ${m[1].trim()}` : ""}`);
        continue;
      }
      if (!allowedSecrets.includes(m[2])) {
        fail("secret-name", `expression '\${{ ${expr} }}' names secret '${m[2]}', which is not on the allow-list [${allowedSecrets.join(", ")}]`);
      }
    }
  }

  // ── parsed document ──────────────────────────────────────────────
  let doc;
  try {
    doc = yaml.load(text);
  } catch (e) {
    fail("yaml", `does not parse as YAML — ${e.message.split("\n")[0]}`);
    return { ok: false, problems };
  }
  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) {
    fail("yaml", "is not a YAML mapping");
    return { ok: false, problems };
  }

  const perm = doc.permissions;
  if (!perm || typeof perm !== "object") {
    fail("permissions", "has no workflow-level permissions block");
  } else {
    if (perm.contents !== "read") fail("permissions", `workflow permissions.contents is ${JSON.stringify(perm.contents)}, expected "read"`);
    for (const [scope, level] of Object.entries(perm)) {
      if (!["read", "none"].includes(/** @type {string} */ (level))) {
        fail("permissions", `workflow permissions.${scope} is ${JSON.stringify(level)} — only read/none`);
      }
    }
  }

  const jobs = doc.jobs && typeof doc.jobs === "object" ? Object.entries(/** @type {Record<string, any>} */ (doc.jobs)) : [];
  for (const [jobName, job] of jobs) {
    if (!job || typeof job !== "object") continue;
    if (job.permissions !== undefined) {
      if (job.permissions === "read") continue; // `permissions: read` — every scope read
      if (job.permissions === "none") continue;
      const jp = job.permissions;
      if (jp === null || typeof jp !== "object" || Array.isArray(jp)) {
        fail("permissions", `job "${jobName}" permissions must be a mapping or 'read'`);
      } else {
        for (const [scope, level] of Object.entries(/** @type {Record<string, unknown>} */ (jp))) {
          if (!JOB_LEVEL_READ_SCOPES.includes(scope)) {
            fail("permissions", `job "${jobName}" permissions.${scope} is outside ${JOB_LEVEL_READ_SCOPES.join("/")}`);
          }
          if (!["read", "none"].includes(/** @type {string} */ (level))) {
            fail("permissions", `job "${jobName}" permissions.${scope} is ${JSON.stringify(level)} — only read/none`);
          }
        }
      }
    }
    const steps = Array.isArray(job.steps) ? job.steps : [];
    steps.forEach((step, i) => {
      if (!step || typeof step !== "object") return;
      const uses = typeof step.uses === "string" ? step.uses : "";
      if (!/actions\/upload-artifact@/.test(uses)) return;
      const at = `job "${jobName}" step ${i + 1} (${step.name ?? uses})`;
      const with_ = step.with && typeof step.with === "object" ? step.with : {};
      const path = with_.path;
      if (typeof path !== "string" || path.trim() === "") {
        fail("artifact", `${at} has no with.path`);
        return;
      }
      for (const line of path.split("\n").map((s) => s.trim().replace(/^\.\//, "")).filter(Boolean)) {
        if (/\.dump$/i.test(line)) fail("artifact", `${at} would upload a plaintext dump: '${line}'`);
        else if (!ARTIFACT_OK.some((re) => re.test(line))) {
          fail("artifact", `${at} path '${line}' is not one of the allowed artifact shapes (.age, backup-manifest.json, drill-report*.json)`);
        }
      }
      const retention = with_["retention-days"];
      if (retention === undefined || retention === "" || !Number.isInteger(Number(retention)) || Number(retention) <= 0) {
        fail("artifact", `${at} has no positive with.retention-days`);
      }
    });
  }

  return { ok: problems.length === 0, problems };
}

/** Variables whose values are secrets or connection strings. */
export const SECRET_VARIABLES = Object.freeze([
  "PROD_DB_BACKUP_URL",
  "DRILL_TARGET_URL",
  "BACKUP_AGE_IDENTITY",
  "BACKUP_AGE_RECIPIENT",
  "BACKUP_S3_BUCKET",
  "BACKUP_S3_ENDPOINT",
  "BACKUP_S3_ACCESS_KEY_ID",
  "BACKUP_S3_SECRET_ACCESS_KEY",
]);

const SECRET_ECHO_RE = new RegExp(
  `^[^#]*\\b(echo|printf)\\b[^>]*\\$\\{?(${SECRET_VARIABLES.join("|")})\\b`,
);

/**
 * Audit one shell script's text: no trace, no environment dump, no echo
 * of a secret-bearing variable to stdout.
 * @param {string} text
 * @param {string} label
 * @returns {{ok: boolean, problems: Problem[]}}
 */
export function auditShellSecrets(text, label = "script.sh") {
  /** @type {Problem[]} */
  const problems = [];
  const fail = (kind, detail) => problems.push({ kind, detail: `${label}: ${detail}` });
  for (const t of new Set([...text.matchAll(TRACE_RE)].map((m) => m[0]))) {
    fail("trace", `shell trace / environment dump pattern '${t}' is present`);
  }
  text.split("\n").forEach((line, i) => {
    if (SECRET_ECHO_RE.test(line)) {
      fail("echo", `line ${i + 1} prints a secret-bearing variable: ${line.trim().slice(0, 80)}`);
    }
  });
  return { ok: problems.length === 0, problems };
}

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..", "..", "..");

/** The files this gate covers, relative to the repository root. */
export const GATED_WORKFLOWS = Object.freeze(["db-backup.yml", "db-restore-drill.yml"]);

/** Audit the real files. */
export function auditBackupWorkflows() {
  /** @type {Problem[]} */
  const problems = [];
  for (const f of GATED_WORKFLOWS) {
    const p = join(repoRoot, ".github", "workflows", f);
    problems.push(...auditWorkflowSecrets(readFileSync(p, "utf8"), `.github/workflows/${f}`).problems);
  }
  const scriptsDir = join(repoRoot, "scripts", "ci", "backup");
  for (const f of readdirSync(scriptsDir).filter((n) => n.endsWith(".sh")).sort()) {
    problems.push(...auditShellSecrets(readFileSync(join(scriptsDir, f), "utf8"), `scripts/ci/backup/${f}`).problems);
  }
  return { ok: problems.length === 0, problems };
}

const invokedDirectly =
  process.argv[1] !== undefined && process.argv[1].endsWith("workflowSecretAudit.mjs");

if (invokedDirectly) {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    const { ok, problems } = auditBackupWorkflows();
    for (const p of problems) console.error(`secret-audit: ${p.kind}: ${p.detail}`);
    if (!ok) {
      console.error(`secret-audit: FAIL (${problems.length} problem(s))`);
      process.exit(1);
    }
    console.log(`secret-audit: PASS — ${GATED_WORKFLOWS.length} workflow(s) and the shell scripts under scripts/ci/backup`);
    process.exit(0);
  }
  let ok = true;
  for (const f of files) {
    if (f === "-") {
      console.error("secret-audit: reading stdin is not supported; pass a file");
      process.exit(2);
    }
    const isYaml = /\.ya?ml$/.test(f);
    const res = isYaml
      ? auditWorkflowSecrets(readFileSync(f, "utf8"), f)
      : auditShellSecrets(readFileSync(f, "utf8"), f);
    for (const p of res.problems) console.error(`secret-audit: ${p.kind}: ${p.detail}`);
    if (!res.ok) ok = false;
  }
  if (!ok) {
    console.error("secret-audit: FAIL");
    process.exit(1);
  }
  console.log(`secret-audit: PASS — ${files.length} file(s)`);
}

#!/usr/bin/env node
// ECS RUNTIME ENV SYNC — carries an ALLOW-LISTED set of GitHub Actions
// repository secrets into the ECS Express Mode service's primary container
// `environment` block.
//
// Why this exists (task ecs-runtime-env, 2026-12-31): deploy-aws-ecs.yml
// swaps only the image and `VERCEL_GIT_COMMIT_SHA`; it preserves the rest of
// the container's env on every deploy. That keeps a deploy from clobbering
// runtime secrets, but it also left NO in-repo path to provision or rotate
// one — the chat key (`CHAT_API_KEY`) could only be typed into the AWS
// console. This module is that path, gated three ways (C2, C23):
//
//   1. Fixed allow-list. A name outside RUNTIME_ENV_ALLOW_LIST is refused
//      before anything is read or written; names are never inferred.
//   2. Empty values are never written. An unset repository secret must not
//      blank a working value on the service.
//   3. Output is NAMES and LENGTHS only. A value never reaches argv, stdout,
//      or any file outside the one-shot ECS payload (mode 0600, deleted in a
//      `finally`).
//
// Secrets Manager references (`secrets`) and every other container field
// pass through untouched. The service update is skipped when nothing changed,
// so an idempotent re-run does not roll the service.
//
// Exit codes (CLI, --apply): 0 applied and verified (or nothing to apply) |
// 1 applied but the re-read verification failed | 2 usage (unknown name, or
// the confirmation input is not the literal SYNC) | 3 AWS call failed.
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** The ONLY environment names this module may write. Keep sorted. */
export const RUNTIME_ENV_ALLOW_LIST = Object.freeze([
  "ALPHA_VANTAGE_API_KEY",
  "CHAT_API_BASE_URL",
  "CHAT_API_KEY",
  "CHAT_MODEL",
  "CMC_API_KEY",
  "COINGECKO_DEMO_API_KEY",
  "FINNHUB_API_KEY",
  "FMP_API_KEY",
  "GEMINI_API_KEY",
  "TWELVE_DATA_API_KEY",
]);

/** The literal the dispatch confirmation input must equal (exit 2 otherwise). */
export const CONFIRM_TOKEN = "SYNC";

/**
 * @typedef {{ name: string, value: string }} EnvEntry
 * @typedef {Record<string, any> & { environment?: EnvEntry[] }} PrimaryContainer
 */

/** Exit codes, named once so the CLI and its tests cannot drift. */
export const EXIT = Object.freeze({ OK: 0, VERIFY_FAILED: 1, USAGE: 2, AWS_ERROR: 3 });

export class RuntimeEnvNameError extends Error {
  constructor(name) {
    super(`environment name "${name}" is not on RUNTIME_ENV_ALLOW_LIST — refusing (C2 fail closed)`);
    this.name = "RuntimeEnvNameError";
  }
}

export function assertAllowedName(name) {
  if (typeof name !== "string" || !RUNTIME_ENV_ALLOW_LIST.includes(name)) {
    throw new RuntimeEnvNameError(String(name));
  }
}

/**
 * Pure: merge `entries` ({ name, value }) into the container's env list.
 * Returns a NEW container; the input is never mutated. Each entry is reported
 * as applied (with length and whether it changed anything) or skipped.
 *
 * @param {PrimaryContainer} primaryContainer
 * @param {{ name: string, value: string }[]} entries
 * @returns {{ container: PrimaryContainer, applied: { name: string, length: number, changed: boolean }[], skipped: { name: string, reason: string }[], changed: boolean }}
 */
/**
 * The environment names the service manages as Secrets Manager references.
 *
 * @param {PrimaryContainer} primaryContainer
 * @returns {Set<string>}
 */
export function secretManagedNames(primaryContainer) {
  return new Set(
    (Array.isArray(primaryContainer?.secrets) ? primaryContainer.secrets : [])
      .map((s) => (typeof s?.name === "string" ? s.name : ""))
      .filter(Boolean),
  );
}

export function upsertRuntimeEnv(primaryContainer, entries) {
  for (const e of entries) assertAllowedName(e.name);
  const existing = Array.isArray(primaryContainer?.environment) ? primaryContainer.environment : [];
  // ECS Express Mode refuses an update whose environment carries a name that
  // the service also manages as a Secrets Manager reference ("The secret name
  // must be unique and not shared with any new or existing environment
  // variables" — run 52954014089). Such a name is never written here; its
  // value is rotated in Secrets Manager, not in the container env.
  const secretManaged = secretManagedNames(primaryContainer);
  const next = existing.map((e) => ({ ...e }));
  const applied = [];
  const skipped = [];
  for (const { name, value } of entries) {
    if (secretManaged.has(name)) {
      skipped.push({ name, reason: "managed as a Secrets Manager reference on the service — rotate the secret, not the env" });
      continue;
    }
    if (typeof value !== "string" || value.trim() === "") {
      skipped.push({ name, reason: "empty value — existing value left untouched" });
      continue;
    }
    const index = next.findIndex((e) => e.name === name);
    if (index >= 0 && next[index].value === value) {
      applied.push({ name, length: value.length, changed: false });
      continue;
    }
    if (index >= 0) next[index] = { ...next[index], value };
    else next.push({ name, value });
    applied.push({ name, length: value.length, changed: true });
  }
  return {
    container: { ...primaryContainer, environment: next },
    applied,
    skipped,
    changed: applied.some((a) => a.changed),
  };
}

/**
 * After the update: every written name must be present with EXACTLY the value
 * we wrote (compared in memory; a value is never logged). A same-length
 * different value — a rotation racing this run — fails the check.
 *
 * @param {PrimaryContainer} primaryContainer
 * @param {{ name: string, value: string }[]} written
 * @returns {{ ok: boolean, missing: string[] }}
 */
export function verifyRuntimeEnv(primaryContainer, written) {
  const env = new Map((primaryContainer?.environment ?? []).map((e) => [e.name, e]));
  const missing = [];
  for (const w of written) {
    const e = env.get(w.name);
    if (!e || typeof e.value !== "string" || e.value.length !== w.value.length || e.value !== w.value) missing.push(w.name);
  }
  return { ok: missing.length === 0, missing };
}

/**
 * Names and lengths only — never a value.
 *
 * @param {{ name: string, length: number, changed: boolean }[]} applied
 * @param {{ name: string, reason: string }[]} skipped
 * @returns {string}
 */
export function summarize(applied, skipped) {
  const appliedText = applied.map((a) => `${a.name}(len ${a.length}, ${a.changed ? "updated" : "unchanged"})`);
  const skippedText = skipped.map((s) => `${s.name}(${s.reason})`);
  return `runtime env — applied: [${appliedText.join(", ")}] skipped: [${skippedText.join(", ")}]`;
}

/**
 * Real AWS I/O over the CLI (same calls deploy-aws-ecs.yml makes).
 *
 * @param {{ serviceArn: string, region: string, execFile?: Function }} options
 * @returns {{ describe(): Promise<PrimaryContainer>, update(c: PrimaryContainer): Promise<void> }}
 */
export function awsIo({ serviceArn, region, execFile = execFileAsync }) {
  const base = ["--service-arn", serviceArn, "--region", region];
  return {
    async describe() {
      const { stdout } = await execFile(
        "aws",
        ["ecs", "describe-express-gateway-service", ...base, "--output", "json"],
        { maxBuffer: 16 * 1024 * 1024 },
      );
      return JSON.parse(stdout).service.activeConfigurations[0].primaryContainer;
    },
    async update(primaryContainer) {
      const dir = mkdtempSync(join(tmpdir(), "ecs-runtime-env-"));
      const file = join(dir, "primary-container.json");
      try {
        writeFileSync(file, JSON.stringify(primaryContainer), { mode: 0o600 });
        await execFile("aws", ["ecs", "update-express-gateway-service", ...base, "--primary-container", `file://${file}`]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}

function brief(error) {
  // Long enough for an AWS CLI error (command echo + the service's message).
  return String(error?.message ?? error).replace(/\s+/g, " ").slice(0, 1600);
}

/**
 * The whole operation, with I/O injected so every exit code is testable.
 * Values are read from `env[name]` only after the confirmation and the
 * allow-list check have passed.
 *
 * @param {{ io: { describe(): Promise<PrimaryContainer>, update(c: PrimaryContainer): Promise<void> },
 *          env?: Readonly<Record<string, string | undefined>>,
 *          names: string[], confirm: string, log?: (line: string) => void }} options
 */
export async function runSync({ io, env = process.env, names, confirm, log = console.log }) {
  if (confirm !== CONFIRM_TOKEN) {
    log(`runtime env — refused: confirmation input is not ${CONFIRM_TOKEN} (nothing read, nothing written)`);
    return EXIT.USAGE;
  }
  try {
    for (const n of names) assertAllowedName(n);
  } catch (error) {
    log(`runtime env — ${brief(error)}`);
    return EXIT.USAGE;
  }
  const entries = names.map((name) => ({ name, value: env[name] ?? "" }));

  let before;
  try {
    before = await io.describe();
  } catch (error) {
    log(`runtime env — describe failed: ${brief(error)}`);
    return EXIT.AWS_ERROR;
  }
  // Names only: which allow-listed names the service manages as Secrets Manager refs.
  const managed = [...secretManagedNames(before)].filter((n) => names.includes(n)).sort();
  if (managed.length > 0) log(`runtime env — managed as Secrets Manager references (not writable here): [${managed.join(", ")}]`);
  const result = upsertRuntimeEnv(before, entries);
  log(summarize(result.applied, result.skipped));
  // The values on the service after this run (changed OR already equal), for the exact re-read check.
  const written = entries.filter((e) => result.applied.some((a) => a.name === e.name));
  if (!result.changed) {
    log("runtime env — nothing to apply; service not touched");
    return EXIT.OK;
  }
  try {
    await io.update(result.container);
  } catch (error) {
    log(`runtime env — update failed: ${brief(error)}`);
    return EXIT.AWS_ERROR;
  }
  let after;
  try {
    after = await io.describe();
  } catch (error) {
    log(`runtime env — verify read failed: ${brief(error)}`);
    return EXIT.AWS_ERROR;
  }
  const verification = verifyRuntimeEnv(after, written);
  log(
    verification.ok
      ? "runtime env — VERIFY PASS: every applied name is present on the service"
      : `runtime env — VERIFY FAIL (names missing or wrong length after update): ${verification.missing.join(", ")}`,
  );
  return verification.ok ? EXIT.OK : EXIT.VERIFY_FAILED;
}

function parseArgv(argv) {
  const out = { apply: false, confirm: "", serviceArn: "", region: "", names: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--apply") out.apply = true;
    else if (a === "--confirm") out.confirm = argv[++i] ?? "";
    else if (a === "--service-arn") out.serviceArn = argv[++i] ?? "";
    else if (a === "--region") out.region = argv[++i] ?? "";
    else if (a === "--name") out.names.push(argv[++i] ?? "");
    else return { ...out, unknown: a };
  }
  return out;
}

const invokedDirectly = process.argv[1] !== undefined && process.argv[1].endsWith("ecsRuntimeEnv.mjs");

if (invokedDirectly) {
  const args = parseArgv(process.argv.slice(2));
  const usage = "usage: node scripts/ci/ecsRuntimeEnv.mjs --apply --confirm SYNC --service-arn ARN --region REGION --name NAME [--name NAME …]";
  let code;
  if (!args.apply || args.unknown || !args.serviceArn || !args.region || args.names.length === 0) {
    console.error(`runtime env — ${args.unknown ? `unknown flag ${args.unknown}` : "missing required flag"}\n${usage}`);
    code = EXIT.USAGE;
  } else {
    code = await runSync({ io: awsIo({ serviceArn: args.serviceArn, region: args.region }), names: args.names, confirm: args.confirm });
  }
  process.exit(code);
}

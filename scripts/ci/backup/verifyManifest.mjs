#!/usr/bin/env node
// scripts/ci/backup/verifyManifest.mjs — the row-count gate shared by
// db-backup and db-restore-drill (Constitution C5, C20, C32).
//
// A restore is only a restore if every table came back with the row count
// the backup recorded. pg-backup.sh writes `row_counts` into
// backup-manifest.json (counts taken before AND after the dump, retried
// until stable, so the manifest's numbers are the dump's contents);
// pg-restore-verify.sh counts the restored tables and hands both to this
// module. The decision is pure, so it is unit-tested without a database
// (test/dbBackup.verifyManifest.test.ts).
//
// Semantics:
//   * tolerance is 0 — exact match. There is no CLI flag to loosen it: a
//     "close enough" restore is a corrupted restore. `tolerance` is an
//     explicit option of compareManifests only, for callers that have
//     stated a reason.
//   * a table missing from either side is a diff with `null`, never 0
//     (C4: null is a real value).
//   * extra tables in the actual counts are not a defect (the drill counts
//     exactly the manifest's tables, so they cannot occur there).
//   * the CLI also checks the two checksum lines when values are supplied;
//     an unsupplied checksum is not checked and is reported as such — no
//     value, no claim.
//
// Usage:
//   node verifyManifest.mjs <manifest.json> <counts.json>
//        [--dump-sha256 <hex>] [--encrypted-sha256 <hex>]
// Exit codes: 0 = PASS, 1 = mismatch, 2 = usage / unreadable input.

import { readFileSync } from "node:fs";

/**
 * One difference. `expected` is the manifest's value; `actual` is what the
 * restored database (or the computed checksum) carries. `null` = absent.
 *
 * @typedef {Object} CountDiff
 * @property {string} table
 * @property {number|null} expected
 * @property {number|null} actual
 *
 * @typedef {Object} ShaDiff
 * @property {"dump_sha256"|"encrypted_sha256"} table
 * @property {string} expected
 * @property {string} actual
 *
 * @typedef {CountDiff|ShaDiff} Diff
 */

/** @typedef {Record<string, number|null>} Counts */

/**
 * Accept a bare `{table: count}` object or a manifest with a `row_counts`
 * member. Anything else is a usage error the caller must handle.
 * @param {unknown} x
 * @returns {Counts|null}
 */
function rowCountsOf(x) {
  if (x === null || typeof x !== "object" || Array.isArray(x)) return null;
  const o = /** @type {Record<string, unknown>} */ (x);
  if ("row_counts" in o) {
    const rc = o.row_counts;
    if (rc === null || typeof rc !== "object" || Array.isArray(rc)) return null;
    return /** @type {Counts} */ (rc);
  }
  return /** @type {Counts} */ (o);
}

/**
 * A count is a finite non-negative number (or a digit string, as psql
 * prints). Anything else is "no value": null, never 0.
 * @param {unknown} v
 * @returns {number|null}
 */
function toCount(v) {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
  if (typeof v === "string" && /^\d+$/.test(v.trim())) return Number(v);
  return null;
}

/**
 * Compare two `{table: count}` maps, table by table, over the keys of
 * `expected`.
 *
 * @param {Counts|{row_counts: Counts}} expected the manifest's row counts
 * @param {Counts|{row_counts: Counts}} actual the restored database's counts
 * @param {{tolerance?: number}} [options] `tolerance` must be a
 *   non-negative integer (default 0 = exact match)
 * @returns {{ok: boolean, diffs: Diff[]}}
 */
export function compareManifests(expected, actual, { tolerance = 0 } = {}) {
  if (!Number.isInteger(tolerance) || tolerance < 0) {
    throw new TypeError("compareManifests: tolerance must be a non-negative integer (0 = exact match)");
  }
  const exp = rowCountsOf(expected);
  const act = rowCountsOf(actual);
  /** @type {Diff[]} */
  const diffs = [];
  if (exp === null || act === null) {
    throw new TypeError("compareManifests: expected and actual must be {table: count} objects (or manifests with row_counts)");
  }
  for (const table of Object.keys(exp).sort()) {
    const e = toCount(exp[table]);
    const a = table in act ? toCount(act[table]) : null;
    const same =
      e !== null && a !== null && Math.abs(e - a) <= tolerance;
    if (!same) diffs.push({ table, expected: e, actual: a });
  }
  return { ok: diffs.length === 0, diffs };
}

/**
 * Compare the counts and, when supplied, the dump and encrypted-file
 * checksums recorded in the manifest. Unsupplied checksums are not
 * compared. Checksums are compared case-insensitively (hex).
 *
 * @param {{row_counts: Counts, dump_sha256?: string, encrypted_sha256?: string}} manifest
 * @param {Counts} counts
 * @param {{dumpSha256?: string, encryptedSha256?: string}} [computed]
 * @returns {{ok: boolean, diffs: Diff[]}}
 */
export function verifyManifest(manifest, counts, { dumpSha256, encryptedSha256 } = {}) {
  const res = compareManifests(manifest, counts);
  /** @type {Diff[]} */
  const diffs = [...res.diffs];
  if (dumpSha256 !== undefined) {
    const expected = String(manifest.dump_sha256 ?? "");
    if (expected.toLowerCase() !== String(dumpSha256).toLowerCase()) {
      diffs.push({ table: "dump_sha256", expected, actual: String(dumpSha256) });
    }
  }
  if (encryptedSha256 !== undefined) {
    const expected = String(manifest.encrypted_sha256 ?? "");
    if (expected.toLowerCase() !== String(encryptedSha256).toLowerCase()) {
      diffs.push({ table: "encrypted_sha256", expected, actual: String(encryptedSha256) });
    }
  }
  return { ok: diffs.length === 0, diffs };
}

const MISSING = "missing";

/**
 * Render diffs as a Markdown table (GitHub step summaries and raw logs
 * both read it). `null` renders as "missing".
 * @param {Diff[]} diffs
 * @returns {string}
 */
export function formatDiffs(diffs) {
  const lines = ["| table | expected | actual |", "|---|---|---|"];
  for (const d of diffs) {
    lines.push(`| ${d.table} | ${d.expected ?? MISSING} | ${d.actual ?? MISSING} |`);
  }
  return lines.join("\n");
}

const USAGE =
  "usage: node scripts/ci/backup/verifyManifest.mjs <manifest.json> <counts.json> " +
  "[--dump-sha256 <hex>] [--encrypted-sha256 <hex>]";

const invokedDirectly =
  process.argv[1] !== undefined && process.argv[1].endsWith("verifyManifest.mjs");

if (invokedDirectly) {
  const argv = process.argv.slice(2);
  /** @type {Record<string, string>} */
  const opts = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dump-sha256" || a === "--encrypted-sha256") {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) {
        console.error(`verify-manifest: ${a} needs a value\n${USAGE}`);
        process.exit(2);
      }
      opts[a] = v;
      i += 1;
    } else {
      positional.push(a);
    }
  }
  if (positional.length !== 2) {
    console.error(USAGE);
    process.exit(2);
  }

  /** @type {{row_counts: Counts, dump_sha256?: string, encrypted_sha256?: string}} */
  let manifest;
  /** @type {Counts} */
  let counts;
  try {
    manifest = JSON.parse(readFileSync(positional[0], "utf8"));
    counts = JSON.parse(readFileSync(positional[1], "utf8"));
  } catch (e) {
    console.error(`verify-manifest: cannot read inputs — ${e instanceof Error ? e.message : String(e)}`);
    process.exit(2);
  }
  if (manifest.schema_version !== 1) {
    console.error(
      `verify-manifest: manifest schema_version ${JSON.stringify(manifest.schema_version)} is not 1 — refusing to verify a format this module does not know`,
    );
    process.exit(2);
  }
  if (rowCountsOf(manifest) === null || rowCountsOf(counts) === null) {
    console.error("verify-manifest: manifest.row_counts and counts.json must be {table: count} objects");
    process.exit(2);
  }

  const res = verifyManifest(manifest, counts, {
    dumpSha256: opts["--dump-sha256"],
    encryptedSha256: opts["--encrypted-sha256"],
  });
  const tableCount = Object.keys(manifest.row_counts).length;
  const rows = Object.values(counts).reduce((s, v) => s + (toCount(v) ?? 0), 0);
  const checked = [
    opts["--dump-sha256"] ? "dump_sha256" : null,
    opts["--encrypted-sha256"] ? "encrypted_sha256" : null,
  ].filter(Boolean);
  if (res.ok) {
    console.log(
      `verify-manifest: PASS — ${tableCount} table(s), ${rows} row(s); checksums compared: ${checked.length ? checked.join(", ") : "none supplied"}`,
    );
    process.exit(0);
  }
  console.log(`verify-manifest: FAIL — ${res.diffs.length} difference(s)`);
  console.log(formatDiffs(res.diffs));
  process.exit(1);
}

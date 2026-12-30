/**
 * dbBackup.verifyManifest — the row-count gate of the db-backup /
 * db-restore-drill pair (Constitution C5, C20, C32).
 *
 * A restore is only a restore if every irreplaceable table came back with
 * the row count the backup recorded. compareManifests is that decision,
 * kept pure so it is testable without a database: the backup writes
 * `row_counts` into backup-manifest.json, the drill counts the restored
 * tables, and this function says whether the two agree, table by table.
 *
 * Written before the implementation (fail-first): the first run is RED
 * because scripts/ci/backup/verifyManifest.mjs does not exist yet.
 */
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  compareManifests,
  verifyManifest,
  formatDiffs,
} from "../scripts/ci/backup/verifyManifest.mjs";

const EXPECTED = {
  users: 3,
  alerts: 5,
  alerts_triggers: 7,
  alerts_events: 11,
  alerts_rate_limit: 4,
  alerts_preferences: 2,
  alert_runs: 6,
  user_visit_state: 9,
  verdicts_produced: 13,
  verdicts_refused: 8,
  verdicts_meta: 1,
  verdict_outcomes: 10,
};

describe("compareManifests — the restored-row-count gate", () => {
  it("exact match (every table, every count) is ok with no diffs", () => {
    const res = compareManifests(EXPECTED, { ...EXPECTED });
    expect(res).toEqual({ ok: true, diffs: [] });
  });

  it("one row off is NOT ok and the diff names that table with both counts", () => {
    const actual = { ...EXPECTED, alerts: EXPECTED.alerts + 1 };
    const res = compareManifests(EXPECTED, actual);
    expect(res.ok).toBe(false);
    expect(res.diffs).toEqual([{ table: "alerts", expected: 5, actual: 6 }]);
  });

  it("a table missing from the restored counts is a diff with actual null — never 0 (C4: null is a real value)", () => {
    const actual: Record<string, number> = { ...EXPECTED };
    delete actual.verdict_outcomes;
    const res = compareManifests(EXPECTED, actual);
    expect(res.ok).toBe(false);
    expect(res.diffs).toEqual([{ table: "verdict_outcomes", expected: 10, actual: null }]);
  });

  it("tolerance is 0 by default and 0 is enforced: a single missing row fails", () => {
    expect(compareManifests(EXPECTED, { ...EXPECTED, users: 2 }).ok).toBe(false);
    expect(compareManifests(EXPECTED, { ...EXPECTED, users: 4 }).ok).toBe(false);
    // Passing { tolerance: 0 } explicitly is the same decision.
    expect(compareManifests(EXPECTED, { ...EXPECTED, users: 2 }, { tolerance: 0 }).ok).toBe(false);
  });

  it("an explicit tolerance widens the window only as far as asked", () => {
    expect(compareManifests(EXPECTED, { ...EXPECTED, users: 4 }, { tolerance: 1 }).ok).toBe(true);
    expect(compareManifests(EXPECTED, { ...EXPECTED, users: 5 }, { tolerance: 1 }).ok).toBe(false);
    // A missing table is never tolerated, whatever the tolerance.
    const actual: Record<string, number> = { ...EXPECTED };
    delete actual.alerts_rate_limit;
    expect(compareManifests(EXPECTED, actual, { tolerance: 5 }).ok).toBe(false);
  });

  it("rejects a negative or non-integer tolerance instead of guessing", () => {
    expect(() => compareManifests(EXPECTED, EXPECTED, { tolerance: -1 })).toThrow(/tolerance/);
    expect(() => compareManifests(EXPECTED, EXPECTED, { tolerance: 0.5 })).toThrow(/tolerance/);
  });

  it("accepts a full manifest (reads .row_counts) as well as a bare counts object", () => {
    const manifest = { schema_version: 1, row_counts: { ...EXPECTED } };
    expect(compareManifests(manifest, EXPECTED).ok).toBe(true);
    expect(compareManifests(manifest, { ...EXPECTED, alert_runs: 5 }).diffs).toEqual([
      { table: "alert_runs", expected: 6, actual: 5 },
    ]);
  });

  it("every table of the self-test fixture has a distinct count, so a swapped key cannot pass", () => {
    const counts = Object.values(EXPECTED);
    expect(new Set(counts).size).toBe(counts.length);
    // Swapping two counts between tables is a two-table diff.
    const swapped = { ...EXPECTED, users: EXPECTED.alerts, alerts: EXPECTED.users };
    expect(compareManifests(EXPECTED, swapped).diffs.map((d) => d.table).sort()).toEqual([
      "alerts",
      "users",
    ]);
  });

  it("a null expected count is a diff against any actual — never coerced to 0", () => {
    const expectedWithNull = { ...EXPECTED, alert_runs: null as unknown as number };
    const res = compareManifests(expectedWithNull, { ...EXPECTED, alert_runs: 0 });
    expect(res.ok).toBe(false);
    expect(res.diffs).toEqual([{ table: "alert_runs", expected: null, actual: 0 }]);
  });
});

describe("verifyManifest — counts plus the two checksum lines", () => {
  const DUMP_SHA = "a".repeat(64);
  const ENC_SHA = "b".repeat(64);
  const manifest = {
    schema_version: 1,
    row_counts: EXPECTED,
    dump_sha256: DUMP_SHA,
    encrypted_sha256: ENC_SHA,
  };

  it("passes when counts match and both supplied checksums match", () => {
    const res = verifyManifest(manifest, EXPECTED, { dumpSha256: DUMP_SHA, encryptedSha256: ENC_SHA });
    expect(res.ok).toBe(true);
    expect(res.diffs).toEqual([]);
  });

  it("a mismatching dump checksum is reported even when the counts match", () => {
    const res = verifyManifest(manifest, EXPECTED, { dumpSha256: "c".repeat(64) });
    expect(res.ok).toBe(false);
    expect(res.diffs).toEqual([{ table: "dump_sha256", expected: DUMP_SHA, actual: "c".repeat(64) }]);
  });

  it("a mismatching encrypted checksum is reported", () => {
    const res = verifyManifest(manifest, EXPECTED, { encryptedSha256: "d".repeat(64) });
    expect(res.ok).toBe(false);
    expect(res.diffs[0]?.table).toBe("encrypted_sha256");
  });

  it("omitted checksums are not checked (no value supplied → no claim made)", () => {
    expect(verifyManifest(manifest, EXPECTED).ok).toBe(true);
    expect(verifyManifest(manifest, EXPECTED, {}).diffs).toEqual([]);
  });

  it("compares checksums case-insensitively (sha256sum prints lower case, a manifest may carry upper)", () => {
    expect(verifyManifest(manifest, EXPECTED, { dumpSha256: DUMP_SHA.toUpperCase() }).ok).toBe(true);
  });
});

describe("formatDiffs — a human can read the failure", () => {
  it("renders a table with expected and actual columns", () => {
    const text = formatDiffs([
      { table: "alerts", expected: 5, actual: 6 },
      { table: "verdict_outcomes", expected: 10, actual: null },
    ]);
    expect(text).toContain("alerts");
    expect(text).toMatch(/\b5\b/);
    expect(text).toMatch(/\b6\b/);
    // null is rendered as a missing value, never as 0.
    expect(text).toMatch(/verdict_outcomes.*missing|missing.*verdict_outcomes/);
    expect(text).not.toMatch(/verdict_outcomes\s+10\s+0\b/);
  });

  it("empty diffs render an empty table body", () => {
    expect(formatDiffs([])).not.toContain("alerts");
  });
});

describe("verifyManifest.mjs CLI", () => {
  function run(args: string[]) {
    return spawnSync(process.execPath, [join(process.cwd(), "scripts/ci/backup/verifyManifest.mjs"), ...args], {
      encoding: "utf8",
    });
  }

  function scratch(fn: (dir: string) => void) {
    const dir = mkdtempSync(join(tmpdir(), "verify-manifest-"));
    try {
      fn(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it("exits 0 on an exact match", () => {
    scratch((dir) => {
      const manifest = join(dir, "m.json");
      const counts = join(dir, "c.json");
      writeFileSync(manifest, JSON.stringify({ schema_version: 1, row_counts: EXPECTED }));
      writeFileSync(counts, JSON.stringify(EXPECTED));
      const r = run([manifest, counts]);
      expect(r.status).toBe(0);
      expect(r.stdout).toMatch(/PASS/);
    });
  });

  it("exits 1 with a readable diff table on any mismatch", () => {
    scratch((dir) => {
      const manifest = join(dir, "m.json");
      const counts = join(dir, "c.json");
      writeFileSync(manifest, JSON.stringify({ schema_version: 1, row_counts: EXPECTED }));
      writeFileSync(counts, JSON.stringify({ ...EXPECTED, alerts: 6, verdict_outcomes: 9 }));
      const r = run([manifest, counts]);
      expect(r.status).toBe(1);
      expect(r.stdout + r.stderr).toMatch(/FAIL/);
      expect(r.stdout + r.stderr).toMatch(/alerts/);
      expect(r.stdout + r.stderr).toMatch(/verdict_outcomes/);
    });
  });

  it("exits 1 when a supplied checksum disagrees with the manifest", () => {
    scratch((dir) => {
      const manifest = join(dir, "m.json");
      const counts = join(dir, "c.json");
      writeFileSync(manifest, JSON.stringify({ schema_version: 1, row_counts: EXPECTED, dump_sha256: "a".repeat(64) }));
      writeFileSync(counts, JSON.stringify(EXPECTED));
      const bad = run([manifest, counts, "--dump-sha256", "f".repeat(64)]);
      expect(bad.status).toBe(1);
      const good = run([manifest, counts, "--dump-sha256", "a".repeat(64)]);
      expect(good.status).toBe(0);
    });
  });

  it("exits 2 (usage) without exactly two file arguments", () => {
    const r = run([]);
    expect(r.status).toBe(2);
  });
});

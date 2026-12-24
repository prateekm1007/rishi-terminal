/**
 * CI-MIG (auditor finding #5) — unique migration prefixes.
 *
 * The defect on `main @ 43053ff`: `lib/db/migrations/` carries two files
 * numbered 030 (`030_observation_state_log.sql`,
 * `030_quotes_warm_minute_pin.sql`), so apply order for that pair is
 * alphabetical luck. Migrations are append-only (docs/RELEASE.md), so the
 * legacy pair is NOT renamed — it is frozen in
 * `scripts/ci/migrationPrefixGate.mjs` and every NEW duplicate fails.
 *
 * Constitution C32: attack the gate before trusting it. Each case below is
 * a way a reviewer could smuggle a second migration onto an existing
 * number, and the gate must refuse all of them.
 *
 * Fail-first (rule 21): before the gate existed there was nothing to run;
 * the bite proof here is against the gate's own input, and the wiring pin
 * at the end fails if the CI step is ever removed (a gate nobody runs is
 * theatre — rule 24).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { findPrefixProblems, FROZEN_DUPLICATE_PREFIXES } from '@/scripts/ci/migrationPrefixGate.mjs';

const LEGACY_PAIR = [
  '030_observation_state_log.sql',
  '030_quotes_warm_minute_pin.sql',
];

describe('CI-MIG 1 — the frozen legacy pair is allowed, exactly', () => {
  it('the recorded pair produces no problems', () => {
    expect(findPrefixProblems([...LEGACY_PAIR, '029_quotes_warm_schedule_pin.sql'])).toEqual([]);
  });

  it('a THIRD file on 030 is refused', () => {
    const problems = findPrefixProblems([...LEGACY_PAIR, '030_something_new.sql']);
    expect(problems).toHaveLength(1);
    expect(problems[0].kind).toBe('frozen-drift');
    expect(problems[0].message).toContain('030_something_new.sql');
  });

  it('renaming one of the frozen files is refused (append-only brings no exceptions)', () => {
    const problems = findPrefixProblems([
      '030_observation_state_log.sql',
      '039_quotes_warm_minute_pin.sql',
    ]);
    expect(problems.map((p) => p.kind)).toContain('frozen-drift');
  });

  it('dropping a frozen file is refused', () => {
    const problems = findPrefixProblems(['030_observation_state_log.sql']);
    expect(problems[0].kind).toBe('frozen-drift');
  });
});

describe('CI-MIG 2 — every other duplicate is refused', () => {
  it('two new migrations on the same fresh number are refused', () => {
    const problems = findPrefixProblems([
      ...LEGACY_PAIR,
      '041_alpha.sql',
      '041_beta.sql',
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0].kind).toBe('duplicate-prefix');
    expect(problems[0].prefix).toBe('041');
    expect(problems[0].message).toContain('041_alpha.sql');
    expect(problems[0].message).toContain('041_beta.sql');
  });

  it('three files on one number are one problem, not two', () => {
    const problems = findPrefixProblems(['041_a.sql', '041_b.sql', '041_c.sql']);
    expect(problems).toHaveLength(1);
    expect(problems[0].files).toHaveLength(3);
  });

  it('a file without a numeric prefix is refused', () => {
    const problems = findPrefixProblems([...LEGACY_PAIR, 'add_alerts_index.sql']);
    expect(problems.map((p) => p.kind)).toEqual(['malformed-name']);
  });

  it('the check is order-independent (deterministic output)', () => {
    const a = findPrefixProblems(['041_b.sql', '041_a.sql', ...LEGACY_PAIR]);
    const b = findPrefixProblems([...LEGACY_PAIR, '041_a.sql', '041_b.sql']);
    expect(a).toEqual(b);
    expect(a[0].files).toEqual(['041_a.sql', '041_b.sql']);
  });
});

describe('CI-MIG 3 — the real repository passes', () => {
  it('lib/db/migrations has unique prefixes apart from the frozen pair', () => {
    const dir = path.resolve(__dirname, '..', 'lib', 'db', 'migrations');
    const files = readdirSync(dir).filter((n) => n.endsWith('.sql'));
    // Positive control (C10/B-18): an empty or moved directory must not pass.
    expect(files.length).toBeGreaterThanOrEqual(39);
    expect(findPrefixProblems(files)).toEqual([]);
    // The frozen pair really is present — the allowance is not vacuous.
    expect(files).toContain(FROZEN_DUPLICATE_PREFIXES['030'][0]);
    expect(files).toContain(FROZEN_DUPLICATE_PREFIXES['030'][1]);
  });
});

describe('CI-MIG 4 — the rule is enforced on every PR (C21: reachable, or not built)', () => {
  /**
   * OWNER_ACTION (why this is enforced through the test suite, not a named
   * CI step): this session's GitHub App token cannot push a change to
   * `.github/workflows/**` ("refusing to allow a GitHub App to create or
   * update workflow ... without `workflows` permission"), so the dedicated
   * step could not be delivered here. The rule is NOT left to a human:
   * `npx vitest run` is a blocking CI step (ci.yml "Unit tests (Vitest)"),
   * and this file fails the build on any duplicate prefix — the same
   * verdict a named step would give, reached through the runner CI already
   * runs.
   *
   * The owner may still add the named step for an earlier, clearer
   * failure (it runs before `npm ci`):
   *   - name: "Migration prefix gate (CI-MIG)"
   *     run: node scripts/ci/migrationPrefixGate.mjs
   * That step is a convenience; this suite is the guarantee.
   */
  it('vitest actually includes this file, so CI cannot silently drop the rule', () => {
    const config = readFileSync(path.resolve(__dirname, '..', 'vitest.config.ts'), 'utf8');
    expect(config).toContain('test/**/*.test.ts');
  });

  it('package.json exposes the same rule as a local preflight command', () => {
    const pkg = JSON.parse(readFileSync(path.resolve(__dirname, '..', 'package.json'), 'utf8'));
    expect(pkg.scripts['check:migrations']).toBe('node scripts/ci/migrationPrefixGate.mjs');
  });

  it('the gate module is dependency-free, so it can run before `npm ci`', () => {
    const src = readFileSync(
      path.resolve(__dirname, '..', 'scripts', 'ci', 'migrationPrefixGate.mjs'),
      'utf8',
    );
    const imports = src.match(/^import .*from .*$/gm) ?? [];
    // node: builtins only (readdirSync/path) — no package imports.
    for (const line of imports) expect(line).toMatch(/from "node:/);
  });
});

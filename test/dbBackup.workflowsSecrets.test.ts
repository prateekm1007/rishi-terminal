/**
 * dbBackup.workflowsSecrets — C23 hygiene for the backup workflows.
 *
 * db-backup.yml and db-restore-drill.yml hold production secrets: a
 * database connection URL, an age private key, storage credentials. The
 * rule (Constitution C23) is mechanical and this test is the mechanism:
 *   - secrets are referenced ONLY by name, individually, from a fixed list;
 *   - nothing is serialized (`toJSON(`), no shell trace, no environment dump;
 *   - permissions are read-only, everywhere;
 *   - an artifact carries only the encrypted file, its manifest and the
 *     drill report — never a plaintext dump — and always expires.
 *
 * The first test is the positive control on the REAL files. The rest are
 * negative controls on deliberately bad snippets: a gate that cannot fail
 * on `toJSON(secrets)` is not a gate (C5). The raw RED of this gate on a
 * bad workflow is in the PR evidence (11 problems, exit 1).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BACKUP_ALLOWED_SECRETS,
  GATED_WORKFLOWS,
  SECRET_VARIABLES,
  auditBackupWorkflows,
  auditShellSecrets,
  auditWorkflowSecrets,
  expressions,
  parseWorkflow,
} from "../scripts/ci/backup/workflowSecretAudit.mjs";

const WF_DIR = join(process.cwd(), ".github", "workflows");
const FILES = GATED_WORKFLOWS.map((f) => join(WF_DIR, f));
const NAMED = new Set(BACKUP_ALLOWED_SECRETS);

type Step = { name?: string; uses?: string; with?: Record<string, unknown>; run?: string };
type Job = { permissions?: unknown; steps?: Step[] };
type Workflow = {
  name: string;
  permissions?: Record<string, string>;
  jobs: Record<string, Job>;
};

const textOf = (i: 0 | 1) => readFileSync(FILES[i], "utf8");
const docOf = (i: 0 | 1): Workflow => parseWorkflow(textOf(i)) as Workflow;

/** Every `${{ … }}` in both workflow files. */
function allExpressions(): string[] {
  return [...textOf(0).matchAll(/\$\{\{([\s\S]*?)\}\}/g), ...textOf(1).matchAll(/\$\{\{([\s\S]*?)\}\}/g)].map(
    (m) => m[1].trim(),
  );
}

/** Every `secrets.NAME` reference in both workflow files. */
function secretRefs(): string[] {
  const refs: string[] = [];
  for (const e of allExpressions()) {
    for (const m of e.matchAll(/\bsecrets\s*\.\s*([A-Za-z0-9_]+)/g)) refs.push(m[1]);
  }
  return refs;
}

describe("the two backup workflows reference secrets by name only (C23)", () => {
  it("positive control: both files exist and parse as workflows", () => {
    for (const f of FILES) {
      const doc = parseWorkflow(readFileSync(f, "utf8")) as Workflow;
      expect(doc.name).toMatch(/^db-(backup|restore-drill)$/);
      expect(doc.jobs).toBeTypeOf("object");
    }
  });

  it("names are on the fixed allow-list, and the list is exactly what the scripts read", () => {
    expect([...BACKUP_ALLOWED_SECRETS].sort()).toEqual(
      [
        "PROD_DB_BACKUP_URL",
        "BACKUP_AGE_RECIPIENT",
        "BACKUP_AGE_IDENTITY",
        "BACKUP_S3_BUCKET",
        "BACKUP_S3_ENDPOINT",
        "BACKUP_S3_ACCESS_KEY_ID",
        "BACKUP_S3_SECRET_ACCESS_KEY",
      ].sort(),
    );
    const refs = secretRefs();
    expect(refs.length).toBeGreaterThan(0);
    expect(new Set(refs)).toEqual(NAMED);
  });

  it("no `toJSON(` anywhere in either file", () => {
    expect(textOf(0)).not.toMatch(/toJSON\s*\(/);
    expect(textOf(1)).not.toMatch(/toJSON\s*\(/);
  });

  it("every `${{ secrets.` is followed by a named allow-listed secret — never `secrets[`, never bare `secrets`", () => {
    for (const e of allExpressions()) {
      for (const m of e.matchAll(/\bsecrets\b(\s*\.?\s*([A-Za-z0-9_]+)?|\s*\[[^\]]*\])?/g)) {
        if (m[0].includes("[")) throw new Error(`dynamic secrets access in expression '${e}'`);
        expect(m[2]).toBeDefined();
        expect(NAMED.has(m[2] as string)).toBe(true);
      }
    }
    for (const i of [0, 1] as const) expect(textOf(i)).not.toMatch(/secrets\s*\[/);
  });

  it("no `set -x`, no `bash -x`, no `printenv`, no `env |` in either file", () => {
    for (const i of [0, 1] as const) {
      expect(textOf(i)).not.toMatch(/\bset\s+-[a-z]*x\b/);
      expect(textOf(i)).not.toMatch(/\b(bash|sh)\s+-[a-z]*x\b/);
      expect(textOf(i)).not.toMatch(/\bprintenv\b/);
      expect(textOf(i)).not.toMatch(/\benv\s+\|/);
    }
  });

  it("permissions.contents is 'read' at workflow level and nothing wider anywhere", () => {
    for (const i of [0, 1] as const) {
      const doc = docOf(i);
      expect(doc.permissions?.contents).toBe("read");
      for (const level of Object.values(doc.permissions ?? {})) expect(["read", "none"]).toContain(level);
      for (const [jobName, job] of Object.entries(doc.jobs)) {
        if (job.permissions === undefined) continue;
        const p = job.permissions as Record<string, string>;
        for (const [scope, level] of Object.entries(p)) {
          expect(["contents", "actions"]).toContain(scope);
          expect(["read", "none"]).toContain(level);
        }
        expect(jobName).toBeTruthy();
      }
    }
  });

  it("the private key is read by the drill only, never by the backup job", () => {
    const refsIn = (i: 0 | 1) =>
      [...textOf(i).matchAll(/\$\{\{[\s\S]*?\}\}/g)].join("\n").match(/\bsecrets\s*\.\s*([A-Za-z0-9_]+)/g) ?? [];
    expect(refsIn(0)).not.toContain("secrets.BACKUP_AGE_IDENTITY");
    expect(refsIn(1)).toContain("secrets.BACKUP_AGE_IDENTITY");
    expect(refsIn(0)).toContain("secrets.PROD_DB_BACKUP_URL");
  });

  it("every upload-artifact step carries only .age / manifest / drill-report paths and a retention", () => {
    for (const i of [0, 1] as const) {
      const doc = docOf(i);
      let uploads = 0;
      for (const job of Object.values(doc.jobs)) {
        for (const step of job.steps ?? []) {
          if (!step.uses?.includes("actions/upload-artifact@")) continue;
          uploads += 1;
          const w = (step.with ?? {}) as Record<string, string>;
          const lines = (w.path ?? "").split("\n").map((s) => s.trim().replace(/^\.\//, "")).filter(Boolean);
          expect(lines.length).toBeGreaterThan(0);
          for (const line of lines) {
            expect(line).not.toMatch(/\.dump$/);
            expect(line).toMatch(/(\.age|backup-manifest\.json|drill-report\*?\.json)$/);
            // A bare directory would upload whatever lands in it.
            expect(line.endsWith("/")).toBe(false);
          }
          expect(Number(w["retention-days"])).toBeGreaterThan(0);
          expect(w["if-no-files-found"]).toBe("error");
        }
      }
      expect(uploads).toBeGreaterThan(0);
    }
  });

  it("the backup artifact names the run id and keeps 30 days; the drill report keeps 90", () => {
    const backup = docOf(0);
    const up = (backup.jobs.backup?.steps ?? []).find((s) => s.uses?.includes("upload-artifact@"));
    expect(up?.with?.name).toBe("rishi-db-backup-${{ github.run_id }}");
    expect(up?.with?.["retention-days"]).toBe(30);
    const drill = docOf(1);
    const up90 = (drill.jobs.drill?.steps ?? []).find((s) => s.uses?.includes("upload-artifact@"));
    expect(up90?.with?.["retention-days"]).toBe(90);
  });
});

describe("workflowSecretAudit — the gate, on bad snippets (it must bite)", () => {
  const BAD = `name: bad
on:
  schedule:
    - cron: "0 */6 * * *"
permissions:
  contents: write
jobs:
  backup:
    runs-on: ubuntu-latest
    permissions:
      actions: write
    steps:
      - run: |
          set -x
          echo '\${{ toJSON(secrets) }}'
          echo '\${{ secrets[inputs.which] }}'
          echo '\${{ secrets.NOT_ON_THE_LIST }}'
          printenv
      - name: Upload
        uses: actions/upload-artifact@v4
        with:
          name: leak
          path: backup-out/
`;

  const kinds = (text: string) => auditWorkflowSecrets(text, "bad.yml").problems.map((p) => p.kind);

  it("reports every violation class on the deliberately bad workflow", () => {
    const res = auditWorkflowSecrets(BAD, "bad.yml");
    expect(res.ok).toBe(false);
    expect(res.problems.map((p) => p.kind)).toEqual(
      expect.arrayContaining(["trace", "serialize", "secrets-context", "secret-name", "permissions", "artifact"]),
    );
    expect(kinds(BAD).filter((k) => k === "artifact").length).toBe(2); // bare directory, no retention
  });

  it("bites on each class alone", () => {
    const good = `name: g
on: push
permissions:
  contents: read
jobs:
  a:
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`;
    expect(auditWorkflowSecrets(good, "g.yml")).toEqual({ ok: true, problems: [] });

    const withExpr = (expr: string) => good.replace("echo ok", `echo '\${{ ${expr} }}'`);
    expect(kinds(withExpr("toJSON(secrets)"))).toContain("serialize");
    expect(kinds(withExpr("secrets[inputs.x]"))).toContain("secrets-context");
    expect(kinds(withExpr("secrets"))).toContain("secrets-context");
    expect(kinds(withExpr("secrets.SOMETHING_ELSE"))).toContain("secret-name");
    expect(kinds(withExpr("secrets.PROD_DB_BACKUP_URL"))).toEqual([]);
    expect(kinds(good.replace("echo ok", "set -x"))).toEqual(["trace"]);
    expect(kinds(good.replace("echo ok", "printenv"))).toEqual(["trace"]);
    expect(kinds(good.replace("echo ok", "env | grep AWS"))).toEqual(["trace"]);
    // A comment carrying the trace command is indistinguishable to a reviewer.
    expect(kinds(good.replace("echo ok", "# set -x"))).toEqual(["trace"]);
    expect(kinds(good.replace("contents: read", "contents: write"))).toEqual([
      "permissions",
      "permissions",
    ]);
    expect(kinds(good.replace("steps:", "permissions:\n      actions: write\n    steps:"))).toContain("permissions");
  });

  it("bites on an artifact that would upload a plaintext dump, a bare directory or never expire", () => {
    const upload = (withBlock: string) => `name: g
on: push
permissions:
  contents: read
jobs:
  a:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/upload-artifact@v4
        with:
          ${withBlock}
`;
    const twoLines = "path: |-\n            backup-out/x.age\n            backup-out/backup-manifest.json\n          retention-days: 30\n";
    expect(kinds(upload(twoLines))).toEqual([]);
    expect(kinds(upload("path: backup-out/out.dump\n          retention-days: 30\n"))).toEqual(["artifact"]);
    expect(kinds(upload("path: backup-out/\n          retention-days: 30\n"))).toEqual(["artifact"]);
    expect(kinds(upload("path: backup-out/x.age\n          retention-days: 0\n"))).toEqual(["artifact"]);
    expect(kinds(upload("path: backup-out/x.age\n"))).toEqual(["artifact"]);
    // A directory named like an archive is still a directory.
    expect(kinds(upload("path: backup-out/x.age/\n          retention-days: 30\n"))).toEqual(["artifact"]);
  });

  it("the real files are clean", () => {
    expect(auditBackupWorkflows()).toEqual({ ok: true, problems: [] });
  });

  it("the shell scripts under scripts/ci/backup never trace and never echo a secret variable", () => {
    const dir = join(process.cwd(), "scripts", "ci", "backup");
    const scripts = readdirSync(dir).filter((f) => f.endsWith(".sh"));
    expect(scripts.length).toBeGreaterThanOrEqual(4);
    const all = scripts.map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
    for (const f of scripts) {
      const text = readFileSync(join(dir, f), "utf8");
      expect(auditShellSecrets(text, f)).toEqual({ ok: true, problems: [] });
    }
    // Every script-side secret variable the audit knows is one the scripts read.
    for (const v of ["PROD_DB_BACKUP_URL", "DRILL_TARGET_URL", "BACKUP_AGE_IDENTITY", "BACKUP_AGE_RECIPIENT"]) {
      expect(SECRET_VARIABLES).toContain(v);
      expect(new RegExp(`\\$\\{?${v}\\b`).test(all)).toBe(true);
    }
    expect(auditShellSecrets('#!/usr/bin/env bash\nset -x\necho "$PROD_DB_BACKUP_URL"\n', "bad.sh").problems.map((p) => p.kind)).toEqual([
      "trace",
      "echo",
    ]);
  });

  it("expressions() extracts every `${{ … }}` from a workflow", () => {
    expect(expressions("a ${{ x.y }} b\n${{ secrets.A }} c")).toEqual(["x.y", "secrets.A"]);
  });
});

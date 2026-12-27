/**
 * WORKFLOW-SHAPE — the gate that would have caught the broken quotes-warm.
 *
 * Evidence for the defect this pins (2026-12-27): every scheduled
 * `quotes-warm` run for days failed within seconds. The file had a step
 * fragment sitting between `on:` and `concurrency:` — a `- name: … / run: …`
 * list with no `jobs:` parent — so GitHub could not parse it, while a human
 * reading the top of the file still saw `name:`, `on:`, `jobs:`. The quote
 * cache was not being warmed and nothing in CI looked at the workflows.
 *
 * The first test is the positive control: the REAL workflow directory must
 * pass. The rest are the negatives that make the control meaningful — a gate
 * that cannot fail is not a gate (C5).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  BASELINE_PATH,
  lintWorkflow,
  lintWorkflowDir,
  readBaseline,
} from "../scripts/ci/workflowLint.mjs";

const BROKEN_QUOTES_WARM = `name: quotes-warm

on:
  schedule:
    - cron: "7-52/15 3-10 * * 1-5"
  workflow_dispatch: {}

      - name: Index strip ingest
        run: |
          echo hello

concurrency:
  group: quotes-warm
`;

const GOOD = `name: ok

on:
  push:

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        name: checkout
      - name: run it
        run: echo ok
`;

describe("workflow shape gate", () => {
  it("passes on the real .github/workflows directory", () => {
    const res = lintWorkflowDir(join(process.cwd(), ".github", "workflows"));
    expect(res.files.length).toBeGreaterThan(0);
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    // Any file that is allowed to be broken must be listed WITH a reason and
    // an owner action — an unexplained allowlist entry is how a gate dies.
    for (const a of res.allowed) {
      const entry = readBaseline().knownBroken.find(
        (e: { file: string; reason: string; ownerAction: string }) => e.file === a.file,
      );
      expect(entry, `${a.file} is allowlisted without a baseline entry`).toBeTruthy();
      expect(entry.reason.length).toBeGreaterThan(40);
      expect(entry.ownerAction.length).toBeGreaterThan(40);
    }
  });

  it("allowlists only files that are actually broken, and says so when one is fixed", () => {
    const baseline = readBaseline();
    for (const entry of baseline.knownBroken) {
      // A baselined file that passes must surface as STALE (so the entry gets
      // deleted) — never as a silent no-op.
      const res = lintWorkflowDir(join(process.cwd(), ".github", "workflows"));
      const stale = res.stale.join("\n");
      if (res.allowed.some((a) => a.file === entry.file)) return; // still broken: fine
      expect(stale).toContain(entry.file);
    }
  });

  it("fails on a NEW broken workflow that is not in the allowlist", () => {
    const baseline = readBaseline();
    // Simulate the real directory: the allowlisted file is forgiven, a new
    // one is not. Driven through lintWorkflowDir with an empty allowlist.
    const res = lintWorkflowDir(join(process.cwd(), ".github", "workflows"), {
      baseline: { knownBroken: [] },
    });
    expect(baseline.knownBroken.length).toBeGreaterThan(0); // the premise
    expect(res.ok).toBe(false);
    expect(res.allowed).toEqual([]);
    expect(res.errors.join("\n")).toContain("quotes-warm.yml");
  });

  it("the repair published in docs/OPS_QUOTES_WARM_REPAIR.md actually passes", () => {
    // The repair cannot be pushed from an agent branch (the GitHub App lacks
    // the `workflows` permission), so it is published as a document — and the
    // document is verified here. A repair that stops being valid fails CI
    // instead of quietly rotting.
    const doc = readFileSync(
      join(process.cwd(), "docs", "OPS_QUOTES_WARM_REPAIR.md"),
      "utf8",
    );
    const blocks = [...doc.matchAll(/```yaml\n([\s\S]*?)```/g)].map((m) => m[1]);
    expect(blocks.length).toBe(1);
    const repair = lintWorkflow(blocks[0], "quotes-warm.yml (from the repair doc)");
    expect(repair.errors).toEqual([]);
    expect(repair.ok).toBe(true);
    // And it really is the warmer: the cron, the paced slices and both legs.
    expect(blocks[0]).toContain("name: quotes-warm");
    expect(blocks[0]).toContain("workflow_dispatch");
    expect(blocks[0]).toContain("Index strip ingest");
    expect(blocks[0]).toContain("Warm the quote cache");
  });

  it("passes on a well-formed workflow", () => {
    expect(lintWorkflow(GOOD, "good.yml")).toEqual({ ok: true, errors: [] });
  });

  it("fails on the exact quotes-warm defect: a step fragment outside jobs", () => {
    const res = lintWorkflow(BROKEN_QUOTES_WARM, "quotes-warm.yml");
    expect(res.ok).toBe(false);
    // The fragment's own first key surfaces at the top level — this is the
    // signal a reviewer cannot get by eyeballing the file.
    expect(res.errors.join("\n")).toMatch(/top-level key|does not parse/);
  });

  it("fails when a job has no steps", () => {
    const res = lintWorkflow("name: x\non: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n", "x.yml");
    expect(res.ok).toBe(false);
    expect(res.errors.join("\n")).toContain("no non-empty `steps:` list");
  });

  it("fails on a step with neither run nor uses, and on one with both", () => {
    const neither = "name: x\non: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - name: nothing\n";
    const both =
      "name: x\non: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - name: two\n        run: echo hi\n        uses: actions/checkout@v4\n";
    expect(lintWorkflow(neither, "a.yml").errors.join("\n")).toContain("exactly one of");
    expect(lintWorkflow(both, "b.yml").errors.join("\n")).toContain("exactly one of");
  });

  it("fails on a repeated step name in one job", () => {
    const dup =
      "name: x\non: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - name: same\n        run: echo 1\n      - name: same\n        run: echo 2\n";
    expect(lintWorkflow(dup, "c.yml").errors.join("\n")).toContain("repeats the step name");
  });

  it("fails on a file that is not YAML at all", () => {
    expect(lintWorkflow("name: [unclosed\n", "d.yml").ok).toBe(false);
  });

  it("the baseline file itself is valid JSON with the documented shape", () => {
    const raw = readFileSync(join(process.cwd(), BASELINE_PATH), "utf8");
    const parsed = JSON.parse(raw);
    expect(typeof parsed.note).toBe("string");
    expect(Array.isArray(parsed.knownBroken)).toBe(true);
  });

  it("every checked-in workflow is a real file with a name and a trigger", () => {
    // Belt and braces: read them directly so a future refactor of the linter
    // that stops actually reading files cannot make the gate vacuous.
    const dir = join(process.cwd(), ".github", "workflows");
    const names = readdirSync(dir).filter((f) => f.endsWith(".yml"));
    expect(names.length).toBeGreaterThanOrEqual(7);
    for (const f of names) {
      const text = readFileSync(join(dir, f), "utf8");
      expect(text).toMatch(/^name: /m);
      expect(text).toMatch(/^on:/m);
    }
  });
});

/**
 * ECS DEPLOY PATH FILTER — one definition of what does not deploy to ECS.
 *
 * Evidence for the defect this pins (audit 2026-12-30): after FD-34,
 * `.github/workflows/deploy-aws-ecs.yml` became the only production deploy
 * path, and it triggered on EVERY push to main. The docs-only merges #669
 * (06:11Z) and #666 (06:41Z) each built an image and rolled the service
 * (deploy-aws-ecs runs 52692594459 and 52696660042), while the C8 cadence
 * gate exempts exactly those merges because "the ignored build step skips
 * them" — true on Vercel, false on ECS.
 *
 * The first test is the positive control (the real workflow passes). The
 * second is the fail-first proof: the workflow as it stood on main at
 * 58d4acf1 — no `paths` filter — is rejected. The rest pin the policy and
 * its one deliberate difference from the C8 scope. A gate that cannot fail is
 * not a gate (C5); a file guard must bite on its own renamed or edited
 * subject (C32).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
  checkDeployEcsWorkflow,
  ECS_DEPLOY_PATHS,
  matchesGitHubPaths,
  pushPathsFilter,
  pushTriggersDeploy,
} from "../scripts/ci/deployEcsPaths.mjs";
import { lintWorkflowDir } from "../scripts/ci/workflowLint.mjs";

const REAL_WORKFLOW = readFileSync(join(process.cwd(), ".github", "workflows", "deploy-aws-ecs.yml"), "utf8");

/** deploy-aws-ecs.yml's trigger block as it stood on main at 58d4acf1 (before this change). */
const WORKFLOW_BEFORE_FIX = `name: deploy-aws-ecs

on:
  push:
    branches: [main]
  workflow_dispatch: {}

permissions:
  id-token: write
  contents: read

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
`;

const SKIP = "skip";
const DEPLOY = "deploy";
type Call = typeof SKIP | typeof DEPLOY;

const POLICY: Array<[path: string, expected: Call, why: string]> = [
  ["README.md", SKIP, "markdown at the root"],
  ["a/b/c/notes.md", SKIP, "markdown at depth"],
  ["docs/evidence/round1/a.md", SKIP, "evidence under docs/"],
  ["docs/RELEASE.md", SKIP, "docs/"],
  ["scripts/ci/deployCadence.mjs", SKIP, "CI-only script"],
  ["artifacts/phase6/a.json", SKIP, "evidence artifact"],
  [".github/workflows/ci.yml", SKIP, "workflow-only change"],
  ["docs/methodology/charlie-munger.md", DEPLOY, "baked into the image at build time"],
  ["app/page.tsx", DEPLOY, "app code"],
  ["lib/lab/resilience.ts", DEPLOY, "library code"],
  ["components/v81/Bento.tsx", DEPLOY, "component"],
  ["test/deployEcsPaths.test.ts", SKIP, "test/ is in the skip scope since 2026-12-31 (founder order item 3): a test-only PR deploys nothing — #708/#710 each rolled ECS before this"],
  ["scripts/probe.mjs", DEPLOY, "scripts/ but outside scripts/ci — NOT in the C8 skip scope"],
  ["Dockerfile", DEPLOY, "image definition"],
  ["package.json", DEPLOY, "manifest"],
  ["public/logo.svg", DEPLOY, "static asset"],
  ["data/security-master/populate.sql", DEPLOY, "data"],
];

describe("ECS deploy path filter", () => {
  it("positive control: the real deploy-aws-ecs.yml carries the filter and passes the policy check", () => {
    expect(pushPathsFilter(REAL_WORKFLOW)).toEqual([...ECS_DEPLOY_PATHS]);
    const res = checkDeployEcsWorkflow(REAL_WORKFLOW);
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
  });

  it("FAIL-FIRST: the workflow as it stood on main (no paths filter) is rejected — every push deployed", () => {
    const res = checkDeployEcsWorkflow(WORKFLOW_BEFORE_FIX);
    expect(res.ok).toBe(false);
    expect(res.errors.join("\n")).toContain("has no `on.push.paths` filter");
    // and it really did deploy for a docs-only push:
    expect(pushTriggersDeploy(["docs/RELEASE.md"], pushPathsFilter(WORKFLOW_BEFORE_FIX) ?? ["**"])).toBe(true);
  });

  it("a filter that drifts from ECS_DEPLOY_PATHS is rejected — including the methodology re-include dropped", () => {
    const withoutMethodology = REAL_WORKFLOW.replace('      - "docs/methodology/**"\n', "");
    expect(withoutMethodology).not.toBe(REAL_WORKFLOW);
    const res = checkDeployEcsWorkflow(withoutMethodology);
    expect(res.ok).toBe(false);
    expect(res.errors.join("\n")).toContain("would NOT deploy a production change to docs/methodology/charlie-munger.md");
  });

  it("a renamed copy of the workflow is still caught by the directory lint (C32 — file guards must bite)", () => {
    const dir = mkdtempSync(join(tmpdir(), "ecs-paths-"));
    try {
      writeFileSync(join(dir, "deploy-aws-ecs.yml"), WORKFLOW_BEFORE_FIX);
      const broken = lintWorkflowDir(dir);
      expect(broken.ok).toBe(false);
      expect(broken.errors.join("\n")).toContain("deploy-aws-ecs.yml: has no `on.push.paths` filter");
      writeFileSync(join(dir, "deploy-aws-ecs.yml"), REAL_WORKFLOW);
      expect(lintWorkflowDir(dir).ok).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("policy table: what deploys to ECS and what does not", () => {
    for (const [path, expected, why] of POLICY) {
      const actual = pushTriggersDeploy([path]) ? DEPLOY : SKIP;
      expect(actual, `${path} — ${why}`).toBe(expected);
    }
  });

  it("a mixed push deploys — one production file is enough; a push of only skipped files does not", () => {
    expect(pushTriggersDeploy(["docs/a.md", "app/page.tsx", "README.md"])).toBe(true);
    expect(pushTriggersDeploy(["docs/a.md", "scripts/ci/x.mjs", ".github/workflows/ci.yml", "README.md"])).toBe(false);
  });

  it("GitHub order semantics: the last matching pattern wins", () => {
    expect(matchesGitHubPaths("docs/methodology/a.md", ["**", "!docs/**", "docs/methodology/**"])).toBe(true);
    expect(matchesGitHubPaths("docs/evidence/a.md", ["**", "!docs/**", "docs/methodology/**"])).toBe(false);
    // same patterns, order swapped — the re-include is undone by the later negative
    expect(matchesGitHubPaths("docs/methodology/a.md", ["**", "docs/methodology/**", "!docs/**"])).toBe(false);
    expect(matchesGitHubPaths("README.md", ["**", "!**/*.md"])).toBe(false);
    // a path no pattern mentions is included — a skip gate never guesses
    expect(matchesGitHubPaths("anything/at/all.bin", ["!docs/**"])).toBe(true);
  });
});

describe("one definition, two consumers: the ECS filter and the C8 deploy-skip scope", () => {
  // The C8 gate's pathspecs, read from the gate's own source so this test
  // follows the real definition instead of a copy of it.
  const cadenceSrc = readFileSync(join(process.cwd(), "scripts", "ci", "deployCadence.mjs"), "utf8");
  const skipLiteral = /const SKIP_PATHS = \[([^\]]*)\];/.exec(cadenceSrc);
  if (!skipLiteral) throw new Error("SKIP_PATHS literal not found in scripts/ci/deployCadence.mjs — update this test");
  const SKIP_PATHS = skipLiteral[1].split(",").map((s) => s.trim().replace(/^"|"$/g, "")).filter(Boolean);

  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "ecs-c8-parity-"));
    for (const [p] of POLICY) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), "x\n");
    }
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: dir });
    execFileSync("git", ["add", "-A"], { cwd: dir });
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("every path decides the same way as the C8 gate — except docs/methodology, which ECS deploys on purpose", () => {
    // exactly the command the gate runs (isProductionRelevant): diff, then the skip pathspecs
    const relevant = new Set(
      execFileSync("git", ["diff", "--cached", "--name-only", "--", ".", ...SKIP_PATHS], { cwd: dir, encoding: "utf8" })
        .split("\n")
        .filter(Boolean),
    );
    expect(relevant.size).toBeGreaterThan(0); // positive control: the diff is not empty
    for (const [p] of POLICY) {
      const c8SaysDeploy = relevant.has(p);
      const ecsSaysDeploy = pushTriggersDeploy([p]);
      const expected = c8SaysDeploy || p.startsWith("docs/methodology/");
      expect(ecsSaysDeploy, `${p}: C8=${c8SaysDeploy ? "deploy" : "skip"} ECS=${ecsSaysDeploy ? "deploy" : "skip"}`).toBe(expected);
    }
    // the one deliberate difference, stated once and asserted:
    expect(relevant.has("docs/methodology/charlie-munger.md")).toBe(false);
    expect(pushTriggersDeploy(["docs/methodology/charlie-munger.md"])).toBe(true);
  });
});

/**
 * post-deploy-smoke TRIGGER CONTRACT (task smoke762498 follow-up, founder
 * order post-#681): the live smoke must run after a SUCCESSFUL main-branch
 * `deploy-aws-ecs` workflow_run, check out and assert
 * `workflow_run.head_sha`, keep manual workflow_dispatch, and no longer use
 * the Vercel-centric deployment_status event (FD-34 made ECS canonical).
 *
 * Fail-first: this spec was added against the deployment_status version and
 * failed before the workflow was rewritten. It reads the real checked-in
 * YAML (no network) and also runs it through the shared workflow linter.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { lintWorkflow } from "../scripts/ci/workflowLint.mjs";

const WF_PATH = join(process.cwd(), ".github", "workflows", "post-deploy-smoke.yml");
const text = readFileSync(WF_PATH, "utf8");

describe("post-deploy-smoke trigger contract", () => {
  it("is parseable by the workflow linter", () => {
    const res = lintWorkflow(text, "post-deploy-smoke.yml");
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
  });

  it("triggers on workflow_run of the deploy-aws-ecs workflow", () => {
    expect(text).toMatch(/^on:/m);
    expect(text).toContain("workflow_run:");
    expect(text).toContain("deploy-aws-ecs");
    // completed event + success gate live in the job condition.
    expect(text).toContain("completed");
    expect(text).toMatch(/workflow_run\.conclusion\s*==\s*'success'/);
    expect(text).toMatch(/workflow_run\.head_branch\s*==\s*'main'/);
  });

  it("checks out and expects workflow_run.head_sha", () => {
    expect(text).toContain("github.event.workflow_run.head_sha");
    // The checkout ref must be the run's head SHA for workflow_run events.
    expect(text).toMatch(/ref:\s*\$\{\{[^}]*workflow_run\.head_sha/);
    // And the smoke must assert that same SHA against /api/version.
    expect(text).toContain('--expect-sha "$EXPECT"');
  });

  it("keeps manual workflow_dispatch", () => {
    expect(text).toContain("workflow_dispatch:");
    expect(text).toContain("expect_sha");
  });

  it("removed the deployment_status trigger entirely", () => {
    expect(text).not.toContain("deployment_status");
  });
});

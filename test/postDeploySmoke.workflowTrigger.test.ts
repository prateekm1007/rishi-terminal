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

  it("waits (bounded) for the live origin to serve the deployed SHA before the smoke runs (rollout race, 2026-12-31)", () => {
    // deploy-aws-ecs completes when the ECS service update is accepted; the new task
    // served ~5 minutes later on 2026-12-31 and the automatic smoke failed only on
    // `version — live sha <previous> != expected`. The wait must be bounded and must
    // not weaken the smoke: on timeout the smoke still runs and its own version check
    // reports the served SHA.
    expect(text).toMatch(/Wait for the live origin to serve the deployed SHA/);
    expect(text).toMatch(/curl[^\n]*\/api\/version/);
    expect(text).toMatch(/deadline=\$\(\(SECONDS \+ \$\{ROLLOUT_WAIT_SECONDS:-900\}\)\)/);
    expect(text).toContain('ROLLOUT_WAIT_SECONDS: "900"');
    expect(text).toContain('ROLLOUT_POLL_SECONDS: "20"');
    expect(text).toMatch(/sleep "\$\{ROLLOUT_POLL_SECONDS:-20\}"/);
    // the step runs for the automatic trigger ONLY (whole condition, not a substring)
    expect(text).toMatch(/\n        if: github\.event_name == 'workflow_run'\n/);
    expect(text).not.toMatch(/if: [^\n]*\|\|[^\n]*workflow_dispatch/);
    expect(text).toContain("rollout wait timed out after ${ROLLOUT_WAIT_SECONDS:-900}s");
    expect(text).toContain('--expect-sha "$EXPECT"');
    // the wait step is for the automatic trigger only; manual dispatch keeps its own contract
    expect(text).toMatch(/if: github\.event_name == 'workflow_run'/);
  });

  it("removed the deployment_status trigger entirely", () => {
    expect(text).not.toContain("deployment_status");
  });
});

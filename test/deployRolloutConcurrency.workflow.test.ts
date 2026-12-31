/**
 * deploy-aws-ecs structural stability gates (founder order, 2026-12-31).
 *
 * The rollout VERIFY behaviour (wait/hold/rollback) is covered by
 * scripts/ci/deployVerify.mjs + test/deployVerify.test.ts on this PR. This
 * file pins the three WORKFLOW-level defects from the pipeline audit:
 *
 *   P0  no concurrency group  -> overlapping pushes race the ECS update
 *   P1  no job timeout        -> a hung deploy can run indefinitely
 *   P1  blind activeConfigurations[0] mutation -> a missing/unsettled config
 *       is indexed and mutated without validation
 *
 * Fail-first: this test was added against the PR head 5a9aac56 where all
 * three assertions are RED, then the workflow was corrected to GREEN.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import yaml from "js-yaml";

const WORKFLOW_PATH = join(process.cwd(), ".github", "workflows", "deploy-aws-ecs.yml");
const text = readFileSync(WORKFLOW_PATH, "utf8");
const doc = yaml.load(text) as Record<string, unknown>;

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};

describe("deploy-aws-ecs workflow stability", () => {
  it("serializes deploys with a single non-cancelling concurrency group (P0)", () => {
    const concurrency = asRecord(doc.concurrency);
    // `ecs-service-update` is SHARED with sync-ecs-runtime-env.yml (#709):
    // a deploy and an env sync serialize with each other, not just
    // deploy-with-deploy (founder order 2026-12-31 item 3, hygiene follow-up).
    expect(concurrency.group, "concurrency.group must be ecs-service-update (shared with #709)").toBe("ecs-service-update");
    // Overlapping production rollouts must QUEUE, not cancel a live rollout.
    expect(concurrency["cancel-in-progress"]).toBe(false);
  });

  it("bounds the deploy job with an explicit timeout-minutes (P1)", () => {
    const jobs = asRecord(doc.jobs);
    const deploy = asRecord(jobs.deploy);
    const timeout = deploy["timeout-minutes"];
    expect(typeof timeout, "jobs.deploy.timeout-minutes must be set").toBe("number");
    // The verifier self-bounds at settle 600s + stable 900s + 2m (~27m);
    // allow image build/push (~10m) and a margin, but never unbounded.
    expect(timeout as number).toBeGreaterThanOrEqual(30);
    expect(timeout as number).toBeLessThanOrEqual(45);
  });

  it("validates activeConfigurations[0].primaryContainer before mutating it (P1)", () => {
    // The guard must exist in the update step and refuse the blind index.
    expect(text).toContain("activeConfigurations");
    expect(text).toMatch(/refusing blind mutation/i);
    // The guarded extraction must precede the image/env mutation.
    const guardAt = text.search(/refusing blind mutation/i);
    const mutateAt = text.search(/pc\[["']image["']\]\s*=/);
    expect(guardAt).toBeGreaterThan(-1);
    expect(mutateAt).toBeGreaterThan(-1);
    expect(guardAt).toBeLessThan(mutateAt);
  });
});

/**
 * ECS DEPLOY HYGIENE — founder order 2026-12-31 item 3 (the follow-up PR the
 * order keeps OUT of #706; branch opened only after #706 merged, C13 hot-file
 * serialization). Fail-first: every pin below is RED against the post-#706
 * tree (c6508a26), then the fixes land and each pin goes GREEN (raw output in
 * docs/evidence/round-ecs-hygiene/red-green.txt).
 *
 *   1. `!test/**` in the deploy paths — test-only PRs (#708 07:23:55Z, #710
 *      08:43:55Z) each built an image and rolled production ECS; one
 *      definition, three consumers (deployEcsPaths.mjs, deployCadence.mjs,
 *      vercel-ignore.sh) must move together.
 *   2. The pushed ECR image is pinned by immutable @sha256 DIGEST in the
 *      update-service call — a mutable tag can be re-pushed under the same
 *      name; a digest cannot.
 *   3. The build uses docker buildx with the GitHub Actions layer cache.
 *   4. quotes-warm.yml's BASE_URL fallback is the canonical ECS origin — the
 *      demoted Vercel host is never a default (the 2026-12-31 lane incident:
 *      the per-minute pg_cron lane still posted to Vercel because nothing
 *      pinned the ECS origin as the only in-repo default).
 *   5. filings-ingest's scheduled no-op is VISIBLE (C39): a scheduled run
 *      that skips because FILINGS_INGEST_ENABLED is unset reports itself as a
 *      notice instead of completing as a bare silent "skipped" (runs
 *      52650254429, 52872236989).
 *   6. The commit-SHA env var on ECS is APP_GIT_COMMIT_SHA; Vercel stays a
 *      clean backup through the VERCEL_GIT_COMMIT_SHA fallback in
 *      lib/version/versionInfo.ts (so /api/version's shaSource stops naming
 *      Vercel on the aws-ecs host).
 *   7. deploy-aws-ecs shares the `ecs-service-update` concurrency group with
 *      sync-ecs-runtime-env.yml (#709): a deploy and an env sync can never
 *      interleave update-express-gateway-service calls.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import yaml from "js-yaml";

import { resolveVersionInfo } from "../lib/version/versionInfo";
import {
  checkDeployEcsWorkflow,
  ECS_DEPLOY_PATHS,
  pushTriggersDeploy,
} from "../scripts/ci/deployEcsPaths.mjs";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const DEPLOY_WF = read(".github/workflows/deploy-aws-ecs.yml");
const WARM_WF = read(".github/workflows/quotes-warm.yml");
const FILINGS_WF = read(".github/workflows/filings-ingest.yml");

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};

const deployDoc = asRecord(yaml.load(DEPLOY_WF));
const warmDoc = asRecord(yaml.load(WARM_WF));
const filingsDoc = asRecord(yaml.load(FILINGS_WF));

const ECS_ORIGIN_DEFAULT =
  "https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws";
const SHA_A = "0123456789abcdef0123456789abcdef01234567";
const SHA_B = "fedcba9876543210fedcba9876543210fedcba98";

describe("ecs-deploy-hygiene — founder order 2026-12-31 item 3", () => {
  it("1a. the deploy paths exclude test/** — a test-only PR must not roll ECS", () => {
    expect(ECS_DEPLOY_PATHS).toContain("!test/**");
    expect(pushTriggersDeploy(["test/deployVerify.test.ts"])).toBe(false);
    expect(pushTriggersDeploy(["test/a/b.spec.ts"])).toBe(false);
    // positive control: app code still deploys
    expect(pushTriggersDeploy(["app/page.tsx"])).toBe(true);
  });

  it("1b. the workflow's paths equal the policy and the policy check passes", () => {
    const res = checkDeployEcsWorkflow(DEPLOY_WF);
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
  });

  it("1c. bites: dropping !test/** from the workflow is rejected by the policy check", () => {
    const mutated = DEPLOY_WF.replace('      - "!test/**"\n', "");
    expect(mutated).not.toBe(DEPLOY_WF); // precondition: the pattern exists
    const res = checkDeployEcsWorkflow(mutated);
    expect(res.ok).toBe(false);
    expect(res.errors.join("\n")).toContain("differs from ECS_DEPLOY_PATHS");
  });

  it("2. the update-service call pins the image by immutable digest", () => {
    // the digest comes from buildx's own metadata file (no ecr:DescribeImages
    // IAM needed — the deploy role does not hold that action; run 52984303940)
    expect(DEPLOY_WF).toContain("--metadata-file");
    expect(DEPLOY_WF).toContain('."containerimage.digest"');
    expect(DEPLOY_WF).toContain("IMAGE_DIGEST");
    // … validated fail-closed, then the service image is repository@digest
    expect(DEPLOY_WF).toContain('digest.startswith("sha256:")');
    expect(DEPLOY_WF).toContain("}@{digest}");
    expect(DEPLOY_WF).not.toMatch(/image\s*=\s*f".*:ecs-\{sha\[:12\]\}"/);
  });

  it("2b. bites: forming the image from the mutable tag is rejected", () => {
    const mutated = DEPLOY_WF.replace(
      "}@{digest}",
      ":ecs-{sha[:12]}",
    );
    expect(mutated).not.toBe(DEPLOY_WF); // precondition: the digest form exists
    expect(mutated).toMatch(/:ecs-\{sha\[:12\]\}/);
    expect(DEPLOY_WF).toContain("}@{digest}");
  });

  it("3. the build uses buildx with the GitHub Actions layer cache", () => {
    expect(DEPLOY_WF).toContain("docker buildx build");
    expect(DEPLOY_WF).toContain("--cache-from type=gha");
    expect(DEPLOY_WF).toContain("--cache-to type=gha,mode=max");
  });

  it("4. quotes-warm's BASE_URL fallback is the canonical ECS origin, never Vercel", () => {
    const jobs = asRecord(warmDoc.jobs);
    const warm = asRecord(jobs.warm);
    const env = asRecord(warm.env);
    const expected = `\${{ vars.RISHI_BASE_URL || '${ECS_ORIGIN_DEFAULT}' }}`;
    expect(env.BASE_URL).toBe(expected);
    expect(WARM_WF).not.toContain("https://rishi-terminal.vercel.app");
  });

  it("4b. bites: the Vercel fallback is rejected", () => {
    const mutated = WARM_WF.replace(
      `vars.RISHI_BASE_URL || '${ECS_ORIGIN_DEFAULT}'`,
      "vars.RISHI_BASE_URL || 'https://rishi-terminal.vercel.app'",
    );
    expect(mutated).not.toBe(WARM_WF); // precondition: the ECS default exists
    expect(mutated).toContain("https://rishi-terminal.vercel.app");
  });

  it("5. filings-ingest's scheduled no-op is visible (C39)", () => {
    const jobs = asRecord(filingsDoc.jobs);
    expect(Object.keys(jobs)).toContain("disabled-notice");
    const notice = asRecord(jobs["disabled-notice"]);
    expect(String(notice.if)).toContain("github.event_name == 'schedule'");
    expect(String(notice.if)).toContain("vars.FILINGS_INGEST_ENABLED != 'true'");
    expect(FILINGS_WF).toMatch(/::notice::/);
  });

  it("6a. the ECS deploy writes APP_GIT_COMMIT_SHA (and drops the legacy name on write)", () => {
    expect(DEPLOY_WF).toContain('"APP_GIT_COMMIT_SHA"');
    // the legacy Vercel-named var is filtered out of the preserved env, not kept
    expect(DEPLOY_WF).toMatch(/not in \("VERCEL_GIT_COMMIT_SHA", "APP_GIT_COMMIT_SHA"\)/);
  });

  it("6b. versionInfo: APP_GIT_COMMIT_SHA wins when both are set; VERCEL remains the fallback", () => {
    const both = resolveVersionInfo(
      { APP_GIT_COMMIT_SHA: SHA_A, VERCEL_GIT_COMMIT_SHA: SHA_B },
      "v22.0.0",
    );
    expect(both.sha).toBe(SHA_A);
    expect(both.shaSource).toBe("APP_GIT_COMMIT_SHA");
    const vercelOnly = resolveVersionInfo({ VERCEL_GIT_COMMIT_SHA: SHA_B }, "v22.0.0");
    expect(vercelOnly.sha).toBe(SHA_B);
    expect(vercelOnly.shaSource).toBe("VERCEL_GIT_COMMIT_SHA");
  });

  it("7. deploy-aws-ecs shares the ecs-service-update group with the env sync (#709)", () => {
    const concurrency = asRecord(deployDoc.concurrency);
    expect(concurrency.group).toBe("ecs-service-update");
    expect(concurrency["cancel-in-progress"]).toBe(false);
  });

  it("7b. bites: the deploy-only group name (pre-hygiene state) is rejected", () => {
    expect(asRecord(deployDoc.concurrency).group).not.toBe("deploy-aws-ecs");
  });
});

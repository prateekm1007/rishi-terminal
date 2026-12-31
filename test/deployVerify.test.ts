/**
 * DEPLOY-VERIFY — task deploy-rollout-stability (2026-12-31), the lift
 * condition of the auditor's HOLD on #695: "one PR that makes the deploy
 * job wait for the rollout to finish and fail on rollback".
 *
 * Measured facts this pins (do not restate beyond these):
 *   - deploy-aws-ecs run 52898139168 reported success at 04:04:15Z without
 *     waiting for the rollout; release 41b83eec served from ~04:06Z and had
 *     reverted to e6e8aff6 by 04:14:29Z with no workflow, revert or second
 *     deploy in the repo.
 *   - during a later rollout (04:27:57Z → 04:28:29Z) /api/version answered
 *     with the OLD sha for minutes while the new route already answered 200:
 *     answers are split between old and new tasks.
 *
 * Three layers, all fail-first (C5):
 *   (i)  workflow shape — deploy-aws-ecs.yml carries ONE verify step bound
 *        to the pushed SHA, placed directly after the update-service step,
 *        and it is the LAST step (nothing reports success before the verdict).
 *   (ii) decision tests — scripts/ci/deployVerify.mjs driven with injected
 *        poll results and a fake clock (no real sleeping, no network).
 *   (iii) the gate bites end to end — the REAL CLI against a local node http
 *        server under our control (flip / stable / never / unreachable).
 *
 * C32: every pin here is attacked — the shape checker is run against mutated
 * workflows (step removed, misplaced, sha unbound, hold disabled), the
 * classifier against malformed answers, and the clock against the deadlines.
 */
import { spawn, spawnSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { lintWorkflow } from "../scripts/ci/workflowLint.mjs";

type DeployVerify = typeof import("../scripts/ci/deployVerify.mjs");
type RawPoll = { status: number | null; body: string | null; error: string | null };
type Options = {
  expectedSha: string;
  base: string;
  settleSeconds: number;
  stableSeconds: number;
  intervalSeconds: number;
  consecutive: number;
  path: string;
};

let dv: DeployVerify;
// The workflow-shape block above imports nothing from deployVerify.mjs, so
// its RED names the defect (the step is absent) rather than a missing module.

const ROOT = process.cwd();
const CLI = join(ROOT, "scripts/ci/deployVerify.mjs");
const WF_PATH = join(ROOT, ".github/workflows/deploy-aws-ecs.yml");
const REAL_WF = readFileSync(WF_PATH, "utf8");

// Synthetic 40-hex fixtures (NOT real commit SHAs — C1).
const NEW_SHA = "0123456789abcdef0123456789abcdef01234567";
const OLD_SHA = "fedcba9876543210fedcba9876543210fedcba98";

// Fixed epoch for the fake clock (cosmetic only): the instant the
// update-service step of run 52898139168 completed.
const START_MS = Date.parse("2026-12-31T04:04:15Z");
const iso = (ms: number) => new Date(ms).toISOString();

// ───────────────────────────── (i) workflow shape ──────────────────────────

const UPDATE_STEP = "Update ECS Express Mode service (preserve env & Secrets Manager refs)";
const VERIFY_STEP = "Verify rollout (wait for the rollout; hold the canary and alarm window; fail on rollback)";
const EXISTING_STEPS = [
  "actions/checkout@v4",
  "Configure AWS credentials (OIDC)",
  "Login to Amazon ECR",
  "Build and push Docker image to ECR",
  UPDATE_STEP,
];
const RUN_PIN =
  'node scripts/ci/deployVerify.mjs --sha "$GITHUB_SHA" --base "$NEXT_PUBLIC_BASE_URL" --settle-seconds 600 --stable-seconds "${STABLE_SECONDS}"';
const ENV_PIN = "STABLE_SECONDS: ${{ vars.ECS_ROLLOUT_STABLE_SECONDS || '900' }}";

/** Step headers of the `deploy` job in document order (6-space indent =
 *  jobs.<job>.steps). `- uses:` steps carry the action as their name. */
function stepHeaders(text: string): { name: string; at: number }[] {
  const out: { name: string; at: number }[] = [];
  const re = /^ {6}- (?:name|uses): (.+?)\s*$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) out.push({ name: m[1], at: m.index });
  return out;
}

/** Each step's text, from its header to the next header (comments that sit
 *  above the NEXT step belong to this one — irrelevant to the pins below,
 *  which only look at `run:`/`env:` lines). */
function stepBodies(text: string): { name: string; body: string }[] {
  const headers = stepHeaders(text);
  return headers.map((h, i) => ({ name: h.name, body: text.slice(h.at, headers[i + 1]?.at ?? text.length) }));
}

/** True when a step's own `run:` line invokes the verifier (a comment line
 *  naming the script does not count). */
const RUNS_VERIFIER = /(^|\n)[ \t]*run:[^\n]*deployVerify\.mjs/;

/** The rollout-verify contract for deploy-aws-ecs.yml. Returns the violations
 *  (empty = compliant). Exported nowhere: this test IS the gate. */
function rolloutVerifyPins(text: string): string[] {
  const errors: string[] = [];
  const headers = stepHeaders(text);
  const names = headers.map((h) => h.name);
  for (const [i, n] of EXISTING_STEPS.entries()) {
    if (names[i] !== n) errors.push(`existing step ${i + 1} changed: expected "${n}", found "${names[i]}"`);
  }
  const idx = names.indexOf(VERIFY_STEP);
  if (idx === -1) {
    errors.push(`no step named "${VERIFY_STEP}" — the deploy job reports success without waiting for the rollout`);
    return errors;
  }
  if (names[idx - 1] !== UPDATE_STEP) {
    errors.push(`verify step must DIRECTLY follow "${UPDATE_STEP}" (found before it: "${names[idx - 1]}")`);
  }
  if (idx !== names.length - 1) {
    errors.push(`verify step is not the LAST step (followed by "${names[idx + 1]}") — a later step would report success before the rollout verdict`);
  }
  const body = text.slice(headers[idx].at, headers[idx + 1]?.at ?? text.length);
  if (!body.includes(RUN_PIN)) errors.push(`verify step run must contain: ${RUN_PIN}`);
  if (!body.includes(ENV_PIN)) errors.push(`verify step env must contain: ${ENV_PIN} (stable window tunable by repo variable)`);
  if (!text.includes("workflow_dispatch: {}")) errors.push("workflow_dispatch trigger removed from deploy-aws-ecs.yml");
  const runners = stepBodies(text).filter((s) => RUNS_VERIFIER.test(s.body));
  if (runners.length !== 1) {
    errors.push(`deployVerify.mjs must run in exactly ONE step's run: line (found ${runners.length}: ${runners.map((s) => s.name).join(" | ")})`);
  }
  return errors;
}

describe("(i) deploy-aws-ecs workflow shape — the verify step", () => {
  it("positive control: the real workflow lints clean", () => {
    const res = lintWorkflow(REAL_WF, "deploy-aws-ecs.yml");
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
  });

  it("runs scripts/ci/deployVerify.mjs with --sha bound to the pushed SHA, directly after the update-service step, as the last step", () => {
    expect(rolloutVerifyPins(REAL_WF)).toEqual([]);
  });

  it("bites: the base workflow (no verify step) is rejected and names the defect", () => {
    const base = REAL_WF.replace(/\n      - name: Verify rollout[\s\S]*$/, "\n");
    const errors = rolloutVerifyPins(base);
    expect(errors.some((e) => e.includes("no step named") && e.includes("success without waiting"))).toBe(true);
  });

  it("bites: a verify step placed BEFORE the update-service step is rejected", () => {
    const headers = stepHeaders(REAL_WF);
    const names = headers.map((h) => h.name);
    const idx = names.indexOf(VERIFY_STEP);
    expect(idx).toBeGreaterThan(-1); // precondition: the step exists
    const updateAt = headers[idx - 1].at;
    const verifyBlock = REAL_WF.slice(headers[idx].at);
    const withoutVerify = REAL_WF.slice(0, headers[idx].at).replace(/\n+$/, "\n");
    const misplaced = withoutVerify.slice(0, updateAt) + verifyBlock + withoutVerify.slice(updateAt);
    const errors = rolloutVerifyPins(misplaced);
    expect(errors.some((e) => e.includes("DIRECTLY follow"))).toBe(true);
  });

  it("bites: --sha bound to anything but the pushed SHA is rejected", () => {
    const unbound = REAL_WF.replace('--sha "$GITHUB_SHA"', '--sha "main"');
    expect(unbound).not.toBe(REAL_WF);
    expect(rolloutVerifyPins(unbound).some((e) => e.includes("run must contain"))).toBe(true);
  });

  it("bites: a hard-coded stable window (hold not tunable / disabled) is rejected", () => {
    const pinned = REAL_WF.replace(ENV_PIN, "STABLE_SECONDS: '0'");
    expect(pinned).not.toBe(REAL_WF);
    expect(rolloutVerifyPins(pinned).some((e) => e.includes("env must contain"))).toBe(true);
  });

  it("bites: a second deployVerify step in the job is rejected", () => {
    const doubled = REAL_WF + REAL_WF.slice(REAL_WF.indexOf("      - name: Verify rollout")).replace("Verify rollout (wait", "Verify rollout again (wait");
    expect(rolloutVerifyPins(doubled).some((e) => e.includes("exactly ONE step"))).toBe(true);
  });
});

// ───────────────────── (ii) decision tests, fake clock ─────────────────────

const ok = (sha: string): RawPoll => ({ status: 200, body: JSON.stringify({ sha, shaSource: "VERCEL_GIT_COMMIT_SHA", now: "x" }), error: null });
const http = (status: number, body = ""): RawPoll => ({ status, body, error: null });
const timeout = (): RawPoll => ({ status: null, body: null, error: "The operation was aborted due to timeout" });
const garbage = (): RawPoll => ({ status: 200, body: "<html>502 Bad Gateway</html>", error: null });
const NO_SHA = http(200, JSON.stringify({ sha: "unknown" }));

function makeClock(startMs: number) {
  let t = startMs;
  const sleeps: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      t += ms;
    },
    advance: (ms: number) => {
      t += ms;
    },
    sleeps,
    at: () => t,
  };
}

/** Scripted poll: answers in order; once the script is exhausted the LAST
 *  answer repeats (so a "stable" tail needs no 50-entry script). Records
 *  the (fake) instant of every request. */
function scripted(script: RawPoll[], clock: ReturnType<typeof makeClock>, latencyMs = 0) {
  let i = 0;
  const seen: number[] = [];
  const poll = async (): Promise<RawPoll> => {
    if (latencyMs) clock.advance(latencyMs);
    seen.push(clock.now());
    const r = script[Math.min(i, script.length - 1)];
    i += 1;
    return r;
  };
  return { poll, seen };
}

const DEFAULT_OPTS: Options = {
  expectedSha: NEW_SHA,
  base: "https://example.test",
  settleSeconds: 600,
  stableSeconds: 900,
  intervalSeconds: 20,
  consecutive: 3,
  path: "/api/version",
};

async function runScript(script: RawPoll[], overrides: Partial<Options> = {}, latencyMs = 0) {
  const clock = makeClock(START_MS);
  const { poll, seen } = scripted(script, clock, latencyMs);
  const lines: string[] = [];
  const result = await dv.runVerify({
    options: { ...DEFAULT_OPTS, ...overrides },
    poll,
    sleep: clock.sleep,
    now: clock.now,
    log: (l: string) => lines.push(l),
  });
  const last = lines[lines.length - 1] ?? "";
  let summary: Record<string, unknown> = {};
  try {
    summary = JSON.parse(last);
  } catch {
    /* asserted by the caller */
  }
  return { result, lines, seen, clock, summary, all: lines.join("\n") };
}

describe("(ii) decision logic — injected polls, fake clock", () => {
  beforeAll(async () => {
    dv = await import("../scripts/ci/deployVerify.mjs");
  });

  it("exit codes are the public contract: 0 stable / 1 rollback / 2 not served / 3 unreachable / 4 internal / 64 usage", () => {
    expect(dv.EXIT).toEqual({ OK: 0, ROLLBACK: 1, NOT_SERVED: 2, UNREACHABLE: 3, INTERNAL: 4, USAGE: 64 });
    // The verdict strings the deploy job's log is grepped for.
    expect(dv.VERDICT.ROLLBACK).toBe("ROLLBACK DETECTED");
    expect(dv.VERDICT.NOT_SERVED).toBe("ROLLOUT NOT SERVED");
    expect(dv.VERDICT.UNREACHABLE).toBe("ORIGIN UNREACHABLE");
  });

  it("stable: served then held for the whole stable window → exit 0, no transient note", async () => {
    const r = await runScript([ok(NEW_SHA)]);
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    expect(r.all).toContain("ROLLOUT STABLE");
    expect(r.all).toContain("ROLLOUT SERVED");
    // pin the NOTE phrase itself — the final summary line legitimately carries
    // the count text "0 transient mismatch(es)"
    expect(r.all).not.toContain("transient mismatch —");
    expect(r.summary.tool).toBe("deployVerify");
    expect(r.summary.exitCode).toBe(0);
    expect(r.summary.servedSha).toBe(NEW_SHA);
    // served after the 3rd consecutive match (t=40 s); held 900 s from THERE
    expect(r.summary.servedAt).toBe(iso(START_MS + 40_000));
    expect(r.summary.elapsedSeconds).toBe(940);
    // 0,20,40 then every 20 s up to 920 (47 regular polls) + the final sample at 940
    expect(r.summary.polls).toBe(48);
    expect(r.summary.transients).toBe(0);
    expect(r.summary.unverified).toBe(0);
  });

  it("flip after settle → exit 1 ROLLBACK DETECTED with both shas and timestamps", async () => {
    const r = await runScript([ok(OLD_SHA), ok(OLD_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), ok(OLD_SHA)]);
    expect(r.result.exitCode).toBe(dv.EXIT.ROLLBACK);
    expect(r.all).toContain("ROLLBACK DETECTED");
    const verdict = r.lines.find((l) => l.includes("ROLLBACK DETECTED")) ?? "";
    expect(verdict).toContain(NEW_SHA);
    expect(verdict).toContain(OLD_SHA);
    // a newer deploy is the other way to see a different sha: say so before
    // anyone rolls anything back (Codex P2 thread 5106561209)
    expect(verdict).toMatch(/deploy-aws-ecs run/);
    // old at 0 and 20; new from poll 3 → 3 consecutive complete at t=80 (served);
    // old again at 160 (mismatch); confirmation at 170 differs → run ends there
    expect(r.summary.servedAt).toBe(iso(START_MS + 80_000));
    const rb = r.summary.rollback as Record<string, unknown>;
    expect(rb.mismatchAt).toBe(iso(START_MS + 160_000));
    expect(rb.expectedSha).toBe(NEW_SHA);
    expect(rb.servedSha).toBe(OLD_SHA);
    expect(Array.isArray(rb.confirmations)).toBe(true);
    expect((rb.confirmations as unknown[]).length).toBe(1);
    expect(r.clock.at()).toBe(START_MS + 170_000); // first differing confirmation ends the run
  });

  it("never served within settle → exit 2 ROLLOUT NOT SERVED + last served sha", async () => {
    const r = await runScript([ok(OLD_SHA)]);
    expect(r.result.exitCode).toBe(dv.EXIT.NOT_SERVED);
    expect(r.all).toContain("ROLLOUT NOT SERVED");
    expect(r.all).toContain(OLD_SHA);
    expect(r.summary.lastServedSha).toBe(OLD_SHA);
    expect(r.summary.elapsedSeconds).toBe(600);
    expect(r.seen.length).toBe(30); // 0..580, then the deadline at 600
    expect(r.clock.at()).toBe(START_MS + 600_000);
  });

  it("mixed during settle (split old/new answers) then served → exit 0, tolerated lines logged", async () => {
    const r = await runScript([ok(OLD_SHA), ok(NEW_SHA), ok(OLD_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA)]);
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    // consecutive run of 3 completes at poll 6 (t=100), NOT at poll 2
    expect(r.summary.servedAt).toBe(iso(START_MS + 100_000));
    expect(r.summary.settleOther).toBe(2);
    expect(r.lines.filter((l) => l.includes("settle:")).length).toBeGreaterThanOrEqual(2);
  });

  it("one transient mismatch then stable → exit 0 with a 'transient mismatch' note", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), ok(NEW_SHA)]);
    // served t=40; mismatch at 100; confirmations at 110 and 120 both NEW; next regular poll at 140
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    expect(r.all).toContain("transient mismatch — both confirmations");
    expect(r.summary.transients).toBe(1);
    expect(r.summary.exitCode).toBe(0);
    // stable window is NOT reset by a transient: still 940 s
    expect(r.summary.elapsedSeconds).toBe(940);
    // confirmations are ~10 s apart, not one interval apart
    const times = r.seen.map((t) => (t - START_MS) / 1000);
    expect(times.slice(0, 9)).toEqual([0, 20, 40, 60, 80, 100, 110, 120, 140]);
  });

  it("three unverified in a row → exit 3 ORIGIN UNREACHABLE (during stable)", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), timeout(), http(503), garbage()]);
    expect(r.result.exitCode).toBe(dv.EXIT.UNREACHABLE);
    expect(r.all).toContain("ORIGIN UNREACHABLE");
    expect(r.summary.unverified).toBe(3);
    expect(r.summary.exitCode).toBe(3);
  });

  it("three unverified in a row during settle → exit 3 (not 2): an unreachable origin is never 'not served'", async () => {
    const r = await runScript([timeout(), timeout(), timeout()]);
    expect(r.result.exitCode).toBe(dv.EXIT.UNREACHABLE);
    expect(r.all).toContain("ORIGIN UNREACHABLE");
    expect(r.clock.at()).toBe(START_MS + 40_000); // polls at 0, 20, 40 — before the settle deadline
  });

  it("two unverified then a verified answer resets the streak (no exit 3)", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), timeout(), http(500), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA)]);
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    expect(r.summary.unverified).toBe(2);
  });

  it("an unverified poll is NEVER a mismatch: no confirmation, no rollback", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), timeout(), http(502, JSON.stringify({ sha: OLD_SHA })), garbage()]);
    // the 503 body carries the OLD sha but is not a 200 → unverified → exit 3,
    // never ROLLBACK DETECTED
    expect(r.result.exitCode).toBe(dv.EXIT.UNREACHABLE);
    expect(r.all).not.toContain("ROLLBACK DETECTED");
    expect(r.all).not.toContain("re-polling to confirm");
  });

  it("an unverified poll breaks the consecutive-match streak during settle", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), timeout(), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA)]);
    // new,new (2), unverified (reset), new,new,new → served at poll 6 (t=100)
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    expect(r.summary.servedAt).toBe(iso(START_MS + 100_000));
  });

  it("fail closed at the settle deadline: a rollout establishing ON the deadline is NOT SERVED", async () => {
    const r = await runScript([ok(OLD_SHA), ok(OLD_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA)], { settleSeconds: 60 });
    // polls at 0,20,40 → new,new is only 2 consecutive; at t=60 the deadline wins
    expect(r.result.exitCode).toBe(dv.EXIT.NOT_SERVED);
    expect(r.seen.length).toBe(3);
    expect(r.clock.at()).toBe(START_MS + 60_000);
  });

  it("the stable window runs from the served moment and ends on its deadline", async () => {
    const r = await runScript([ok(NEW_SHA)], { stableSeconds: 40 });
    // served t=40, deadline 80: one regular poll at 60, the final sample at 80
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    expect(r.summary.elapsedSeconds).toBe(80);
    expect(r.seen.length).toBe(5);
    expect(r.seen.map((t) => (t - START_MS) / 1000)).toEqual([0, 20, 40, 60, 80]);
  });

  it("confirmation attacks: first confirmation differs → rollback even if it is the only one", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), ok(OLD_SHA), ok(NEW_SHA)]);
    expect(r.result.exitCode).toBe(dv.EXIT.ROLLBACK);
  });

  it("confirmation attacks: unverified then differing → rollback (ANY differing confirmation counts)", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), timeout(), ok(OLD_SHA)]);
    // served t=40; mismatch at 80; c1 at 90 unverified; c2 at 100 differs → run ends there
    expect(r.result.exitCode).toBe(dv.EXIT.ROLLBACK);
    expect(r.all).toContain("ROLLBACK DETECTED");
    expect(r.clock.at()).toBe(START_MS + 100_000);
  });

  it("confirmation attacks: a differing FIRST confirmation ends the run before the second (it would add nothing)", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), ok(OLD_SHA), ok(NEW_SHA)]);
    // served t=40; mismatch at 80; c1 at 90 differs → ROLLBACK, no second confirmation
    expect(r.result.exitCode).toBe(dv.EXIT.ROLLBACK);
    expect(r.clock.at()).toBe(START_MS + 90_000);
    const rb = r.summary.rollback as Record<string, unknown>;
    expect((rb.confirmations as unknown[]).length).toBe(1);
  });

  it("confirmation attacks: both unverified → inconclusive (not transient, not rollback); streak carries into the next poll → exit 3", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), timeout(), http(503), garbage()]);
    expect(r.result.exitCode).toBe(dv.EXIT.UNREACHABLE);
    expect(r.all).toContain("inconclusive");
    // pin the NOTE phrase itself — the final summary line legitimately carries
    // the count text "0 transient mismatch(es)"
    expect(r.all).not.toContain("transient mismatch —");
    expect(r.all).not.toContain("ROLLBACK DETECTED");
    expect(r.summary.inconclusive).toBe(1);
  });

  it("confirmation attacks: unverified then matching → inconclusive, the hold continues to its deadline", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), timeout(), ok(NEW_SHA)]);
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    expect(r.summary.inconclusive).toBe(1);
    expect(r.summary.transients).toBe(0);
    // pin the NOTE phrase itself — the final summary line legitimately carries
    // the count text "0 transient mismatch(es)"
    expect(r.all).not.toContain("transient mismatch —");
  });

  it("a mismatch on the LAST regular poll before the stable deadline is still investigated, and the hold still ends on a final sample", async () => {
    // served t=40, stable 60 → deadline 100. Regular polls at 60 (new) and 80
    // (old): the mismatch gets its confirmations at 90 and 100 (both new →
    // transient). The STABLE deadline is checked at the top of the loop; a
    // stable-phase answer still advances when it returns late (a late mismatch
    // is investigated — the hold never ends on an unanswered mismatch). The
    // second confirmation lands exactly on the deadline, so the final sample
    // is taken right there (new) → success. The SETTLE deadline is different:
    // see the "re-checked when a poll RETURNS" tests below.
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), ok(NEW_SHA)], { stableSeconds: 60 });
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    expect(r.summary.transients).toBe(1);
    expect(r.summary.elapsedSeconds).toBe(100);
    expect(r.seen.map((t) => (t - START_MS) / 1000)).toEqual([0, 20, 40, 60, 80, 90, 100, 100]);
  });

  it("runtime bound: every verdict lands within settle + stable + 2 min, even with slow polls", async () => {
    for (const script of [
      [ok(NEW_SHA)],
      [ok(OLD_SHA)],
      [ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA)],
      [ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), timeout(), timeout(), timeout()],
    ]) {
      const r = await runScript(script, {}, 15_000); // every request takes the full 15 s timeout
      const bound = 600 + 900 + 120;
      expect(r.summary.elapsedSeconds).toBeLessThanOrEqual(bound);
    }
  });

  it("runtime bound bites: a hung origin cannot run forever — the hard budget ends the run (exit 4)", async () => {
    const clock = makeClock(START_MS);
    const { poll } = scripted([ok(OLD_SHA)], clock);
    const lines: string[] = [];
    const result = await dv.runVerify({
      options: DEFAULT_OPTS,
      poll: async () => {
        clock.advance(10_000_000); // one poll "takes" 166 min
        return poll();
      },
      sleep: clock.sleep,
      now: clock.now,
      log: (l: string) => lines.push(l),
    });
    expect(result.exitCode).toBe(dv.EXIT.INTERNAL);
    expect(lines.join("\n")).toContain("TIME BUDGET EXHAUSTED");
  });

  it("the settle deadline is re-checked when a poll RETURNS: a completing match that lands after the window is NOT SERVED", async () => {
    // Polls start at 0, 25 and 50 s and each takes 15 s: the third match
    // completes at 65 s — after the 60 s settle window. Top-of-loop checks
    // alone let it count as served (Codex P2, PR #706 thread 5106444555).
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA)], { settleSeconds: 60, intervalSeconds: 10, stableSeconds: 30 }, 15_000);
    expect(r.result.exitCode).toBe(dv.EXIT.NOT_SERVED);
    expect(r.all).toContain("ROLLOUT NOT SERVED");
    expect(r.all).toContain("AFTER the window");
    expect(r.all).toContain(NEW_SHA); // the late answer is reported…
    expect(r.summary.servedAt).toBeNull(); // …but never counted as served
    expect(r.summary.bestConsecutive).toBe(2);
    expect(r.clock.at()).toBe(START_MS + 65_000);
  });

  it("a late answer never advances ANY state: a third unverified landing after the window is NOT SERVED, not exit 3", async () => {
    const r = await runScript([timeout(), timeout(), timeout()], { settleSeconds: 60, intervalSeconds: 10 }, 15_000);
    expect(r.result.exitCode).toBe(dv.EXIT.NOT_SERVED);
    expect(r.all).toContain("AFTER the window");
    expect(r.summary.unverified).toBe(2);
    expect(r.clock.at()).toBe(START_MS + 65_000);
  });

  it("the hard budget is re-checked when a poll returns: exit 4 the moment the budget is gone, not one interval later", async () => {
    const r = await runScript([ok(NEW_SHA)], {}, 2_000_000); // one poll takes 2000 s > 600 + 900 + 120
    expect(r.result.exitCode).toBe(dv.EXIT.INTERNAL);
    expect(r.all).toContain("TIME BUDGET EXHAUSTED");
    expect(r.clock.at()).toBe(START_MS + 2_000_000);
  });

  it("a FINAL sample at the deadline is taken before success: a rollback landing in the last unobserved interval is ROLLED BACK", async () => {
    // served t=40, stable 60 → deadline 100. Regular polls at 60 and 80 match;
    // the old release appears only at 100 — a top-of-loop deadline check would
    // never see it (Codex P2, PR #706 thread 5106562207).
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), ok(OLD_SHA)], { stableSeconds: 60 });
    expect(r.result.exitCode).toBe(dv.EXIT.ROLLBACK);
    expect(r.all).toContain("ROLLBACK DETECTED");
    expect(r.summary.finalSample).toBe("mismatch");
    expect(r.seen.map((t) => (t - START_MS) / 1000)).toEqual([0, 20, 40, 60, 80, 100, 110]);
    expect(r.clock.at()).toBe(START_MS + 110_000);
  });

  it("a final sample that mismatches but is confirmed transient ends in success, with the note", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), ok(NEW_SHA)], { stableSeconds: 60 });
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    expect(r.all).toContain("transient mismatch —");
    expect(r.summary.transients).toBe(1);
    expect(r.seen.map((t) => (t - START_MS) / 1000)).toEqual([0, 20, 40, 60, 80, 100, 110, 120]);
    expect(r.clock.at()).toBe(START_MS + 120_000);
  });

  it("an unverified final sample is RETRIED ~10 s later; the verified retry decides (match → success)", async () => {
    // served t=40, stable 60 → deadline 100; the sample at 100 times out, the
    // retry at 110 matches (Codex P2, PR #706: a stable verdict needs a verified
    // final sample — exit 0 over an unverified one re-opens the last gap).
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), timeout(), ok(NEW_SHA)], { stableSeconds: 60 });
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    expect(r.all).toMatch(/final sample .*UNVERIFIED/);
    expect(r.all).toMatch(/final sample retry 1/);
    expect(r.summary.finalSample).toBe("match");
    expect(r.summary.unverified).toBe(1);
    expect(r.seen.map((t) => (t - START_MS) / 1000)).toEqual([0, 20, 40, 60, 80, 100, 110]);
  });

  it("three unverified final attempts in a row (~10 s apart) → exit 3, never a stable verdict over an unverified end", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), timeout(), timeout(), timeout()], { stableSeconds: 60 });
    expect(r.result.exitCode).toBe(dv.EXIT.UNREACHABLE);
    expect(r.all).toContain("ORIGIN UNREACHABLE");
    expect(r.all).not.toContain("ROLLOUT STABLE");
    expect(r.summary.unverified).toBe(3);
    expect(r.seen.map((t) => (t - START_MS) / 1000)).toEqual([0, 20, 40, 60, 80, 100, 110, 120]);
  });

  it("an INCONCLUSIVE final mismatch (one unverified confirmation) gets one more confirmation round: resolved transient → success", async () => {
    // final sample at 100 = old; c1 at 110 unverified, c2 at 120 new → inconclusive;
    // at the deadline no later regular poll exists, so round 2 (130, 140) decides.
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), timeout(), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA)], { stableSeconds: 60 });
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    expect(r.summary.transients).toBe(1);
    expect(r.summary.inconclusive).toBe(0);
    expect(r.seen.map((t) => (t - START_MS) / 1000)).toEqual([0, 20, 40, 60, 80, 100, 110, 120, 130, 140]);
  });

  it("an inconclusive final mismatch that stays unresolved after the second round → exit 3, never a stable verdict", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), timeout(), ok(NEW_SHA), timeout(), ok(NEW_SHA)], { stableSeconds: 60 });
    expect(r.result.exitCode).toBe(dv.EXIT.UNREACHABLE);
    expect(r.all).toContain("ORIGIN UNREACHABLE");
    expect(r.all).toContain("could not be resolved");
    expect(r.all).not.toContain("ROLLOUT STABLE");
    expect(r.seen.map((t) => (t - START_MS) / 1000)).toEqual([0, 20, 40, 60, 80, 100, 110, 120, 130, 140]);
  });

  it("an inconclusive final mismatch whose second round differs → ROLLBACK DETECTED", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(OLD_SHA), timeout(), ok(NEW_SHA), ok(OLD_SHA), ok(OLD_SHA)], { stableSeconds: 60 });
    expect(r.result.exitCode).toBe(dv.EXIT.ROLLBACK);
    expect(r.all).toContain("ROLLBACK DETECTED");
    expect(r.clock.at()).toBe(START_MS + 130_000);
  });

  it("an unverified final sample then a verified MISMATCH on retry is confirmed like any mismatch → exit 1", async () => {
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), timeout(), ok(OLD_SHA), ok(OLD_SHA), ok(OLD_SHA)], { stableSeconds: 60 });
    expect(r.result.exitCode).toBe(dv.EXIT.ROLLBACK);
    expect(r.all).toContain("ROLLBACK DETECTED");
    expect(r.summary.finalSample).toBe("mismatch");
    expect(r.clock.at()).toBe(START_MS + 120_000); // retry at 110, differing confirmation at 120
  });

  it("every ordinary success ends with a matched final sample AT the deadline — no unobserved interval", async () => {
    const r = await runScript([ok(NEW_SHA)]); // served t=40, deadline 940
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    expect(r.summary.finalSample).toBe("match");
    expect(r.summary.polls).toBe(48); // 47 regular polls + the final sample at 940
    expect(r.summary.elapsedSeconds).toBe(940);
    expect(r.seen.at(-1)).toBe(START_MS + 940_000);
  });

  it("the final sample obeys the unverified streak: two unverified regular polls then an unverified final sample → exit 3", async () => {
    // served t=40; unverified at 60 and 80; the final sample at 100 is the third in a row
    const r = await runScript([ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), timeout(), http(503), garbage()], { stableSeconds: 60 });
    expect(r.result.exitCode).toBe(dv.EXIT.UNREACHABLE);
    expect(r.all).toContain("ORIGIN UNREACHABLE");
    expect(r.summary.unverified).toBe(3);
  });

  it("a long cadence stays inside settle + stable + 2 min: deadline checks land ON the deadline, not one interval later", async () => {
    // Codex P2, PR #706 thread 5106661211: --settle-seconds 610 --stable-seconds 900
    // --interval-seconds 280 with 15 s requests served at ~605 s, then overslept
    // past the hard budget and exited 4 although the release was stable.
    const r = await runScript([ok(NEW_SHA)], { settleSeconds: 610, stableSeconds: 900, intervalSeconds: 280 }, 15_000);
    expect(r.result.exitCode).toBe(dv.EXIT.OK);
    expect(r.summary.servedAt).toBe(iso(START_MS + 605_000));
    expect(r.seen.map((t) => (t - START_MS) / 1000)).toEqual([15, 310, 605, 900, 1195, 1490, 1520]); // final sample at the 1505 s deadline + 15 s
    expect(r.summary.elapsedSeconds).toBe(1520);
    expect(r.summary.elapsedSeconds).toBeLessThanOrEqual(610 + 900 + 120);
  });

  it("a long cadence reports NOT SERVED at the settle deadline, not one interval later", async () => {
    const r = await runScript([ok(OLD_SHA)], { settleSeconds: 610, stableSeconds: 60, intervalSeconds: 280 }, 15_000);
    expect(r.result.exitCode).toBe(dv.EXIT.NOT_SERVED);
    expect(r.summary.elapsedSeconds).toBe(610);
    expect(r.seen.map((t) => (t - START_MS) / 1000)).toEqual([15, 310, 605]);
  });

  it("the hard budget is enforced during the final confirmation rounds — never exit 0 past the budget (Codex P2, head 4ce07e55)", async () => {
    // --settle-seconds 610 --stable-seconds 900 --interval-seconds 280, 15 s requests:
    // served at 605; final sample 1520 unverified, retry 1545 unverified, retry 1570 = old;
    // round 1: 1595 unverified, 1620 match (inconclusive); round 2 starts at 1630 — the budget
    // is 1630 — so its first confirmation (1645) must end the run, not report success at 1670.
    const r = await runScript(
      [ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA), timeout(), timeout(), ok(OLD_SHA), timeout(), ok(NEW_SHA), ok(NEW_SHA), ok(NEW_SHA)],
      { settleSeconds: 610, stableSeconds: 900, intervalSeconds: 280 }, 15_000,
    );
    expect(r.result.exitCode).toBe(dv.EXIT.INTERNAL);
    expect(r.all).toContain("TIME BUDGET EXHAUSTED");
    expect(r.all).not.toContain("ROLLOUT STABLE");
    expect(r.clock.at()).toBe(START_MS + 1645_000);
  });

  it("refuses invalid options (fail closed): sha must be 40-hex, base http(s), positive integers", async () => {
    const clock = makeClock(START_MS);
    const { poll } = scripted([ok(NEW_SHA)], clock);
    const deps = { poll, sleep: clock.sleep, now: clock.now, log: () => {} };
    await expect(dv.runVerify({ ...deps, options: { ...DEFAULT_OPTS, expectedSha: "abc" } })).rejects.toThrow();
    await expect(dv.runVerify({ ...deps, options: { ...DEFAULT_OPTS, base: "ftp://x" } })).rejects.toThrow();
    await expect(dv.runVerify({ ...deps, options: { ...DEFAULT_OPTS, intervalSeconds: 0 } })).rejects.toThrow();
    await expect(dv.runVerify({ ...deps, options: { ...DEFAULT_OPTS, consecutive: 0 } })).rejects.toThrow();
    await expect(dv.runVerify({ ...deps, options: { ...DEFAULT_OPTS, path: "api/version" } })).rejects.toThrow();
  });

  it("classifier (C32): what counts as match / mismatch / unverified", () => {
    const c = dv.classifyPoll;
    expect(c(ok(NEW_SHA), NEW_SHA)).toMatchObject({ kind: "match", sha: NEW_SHA });
    expect(c(ok(OLD_SHA), NEW_SHA)).toMatchObject({ kind: "mismatch", sha: OLD_SHA });
    // A sha is a LOWERCASE 40-hex string, exactly as git and /api/version emit
    // it; any other spelling is not an identity at all → unverified (never a
    // mismatch, never a match), whichever side it is on.
    expect(c(ok(OLD_SHA.toUpperCase()), NEW_SHA).kind).toBe("unverified");
    expect(c(http(200, JSON.stringify({ sha: NEW_SHA.toUpperCase() })), NEW_SHA).kind).toBe("unverified");
    expect(c(NO_SHA, NEW_SHA)).toMatchObject({ kind: "unverified", sha: null }); // "unknown" is not a sha
    expect(c(http(200, JSON.stringify({ commit: NEW_SHA })), NEW_SHA).kind).toBe("unverified"); // wrong key
    expect(c(http(200, JSON.stringify([NEW_SHA])), NEW_SHA).kind).toBe("unverified"); // not an object
    expect(c(http(200, "not json"), NEW_SHA).kind).toBe("unverified");
    expect(c(http(200, JSON.stringify({ sha: NEW_SHA })), NEW_SHA).kind).toBe("match"); // extra keys tolerated
    expect(c(http(200, ""), NEW_SHA).kind).toBe("unverified");
    expect(c(http(500, JSON.stringify({ sha: NEW_SHA })), NEW_SHA).kind).toBe("unverified"); // non-200 never parsed
    expect(c(http(301, ""), NEW_SHA).kind).toBe("unverified");
    expect(c(http(204, ""), NEW_SHA).kind).toBe("unverified");
    expect(c(timeout(), NEW_SHA)).toMatchObject({ kind: "unverified", sha: null });
    expect(c(http(200, JSON.stringify({ sha: 42 })), NEW_SHA).kind).toBe("unverified");
    // the body never reaches the verdict as a string: sha must be a 40-hex string
    expect(c(http(200, JSON.stringify({ sha: NEW_SHA.slice(0, 39) + "g" })), NEW_SHA).kind).toBe("unverified");
  });

  it("confirmation evaluator (C32)", () => {
    const e = dv.evaluateConfirmations;
    const m = (sha: string) => ({ kind: "match", sha });
    const x = (sha: string) => ({ kind: "mismatch", sha });
    const u = () => ({ kind: "unverified", sha: null });
    expect(e(m(NEW_SHA), m(NEW_SHA), NEW_SHA).type).toBe("transient");
    expect(e(x(OLD_SHA), m(NEW_SHA), NEW_SHA).type).toBe("rollback");
    expect(e(m(NEW_SHA), x(OLD_SHA), NEW_SHA).type).toBe("rollback");
    expect(e(x(OLD_SHA), x(OLD_SHA), NEW_SHA).type).toBe("rollback");
    expect(e(u(), u(), NEW_SHA).type).toBe("inconclusive");
    expect(e(u(), m(NEW_SHA), NEW_SHA).type).toBe("inconclusive");
    expect(e(m(NEW_SHA), u(), NEW_SHA).type).toBe("inconclusive");
    expect(e(u(), x(OLD_SHA), NEW_SHA).type).toBe("rollback");
    expect(e(x(OLD_SHA), u(), NEW_SHA).type).toBe("rollback");
    // a "match" for the WRONG sha can never happen: evaluate against the expected
    expect(e(m(OLD_SHA), m(OLD_SHA), NEW_SHA).type).toBe("rollback");
  });

  it("CLI argument parsing (C2 fail closed): usage errors carry exit 64, never a verdict code", () => {
    const p = dv.parseArgs;
    expect(p(["--sha", NEW_SHA, "--base", "https://x.test"])).toMatchObject({ ok: true, options: { expectedSha: NEW_SHA, settleSeconds: 600, stableSeconds: 900, intervalSeconds: 20, consecutive: 3, path: "/api/version" } });
    expect(p(["--sha", NEW_SHA, "--base", "https://x.test/", "--settle-seconds", "30", "--stable-seconds", "0", "--interval-seconds", "1", "--consecutive", "2", "--path", "/v"])).toMatchObject({ ok: true, options: { base: "https://x.test", settleSeconds: 30, stableSeconds: 0, intervalSeconds: 1, consecutive: 2, path: "/v" } });
    const bad = (argv: string[]) => {
      const r = p(argv);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.length).toBeGreaterThan(0);
      return r;
    };
    bad([]); // --sha and --base required
    bad(["--sha", "abc", "--base", "https://x.test"]); // not 40-hex
    bad(["--sha", NEW_SHA]); // --base missing
    bad(["--base", "https://x.test"]); // --sha missing
    bad(["--sha", NEW_SHA, "--base", "x.test"]); // no scheme
    bad(["--sha", NEW_SHA, "--base", "ftp://x.test"]);
    bad(["--sha", NEW_SHA, "--base", "https://x.test", "--interval-seconds", "0"]);
    bad(["--sha", NEW_SHA, "--base", "https://x.test", "--interval-seconds", "abc"]);
    bad(["--sha", NEW_SHA, "--base", "https://x.test", "--interval-seconds", "5", "--consecutive", "0"]);
    bad(["--sha", NEW_SHA, "--base", "https://x.test", "--settle-seconds", "-1"]);
    bad(["--sha", NEW_SHA, "--base", "https://x.test", "--stable-seconds", "Infinity"]);
    bad(["--sha", NEW_SHA, "--base", "https://x.test", "--path", "api/version"]);
    bad(["--sha", NEW_SHA, "--base", "https://x.test", "--bogus", "1"]); // unknown flag
    bad(["--sha", NEW_SHA, "--base", "https://x.test", "--interval-seconds"]); // value missing
    bad(["--sha", NEW_SHA, "--base", "https://x.test", "--sha", OLD_SHA]); // repeated flag
    expect(dv.USAGE_LINES.some((l) => l.includes("--sha"))).toBe(true);
  });

  it("importing the module has no side effects (main() is guarded)", () => {
    const r = spawnSync(process.execPath, [
      "--input-type=module",
      "-e",
      `import(${JSON.stringify(pathToFileURL(CLI).href)}).then((m) => { console.log("exports", Object.keys(m).length); })`,
    ], { encoding: "utf8", cwd: ROOT, timeout: 20_000 });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^exports \d+$/m);
    expect(r.stdout).not.toMatch(/ROLLOUT|ORIGIN|ROLLBACK/);
    expect(r.stderr).toBe("");
  });
});

// ─────────────── (iii) the gate bites: real CLI against a local server ───────────────

type Scenario = "flip" | "stable" | "never" | "unreachable";

/** A node http server under our control serving /api/version. */
function startServer(scenario: Scenario): Promise<{ server: Server; port: number; hits: () => number }> {
  let hits = 0;
  const server = createServer((req, res) => {
    hits += 1;
    const path = (req.url ?? "").split("?")[0];
    if (path !== "/api/version") {
      res.writeHead(404).end();
      return;
    }
    if (scenario === "unreachable") {
      res.writeHead(503, { "content-type": "text/plain" }).end("Service Unavailable");
      return;
    }
    // flip: the expected sha for the first 4 polls, then the previous release
    const sha = scenario === "stable" ? NEW_SHA : scenario === "never" ? OLD_SHA : hits <= 4 ? NEW_SHA : OLD_SHA;
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify({ sha, shaSource: "VERCEL_GIT_COMMIT_SHA", host: "127.0.0.1", now: new Date().toISOString(), node: "v24" }));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: typeof addr === "object" && addr ? addr.port : 0, hits: () => hits });
    });
  });
}

/**
 * Run the real CLI asynchronously. spawnSync would BLOCK this worker's event
 * loop and the in-process server below could never answer (every poll then
 * times out) — so the child runs while the parent keeps serving.
 */
function runCliAsync(args: string[], timeoutMs = 50_000): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.setEncoding("utf8").on("data", (d: string) => { stdout += d; });
    child.stderr.setEncoding("utf8").on("data", (d: string) => { stderr += d; });
    child.on("error", (e: Error) => { stderr += String(e); });
    child.on("close", (status, signal) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr: signal ? `${stderr}\n[killed by ${signal}]` : stderr });
    });
  });
}

/** The exact flags the bite proof uses: every window is tiny, the 10 s
 *  confirmation gap is the CLI's own (not configurable). */
function runCli(port: number) {
  return runCliAsync([
    CLI,
    "--sha", NEW_SHA,
    "--base", `http://127.0.0.1:${port}`,
    "--settle-seconds", "10",
    "--stable-seconds", "10",
    "--interval-seconds", "1",
    "--consecutive", "2",
  ]);
}

function lastJson(stdout: string): Record<string, unknown> {
  const last = stdout.trim().split("\n").pop() ?? "";
  return JSON.parse(last);
}

describe("(iii) the gate bites end to end — real CLI, local /api/version server", () => {
  let handles: { server: Server }[] = [];
  afterAll(async () => {
    for (const h of handles) await new Promise((r) => h.server.close(() => r(undefined)));
    handles = [];
  });

  it("flip: expected sha for a few polls, then the old sha → exit 1 ROLLBACK DETECTED", async () => {
    const s = await startServer("flip");
    handles.push(s);
    const r = await runCli(s.port);
    const out = `${r.stdout}\n-- stderr --\n${r.stderr}`;
    // Exit codes are pinned LITERALLY here: the real CLI is a black box and
    // its contract (0/1/2/3/64) must not be read back from the module.
    expect(r.status, out).toBe(1);
    expect(r.stdout).toContain("ROLLBACK DETECTED");
    expect(r.stdout).toContain(NEW_SHA);
    expect(r.stdout).toContain(OLD_SHA);
    expect(r.stdout).toMatch(/ROLLOUT SERVED/);
    const j = lastJson(r.stdout);
    expect(j.tool).toBe("deployVerify");
    expect(j.exitCode).toBe(1);
    expect(j.verdict).toBe("rollback");
    expect(j.servedSha).toBe(NEW_SHA);
    expect(j.settleSeconds).toBe(10);
    expect(j.stableSeconds).toBe(10);
    expect(j.intervalSeconds).toBe(1);
    expect(j.consecutive).toBe(2);
    // 4 expected + 1 mismatch + 1 differing confirmation (which ends the run)
    expect(s.hits()).toBe(6);
  }, 60_000);

  it("stable: exit 0 ROLLOUT STABLE", async () => {
    const s = await startServer("stable");
    handles.push(s);
    const r = await runCli(s.port);
    const out = `${r.stdout}\n-- stderr --\n${r.stderr}`;
    expect(r.status, out).toBe(0);
    expect(r.stdout).toContain("ROLLOUT STABLE");
    expect(r.stdout).not.toContain("ROLLBACK");
    const j = lastJson(r.stdout);
    expect(j.exitCode).toBe(0);
    expect(j.verdict).toBe("stable");
    expect(j.servedSha).toBe(NEW_SHA);
  }, 60_000);

  it("never: exit 2 ROLLOUT NOT SERVED with the sha that was served", async () => {
    const s = await startServer("never");
    handles.push(s);
    const r = await runCli(s.port);
    const out = `${r.stdout}\n-- stderr --\n${r.stderr}`;
    expect(r.status, out).toBe(2);
    expect(r.stdout).toContain("ROLLOUT NOT SERVED");
    expect(r.stdout).toContain(OLD_SHA);
    const j = lastJson(r.stdout);
    expect(j.exitCode).toBe(2);
    expect(j.verdict).toBe("not-served");
    expect(j.lastServedSha).toBe(OLD_SHA);
  }, 60_000);

  it("unreachable: exit 3 ORIGIN UNREACHABLE after three unverified polls", async () => {
    const s = await startServer("unreachable");
    handles.push(s);
    const r = await runCli(s.port);
    const out = `${r.stdout}\n-- stderr --\n${r.stderr}`;
    expect(r.status, out).toBe(3);
    expect(r.stdout).toContain("ORIGIN UNREACHABLE");
    const j = lastJson(r.stdout);
    expect(j.exitCode).toBe(3);
    expect(j.verdict).toBe("unreachable");
  }, 60_000);

  it("usage: a bad --sha fails with exit 64 before any request", async () => {
    const s = await startServer("stable");
    handles.push(s);
    // async, like the other bites: if the CLI wrongly polled, the server would
    // answer and the hits assertion below would fail on a real request
    const r = await runCliAsync([CLI, "--sha", "nope", "--base", `http://127.0.0.1:${s.port}`], 20_000);
    expect(r.status).toBe(64);
    expect(r.stderr).toMatch(/--sha/);
    expect(r.stdout).not.toMatch(/ROLLOUT|ROLLBACK|ORIGIN/);
    expect(s.hits()).toBe(0);
  }, 60_000);
});

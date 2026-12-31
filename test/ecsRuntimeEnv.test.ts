/**
 * ECS RUNTIME ENV SYNC — the gate tests for scripts/ci/ecsRuntimeEnv.mjs and
 * .github/workflows/sync-ecs-runtime-env.yml.
 *
 * What this pins (task ecs-runtime-env, 2026-12-31): runtime secrets had no
 * in-repo provisioning path to the ECS service, because deploy-aws-ecs.yml
 * preserves the container env on every deploy. The sync that fills that gap
 * writes secrets into production, so every rule it claims is attacked here
 * (C32): an off-list name, an empty value, a leaked value in the summary, a
 * wrong confirmation, a failed AWS call, a verification that must be able to
 * fail, and a trigger block that must stay dispatch-only.
 *
 * RED on the base state (module + workflow absent) is the import failure
 * recorded in docs/evidence/round-ecs-runtime-env/red.txt; the GREEN run is
 * green.txt.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  CONFIRM_TOKEN,
  EXIT,
  RUNTIME_ENV_ALLOW_LIST,
  RuntimeEnvNameError,
  runSync,
  secretManagedNames,
  summarize,
  upsertRuntimeEnv,
  verifyRuntimeEnv,
  type PrimaryContainer,
} from "../scripts/ci/ecsRuntimeEnv.mjs";
import { lintWorkflowDir } from "../scripts/ci/workflowLint.mjs";

const WORKFLOW = readFileSync(join(process.cwd(), ".github", "workflows", "sync-ecs-runtime-env.yml"), "utf8");

const SECRET_VALUE = "sk-THIS-MUST-NEVER-APPEAR-IN-OUTPUT-0123456789";

/** A realistic primary container: plain env, a Secrets Manager ref, and non-env fields. */
type EnvEntry = { name: string; value: string };

function container(overrides: Record<string, string> = {}): PrimaryContainer {
  const base: Record<string, string> = {
    VERCEL_GIT_COMMIT_SHA: "5794bfb2aac0e1fd96e6f53bd60ec05e744b0712",
    NODE_ENV: "production",
    CHAT_API_KEY: "sk-OLD-KEY",
    ...overrides,
  };
  return {
    name: "rishi-terminal",
    image: "182056672179.dkr.ecr.ap-southeast-2.amazonaws.com/rishi-terminal:ecs-5794bfb2aac0",
    environment: Object.entries(base).map(([name, value]) => ({ name, value })),
    secrets: [{ name: "SUPABASE_SERVICE_ROLE_KEY", valueFrom: "arn:aws:secretsmanager:ap-southeast-2:182056672179:secret:rishi/service-role" }],
    portMappings: [{ containerPort: 7860, protocol: "tcp" }],
    essential: true,
  };
}

function fakeIo(before: PrimaryContainer, after?: PrimaryContainer) {
  const calls: { describe: number; update: PrimaryContainer[] } = { describe: 0, update: [] };
  return {
    calls,
    async describe() {
      calls.describe += 1;
      if (calls.describe === 1) return structuredClone(before);
      return structuredClone(after ?? before);
    },
    async update(primaryContainer: PrimaryContainer) {
      calls.update.push(structuredClone(primaryContainer));
    },
  };
}

function captureLog() {
  const lines: string[] = [];
  return { lines, log: (line: string) => lines.push(line) };
}

describe("upsertRuntimeEnv — pure merge", () => {
  it("positive control: appends a missing name, replaces a changed one, and leaves everything else untouched", () => {
    const input = container();
    const result = upsertRuntimeEnv(input, [
      { name: "CHAT_API_KEY", value: SECRET_VALUE },
      { name: "CHAT_API_BASE_URL", value: "https://apihub.example.test/v1" },
    ]);
    const env = Object.fromEntries((result.container.environment ?? []).map((e: EnvEntry) => [e.name, e.value]));
    expect(env.CHAT_API_KEY).toBe(SECRET_VALUE);
    expect(env.CHAT_API_BASE_URL).toBe("https://apihub.example.test/v1");
    expect(env.VERCEL_GIT_COMMIT_SHA).toBe("5794bfb2aac0e1fd96e6f53bd60ec05e744b0712");
    expect(env.NODE_ENV).toBe("production");
    expect(result.container.secrets).toEqual(input.secrets);
    expect(result.container.image).toBe(input.image);
    expect(result.container.portMappings).toEqual(input.portMappings);
    expect(result.changed).toBe(true);
    // the input container is never mutated
    expect(input.environment?.find((e: EnvEntry) => e.name === "CHAT_API_KEY")?.value).toBe("sk-OLD-KEY");
    expect(input.environment ?? []).toHaveLength(3);
  });

  it("bites: refuses a name outside the allow-list before reading or writing anything", () => {
    for (const name of ["PATH", "NODE_ENV", "AWS_SECRET_ACCESS_KEY", "SUPABASE_SERVICE_ROLE_KEY", "chat_api_key", "", undefined]) {
      expect(() => upsertRuntimeEnv(container(), [{ name: name as string, value: "x" }])).toThrow(RuntimeEnvNameError);
    }
  });

  it("never writes an empty value over a working one (an unset repository secret is a skip, not a blank)", () => {
    const result = upsertRuntimeEnv(container(), [
      { name: "CHAT_API_KEY", value: "" },
      { name: "CMC_API_KEY", value: "   " },
    ]);
    expect(result.container.environment?.find((e: EnvEntry) => e.name === "CHAT_API_KEY")?.value).toBe("sk-OLD-KEY");
    expect((result.container.environment ?? []).some((e: EnvEntry) => e.name === "CMC_API_KEY")).toBe(false);
    expect(result.skipped.map((s) => s.name)).toEqual(["CHAT_API_KEY", "CMC_API_KEY"]);
    expect(result.changed).toBe(false);
  });

  it("reports an unchanged value as unchanged so an idempotent re-run does not roll the service", () => {
    const result = upsertRuntimeEnv(container(), [{ name: "CHAT_API_KEY", value: "sk-OLD-KEY" }]);
    expect(result.applied).toEqual([{ name: "CHAT_API_KEY", length: 10, changed: false }]);
    expect(result.changed).toBe(false);
  });

  it("bites: a name the service manages as a Secrets Manager reference is never written as env (run 52954014089)", () => {
    const input = container();
    input.secrets = [
      ...input.secrets,
      { name: "CHAT_API_KEY", valueFrom: "arn:aws:secretsmanager:ap-southeast-2:182056672179:secret:rishi-terminal/runtime-xyz:CHAT_API_KEY::" },
    ];
    const result = upsertRuntimeEnv(input, [
      { name: "CHAT_API_KEY", value: SECRET_VALUE },
      { name: "CMC_API_KEY", value: "cmc-key" },
    ]);
    expect(result.container.environment?.find((e: EnvEntry) => e.name === "CHAT_API_KEY")?.value).toBe("sk-OLD-KEY"); // untouched
    expect(result.container.environment?.find((e: EnvEntry) => e.name === "CMC_API_KEY")?.value).toBe("cmc-key");
    expect(result.skipped).toEqual([{ name: "CHAT_API_KEY", reason: expect.stringContaining("Secrets Manager reference") }]);
    expect(secretManagedNames(input)).toEqual(new Set(["SUPABASE_SERVICE_ROLE_KEY", "CHAT_API_KEY"]));
  });

  it("the allow-list is exactly the chat and market-data runtime names — no platform or auth names", () => {
    expect([...RUNTIME_ENV_ALLOW_LIST]).toEqual([...RUNTIME_ENV_ALLOW_LIST].sort());
    expect(RUNTIME_ENV_ALLOW_LIST).toContain("CHAT_API_KEY");
    for (const forbidden of ["CRON_SECRET", "QUOTES_WARM_SECRET", "ANON_ID_PEPPER", "ALERTS_UNSUB_SECRET", "SUPABASE_URL"]) {
      expect(RUNTIME_ENV_ALLOW_LIST).not.toContain(forbidden);
    }
  });
});

describe("summary and verification — no value ever leaves", () => {
  it("bites: the summary carries names and lengths only, never a value", () => {
    const result = upsertRuntimeEnv(container(), [
      { name: "CHAT_API_KEY", value: SECRET_VALUE },
      { name: "CHAT_API_BASE_URL", value: "https://apihub.example.test/v1" },
    ]);
    const text = summarize(result.applied, result.skipped);
    expect(text).toContain(`CHAT_API_KEY(len ${SECRET_VALUE.length}, updated)`);
    expect(text).toContain("CHAT_API_BASE_URL");
    expect(text).not.toContain(SECRET_VALUE);
    expect(text).not.toContain("apihub.example.test");
    expect(text).not.toContain("sk-OLD-KEY");
  });

  it("verification passes only when every written name is present with EXACTLY the written value", () => {
    const result = upsertRuntimeEnv(container(), [{ name: "CHAT_API_KEY", value: SECRET_VALUE }]);
    expect(verifyRuntimeEnv(result.container, [{ name: "CHAT_API_KEY", value: SECRET_VALUE }])).toEqual({ ok: true, missing: [] });
  });

  it("bites: verification fails when a name is missing, came back with a different length, OR a same-length different value", () => {
    const written = [{ name: "CHAT_API_KEY", value: SECRET_VALUE }];
    expect(verifyRuntimeEnv(container(), written)).toEqual({ ok: false, missing: ["CHAT_API_KEY"] }); // old key still there
    expect(verifyRuntimeEnv(container({ CHAT_API_KEY: "short" }), written)).toEqual({ ok: false, missing: ["CHAT_API_KEY"] });
    // review 2026-12-31: a rotation racing this run leaves a different value of the SAME length
    const racing = SECRET_VALUE.slice(0, -1) + (SECRET_VALUE.endsWith("9") ? "8" : "9");
    expect(racing).toHaveLength(SECRET_VALUE.length);
    expect(verifyRuntimeEnv(container({ CHAT_API_KEY: racing }), written)).toEqual({ ok: false, missing: ["CHAT_API_KEY"] });
    expect(verifyRuntimeEnv({ ...container(), environment: undefined }, written).ok).toBe(false);
  });
});

describe("runSync — every exit path, with I/O injected", () => {
  const names = ["CHAT_API_KEY", "CHAT_API_BASE_URL"];
  const env = { CHAT_API_KEY: SECRET_VALUE, CHAT_API_BASE_URL: "https://apihub.example.test/v1" };

  it("happy path: describes, updates once with the merged container, re-reads, verifies, exits 0", async () => {
    const io = fakeIo(container(), container({ CHAT_API_KEY: SECRET_VALUE, CHAT_API_BASE_URL: env.CHAT_API_BASE_URL }));
    const { lines, log } = captureLog();
    const code = await runSync({ io, env, names, confirm: CONFIRM_TOKEN, log });
    expect(code).toBe(EXIT.OK);
    expect(io.calls.describe).toBe(2);
    expect(io.calls.update).toHaveLength(1);
    expect(io.calls.update[0].environment?.find((e: { name: string }) => e.name === "CHAT_API_KEY")?.value).toBe(SECRET_VALUE);
    expect(io.calls.update[0].secrets).toHaveLength(1);
    expect(lines.join("\n")).toContain("VERIFY PASS");
    expect(lines.join("\n")).not.toContain(SECRET_VALUE);
  });

  it("reports secret-managed allow-listed names by NAME only, and never sends them in the update", async () => {
    const before = container();
    before.secrets = [...before.secrets, { name: "CHAT_API_KEY", valueFrom: "arn:aws:secretsmanager:ap-southeast-2:182056672179:secret:rishi-terminal/runtime-xyz:CHAT_API_KEY::" }];
    const io = fakeIo(before, container({ CHAT_API_BASE_URL: env.CHAT_API_BASE_URL }));
    const { lines, log } = captureLog();
    const code = await runSync({ io, env, names, confirm: CONFIRM_TOKEN, log });
    expect(code).toBe(EXIT.OK);
    const text = lines.join("\n");
    expect(text).toContain("managed as Secrets Manager references (not writable here): [CHAT_API_KEY]");
    expect(text).not.toContain(SECRET_VALUE);
    expect(io.calls.update).toHaveLength(1);
    expect(io.calls.update[0].environment?.find((e: EnvEntry) => e.name === "CHAT_API_KEY")?.value).toBe("sk-OLD-KEY");
  });

  it("bites: a wrong confirmation refuses before any describe, update or env read", async () => {
    const io = fakeIo(container());
    const { lines, log } = captureLog();
    let reads = 0;
    const envProxy = new Proxy(env, {
      get(target, key) {
        reads += 1;
        return target[key as keyof typeof env];
      },
    });
    for (const confirm of ["", "sync", "SYNC ", "yes", undefined]) {
      const code = await runSync({ io, env: envProxy, names, confirm: confirm as string, log });
      expect(code).toBe(EXIT.USAGE);
    }
    expect(io.calls.describe).toBe(0);
    expect(io.calls.update).toHaveLength(0);
    expect(reads).toBe(0);
    expect(lines[0]).toContain("refused");
  });

  it("bites: an off-list name exits 2 and never touches AWS", async () => {
    const io = fakeIo(container());
    const { lines, log } = captureLog();
    const code = await runSync({ io, env: { ...env, PATH: "/bin" }, names: ["CHAT_API_KEY", "PATH"], confirm: CONFIRM_TOKEN, log });
    expect(code).toBe(EXIT.USAGE);
    expect(io.calls.describe).toBe(0);
    expect(lines[0]).toContain("not on RUNTIME_ENV_ALLOW_LIST");
  });

  it("nothing to apply: exits 0 without calling update (no rollout)", async () => {
    const before = container({ CHAT_API_KEY: SECRET_VALUE, CHAT_API_BASE_URL: env.CHAT_API_BASE_URL });
    const io = fakeIo(before);
    const { lines, log } = captureLog();
    const code = await runSync({ io, env, names, confirm: CONFIRM_TOKEN, log });
    expect(code).toBe(EXIT.OK);
    expect(io.calls.update).toHaveLength(0);
    expect(lines.join("\n")).toContain("service not touched");
  });

  it("bites: a failed describe exits 3; a failed update exits 3 and reports no success", async () => {
    const failing = {
      calls: { describe: 0, update: [] as PrimaryContainer[] },
      async describe() {
        throw new Error("ExpiredToken: The security token included in the request is expired");
      },
      async update() {
        throw new Error("AccessDenied: User is not authorized to perform ecs:UpdateExpressGatewayService");
      },
    };
    const { lines, log } = captureLog();
    expect(await runSync({ io: failing, env, names, confirm: CONFIRM_TOKEN, log })).toBe(EXIT.AWS_ERROR);
    expect(lines.join("\n")).toContain("describe failed");

    const io = fakeIo(container());
    io.update = async () => {
      throw new Error("AccessDenied: User is not authorized");
    };
    const second = captureLog();
    expect(await runSync({ io, env, names, confirm: CONFIRM_TOKEN, log: second.log })).toBe(EXIT.AWS_ERROR);
    expect(second.lines.join("\n")).not.toContain("VERIFY PASS");
  });

  it("bites: verification failure (service did not take the value) exits 1", async () => {
    const io = fakeIo(container(), container()); // the re-read still shows the old key
    const { lines, log } = captureLog();
    const code = await runSync({ io, env, names, confirm: CONFIRM_TOKEN, log });
    expect(code).toBe(EXIT.VERIFY_FAILED);
    expect(lines.join("\n")).toContain("VERIFY FAIL");
    expect(lines.join("\n")).not.toContain(SECRET_VALUE);
  });
});

describe("the workflow file", () => {
  it("positive control: passes the repository workflow lint", () => {
    expect(lintWorkflowDir(join(process.cwd(), ".github", "workflows"))).toEqual(expect.objectContaining({ ok: true }));
  });

  it("bites: the trigger is workflow_dispatch ONLY — no push, pull_request, schedule or workflow_run", () => {
    // The trigger block is the text between the `on:` line and `permissions:`.
    const triggerBlock = WORKFLOW.split("\non:\n")[1]?.split("\npermissions:")[0] ?? "";
    expect(triggerBlock).toMatch(/^\s*workflow_dispatch:\n/);
    for (const forbidden of ["push:", "pull_request", "schedule:", "workflow_run:", "pull_request_target:"]) {
      expect(triggerBlock).not.toContain(forbidden);
    }
    expect(triggerBlock).toMatch(/confirm:\n\s+description: .*\n\s+required: true/);
    // positive control: the text really is a trigger block from this workflow
    expect(triggerBlock).toContain("Type SYNC");
  });

  it("every --name the run step passes is on the allow-list, and every allow-listed name has exactly one secrets binding", () => {
    const runStep = WORKFLOW.split("\n").filter((l) => l.includes("--name ")).join("\n");
    const passed = [...runStep.matchAll(/--name ([A-Z_]+)/g)].map((m) => m[1]);
    expect([...passed].sort()).toEqual([...RUNTIME_ENV_ALLOW_LIST]);
    expect(new Set(passed).size).toBe(passed.length);
    for (const name of RUNTIME_ENV_ALLOW_LIST) {
      expect(WORKFLOW.match(new RegExp(`^\\s*${name}: \\$\\{\\{ secrets\\.[A-Z_]+ \\}\\}$`, "gm"))).toHaveLength(1);
    }
  });

  it("bites: the job runs ONLY when dispatched on main — never from another branch's copy of this workflow (review 2026-12-31)", () => {
    expect(WORKFLOW).toContain("if: github.ref == 'refs/heads/main'");
    const job = WORKFLOW.split("\njobs:\n")[1] ?? "";
    expect(job.indexOf("if: github.ref == 'refs/heads/main'")).toBeGreaterThan(-1);
    expect(job.indexOf("if: github.ref == 'refs/heads/main'")).toBeLessThan(job.indexOf("Configure AWS credentials"));
  });

  it("never widens permissions or cancels an in-flight service update", () => {
    const block = (key: string) => WORKFLOW.split(`\n${key}:\n`)[1]?.split("\n\n")[0] ?? "";
    expect(block("permissions")).toBe("  id-token: write\n  contents: read");
    expect(block("concurrency")).toBe("  group: ecs-service-update\n  cancel-in-progress: false");
    // bites: neither block may name any other permission or group
    expect(WORKFLOW.match(/^\s{2}[a-z-]+: (write|read)$/gm)).toEqual(["  id-token: write", "  contents: read"]);
  });
});

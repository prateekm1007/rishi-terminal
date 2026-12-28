/**
 * One deployment, one SHA (audit 2026-12-27, item 1).
 *
 * Evidence: Vercel served `ad448c9f`, AWS ECS served `fb26217c` one merge
 * behind, and nothing in CI compared them. `/api/version` knew; no gate asked.
 *
 * Two layers are pinned here, because the gate is only as honest as the
 * endpoint it reads:
 * 1. `resolveVersionInfo` — the SHA precedence and the host identity, so a new
 *    host cannot report "unknown" because it happens not to use Vercel's
 *    variable names;
 * 2. `checkShaParity.mjs` — the exit codes CI reads, exercised against a local
 *    server: agreement passes, divergence fails, an unnamed commit fails, a
 *    single host is not treated as proof of parity, and silence is code 3.
 */
import { describe, expect, it, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer, type Server } from "node:http";
import { execFile } from "node:child_process";
import { join } from "node:path";

import { resolveVersionInfo } from "@/lib/version/versionInfo";

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);

describe("resolveVersionInfo", () => {
  it("prefers the deployment's own variable and names it", () => {
    // VERCEL=1 is what the platform actually sets; the SHA variable name alone
    // proves nothing, because the ECS deploy workflow writes that same name.
    const info = resolveVersionInfo({ VERCEL: "1", VERCEL_GIT_COMMIT_SHA: SHA_A }, "v22.0.0");
    expect(info.sha).toBe(SHA_A);
    expect(info.shaSource).toBe("VERCEL_GIT_COMMIT_SHA");
    expect(info.host).toBe("vercel");
  });

  it("reads a container deploy's generic variables instead of giving up", () => {
    const info = resolveVersionInfo({ SOURCE_VERSION: SHA_B, AWS_EXECUTION_ENV: "AWS_ECS_FARGATE" }, "v22.0.0");
    expect(info.sha).toBe(SHA_B);
    expect(info.shaSource).toBe("SOURCE_VERSION");
    expect(info.host).toBe("aws-ecs");
  });

  it("refuses a value that is not a commit sha rather than passing it through", () => {
    const info = resolveVersionInfo({ VERCEL_GIT_COMMIT_SHA: "not-a-sha", GIT_COMMIT_SHA: SHA_A }, "v22.0.0");
    expect(info.sha).toBe(SHA_A);
    expect(info.shaSource).toBe("GIT_COMMIT_SHA");
  });

  it("says 'unknown' when nothing names the commit — never a guess", () => {
    const info = resolveVersionInfo({}, "v22.0.0");
    expect(info.sha).toBe("unknown");
    expect(info.shaSource).toBe("unknown");
    expect(info.host).toBe("unknown");
  });
});

// ── the gate itself ────────────────────────────────────────────────────────

let serverA: Server;
let serverB: Server;
let baseA = "";
let baseB = "";
let bodyA: unknown = null;
let bodyB: unknown = null;

function startServer(): Promise<{ server: Server; base: string }> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const isA = server === serverA;
      const body = isA ? bodyA : bodyB;
      if (!req.url?.startsWith("/api/version")) return void res.writeHead(404).end("nope");
      if (body === null) return void res.writeHead(500).end("{}");
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

beforeAll(async () => {
  // serverA/serverB are compared by the request handler, so create A first.
  const a = await startServer();
  serverA = a.server;
  baseA = a.base;
  const b = await startServer();
  serverB = b.server;
  baseB = b.base;
});

afterAll(async () => {
  await Promise.all([
    new Promise<void>((r) => serverA.close(() => r())),
    new Promise<void>((r) => serverB.close(() => r())),
  ]);
});

beforeEach(() => {
  bodyA = { sha: SHA_A, shaSource: "VERCEL_GIT_COMMIT_SHA", host: "vercel", node: "v24.0.0" };
  bodyB = { sha: SHA_A, shaSource: "VERCEL_GIT_COMMIT_SHA", host: "aws-ecs", node: "v22.0.0" };
});

function run(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [join(process.cwd(), "scripts/ci/checkShaParity.mjs"), ...args],
      { timeout: 20_000 },
      (err, stdout, stderr) => {
        const code = err && typeof (err as { code?: number }).code === "number" ? (err as { code: number }).code : err ? 1 : 0;
        resolve({ code, stdout, stderr });
      },
    );
  });
}

describe("checkShaParity", () => {
  it("passes when both hosts serve the same commit", async () => {
    const out = await run(["--bases", `${baseA},${baseB}`]);
    expect(out.code).toBe(0);
    expect(out.stdout).toContain("PASS");
  });

  it("fails on the production defect: two hosts, two commits", async () => {
    bodyB = { sha: SHA_B, shaSource: "VERCEL_GIT_COMMIT_SHA", host: "aws-ecs", node: "v22.0.0" };
    const out = await run(["--bases", `${baseA},${baseB}`]);
    expect(out.code).toBe(1);
    expect(out.stderr).toContain("hosts disagree");
  });

  it("fails when a host cannot name its commit — 'unknown' is not agreement", async () => {
    bodyB = { sha: "unknown", host: "aws-ecs", node: "v22.0.0" };
    const out = await run(["--bases", `${baseA},${baseB}`]);
    expect(out.code).toBe(1);
    expect(out.stderr).toContain("no 40-hex sha");
  });

  it("fails when the hosts agree but are behind the commit under review", async () => {
    const out = await run(["--bases", `${baseA},${baseB}`, "--expect", SHA_B]);
    expect(out.code).toBe(1);
    expect(out.stderr).toContain("not serving");
  });

  it("says out loud that one host is identity, not parity", async () => {
    const out = await run(["--bases", baseA]);
    expect(out.code).toBe(0);
    expect(out.stdout).toContain("checked identity, not parity");
  });

  it("exits 3 when nothing answered — parity cannot be claimed when unmeasured", async () => {
    const out = await run(["--bases", "http://127.0.0.1:1", "--timeout-ms", "2000"]);
    expect(out.code).toBe(3);
  });

  it("rejects a malformed --expect instead of silently comparing nothing", async () => {
    const out = await run(["--bases", baseA, "--expect", "deadbeef"]);
    expect(out.code).toBe(2);
  });
});

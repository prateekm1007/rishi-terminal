/**
 * BEHAVIOURAL test of the post-deploy-smoke rollout wait (auditor request on
 * #695, 2026-12-31: "a behavioural test of the poll committed to the PR").
 *
 * The wait step's `run:` block is extracted from the real workflow YAML and
 * executed with bash against a local stub of /api/version, with the bounds
 * shortened through the step's own env knobs (ROLLOUT_WAIT_SECONDS /
 * ROLLOUT_POLL_SECONDS). What is pinned:
 *   - it polls until the origin serves the expected SHA, then exits 0;
 *   - when the origin never serves it, it exits 0 after the bound and says so
 *     (the smoke's own version check is what must go red — nothing is hidden);
 *   - a connection failure is a poll outcome, never an abort (set -e safety);
 *   - a non-2xx answer or a body without a sha is a miss, never a match.
 */
import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const text = readFileSync(join(process.cwd(), ".github/workflows/post-deploy-smoke.yml"), "utf8");

/** The `run:` block of the wait step, verbatim. */
function waitStepScript(): string {
  const start = text.indexOf("Wait for the live origin to serve the deployed SHA");
  expect(start).toBeGreaterThan(0);
  const runAt = text.indexOf("run: |", start);
  const lines = text.slice(runAt + "run: |".length).split("\n");
  const indent = (lines[1]!.match(/^\s*/)![0]).length;
  const out: string[] = [];
  for (const line of lines.slice(1)) {
    if (line.trim() === "" ) { out.push(""); continue; }
    if (!line.startsWith(" ".repeat(indent))) break;
    out.push(line.slice(indent));
  }
  return out.join("\n");
}

const EXPECTED = "f".repeat(40);
const STALE = "0".repeat(40);

function stub(behaviour: (hits: number) => { status: number; body: string }): Promise<{ server: Server; url: string; hits: () => number }> {
  let hits = 0;
  const server = createServer((_req, res) => {
    hits += 1;
    const r = behaviour(hits);
    res.statusCode = r.status;
    res.setHeader("content-type", "application/json");
    res.end(r.body);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      resolve({ server, url: `http://127.0.0.1:${port}`, hits: () => hits });
    });
  });
}

/** Runs the step asynchronously so the in-process stub server can answer (spawnSync would block it). */
function run(script: string, env: { base: string; expect: string; wait: string; poll: string }): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn("bash", ["-c", script], {
      env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", NODE_ENV: "test", RISHI_BASE_URL: env.base, EXPECT: env.expect, ROLLOUT_WAIT_SECONDS: env.wait, ROLLOUT_POLL_SECONDS: env.poll },
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), 60_000);
    child.stdout.on("data", (d: Buffer) => { stdout += d.toString(); });
    child.stderr.on("data", (d: Buffer) => { stderr += d.toString(); });
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (status) => { clearTimeout(timer); resolve({ status, stdout, stderr }); });
  });
}

describe("post-deploy-smoke rollout wait — behaviour (the real step against a stub /api/version)", () => {
  let script: string;
  beforeAll(() => { script = waitStepScript(); });
  afterAll(() => { /* servers are closed per test */ });

  it("polls until the origin serves the expected SHA and then exits 0", async () => {
    const s = await stub((n) => (n < 4 ? { status: 200, body: JSON.stringify({ sha: STALE }) } : { status: 200, body: JSON.stringify({ sha: EXPECTED }) }));
    try {
      const r = await run(script, { base: s.url, expect: EXPECTED, wait: "30", poll: "0.05" });
      expect(r.status, r.stderr).toBe(0);
      expect(s.hits()).toBeGreaterThanOrEqual(4);
      expect(r.stdout).toContain(`served=${EXPECTED.slice(0, 8)}`);
      expect(r.stdout).not.toContain("rollout wait timed out");
    } finally { s.server.close(); }
  });

  it("exits 0 after the bound when the origin never serves the SHA, and says so (the smoke's version check then reports the served SHA)", async () => {
    const s = await stub(() => ({ status: 200, body: JSON.stringify({ sha: STALE }) }));
    try {
      // SECONDS is whole seconds, so a 2 s bound lasts 1–2 s; require at least two polls
      const r = await run(script, { base: s.url, expect: EXPECTED, wait: "2", poll: "0.05" });
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).toContain("rollout wait timed out after 2s");
      expect(s.hits()).toBeGreaterThanOrEqual(2);
    } finally { s.server.close(); }
  });

  it("a connection failure is a poll outcome, never an abort", async () => {
    const s = await stub(() => ({ status: 200, body: "{}" }));
    const url = s.url;
    await new Promise<void>((resolve) => s.server.close(() => resolve())); // nothing listens
    const r = await run(script, { base: url, expect: EXPECTED, wait: "1", poll: "0.05" });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("served=<none>");
    expect(r.stdout).toContain("rollout wait timed out");
  });

  it("a 503 or a body without a sha is a miss, never a match", async () => {
    const s = await stub((n) => (n % 2 ? { status: 503, body: JSON.stringify({ sha: EXPECTED }) } : { status: 200, body: JSON.stringify({ version: EXPECTED }) }));
    try {
      const r = await run(script, { base: s.url, expect: EXPECTED, wait: "1", poll: "0.05" });
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).toContain("rollout wait timed out");
      expect(r.stdout).not.toContain(`served=${EXPECTED.slice(0, 8)}`);
    } finally { s.server.close(); }
  });
});

/**
 * Freshness alarm (audit 2026-12-27, item 2) — the gate that turns "a feed
 * went STALE" from something a human notices into a red run.
 *
 * Evidence this exists for: `cmc-crypto` was STALE at 11:46Z on 2026-12-27
 * (BTC observed 06:56Z, budget 2h) while the only ingest schedule was one
 * weekday run. Nothing failed. These tests spawn the real script against a
 * local server, so the contract pinned is the exit code CI actually reads,
 * not an internal helper that could drift from it.
 */
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { createServer, type Server } from "node:http";
import { execFile } from "node:child_process";
import { join } from "node:path";

type Payload = Record<string, unknown> | null;

let server: Server;
let baseUrl = "";
let payload: Payload = null;
let statusCode = 200;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (!req.url?.startsWith("/api/ingest/licence-safe/status")) {
      res.writeHead(404).end("nope");
      return;
    }
    res.writeHead(statusCode, { "Content-Type": "application/json" });
    res.end(JSON.stringify(payload));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function run(extraArgs: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [join(process.cwd(), "scripts/ci/checkFeedFreshness.mjs"), "--base-url", baseUrl, ...extraArgs],
      { timeout: 20_000 },
      (err, stdout, stderr) => {
        const code = err && typeof (err as { code?: number }).code === "number" ? (err as { code: number }).code : err ? 1 : 0;
        resolve({ code, stdout, stderr });
      },
    );
  });
}

const feed = (over: Record<string, unknown>) => ({
  feedId: "cmc-crypto",
  verdict: "FRESH",
  budgetMs: 2 * 60 * 60 * 1000,
  pipelineAgeMs: 30 * 60 * 1000,
  lastFetchedAt: "2026-12-27T11:00:00.000Z",
  lastObservedAt: "2026-12-27T11:00:00.000Z",
  publicEligible: true,
  ...over,
});

describe("checkFeedFreshness", () => {
  it("passes when every required feed is FRESH", async () => {
    payload = {
      status: "OK",
      db: true,
      asOf: "2026-12-27T12:00:00.000Z",
      feeds: [
        feed({}),
        feed({ feedId: "frankfurter-ecb-fx", budgetMs: 48 * 3600_000, pipelineAgeMs: 3600_000 }),
        feed({ feedId: "fred-csv-yields", budgetMs: 72 * 3600_000, pipelineAgeMs: 3600_000 }),
        feed({ feedId: "world-bank-macro", budgetMs: 72 * 3600_000, pipelineAgeMs: 3600_000 }),
      ],
    };
    statusCode = 200;
    const out = await run([]);
    expect(out.code).toBe(0);
    expect(out.stdout).toContain("PASS");
  });

  it("fails on the exact production state: cmc-crypto STALE at 4.8h against a 2h budget", async () => {
    payload = {
      status: "OK",
      db: true,
      asOf: "2026-12-27T11:46:00.000Z",
      feeds: [feed({ verdict: "STALE", pipelineAgeMs: 4.8 * 3600_000, lastFetchedAt: "2026-12-27T06:56:00.000Z" })],
    };
    statusCode = 200;
    const out = await run(["--require", "cmc-crypto"]);
    expect(out.code).toBe(1);
    expect(out.stderr).toContain("::error::cmc-crypto");
    expect(out.stdout).toContain("STALE");
  });

  it("fails on MISSING (never fetched) and on a budget overrun even if the verdict lags", async () => {
    payload = {
      status: "OK",
      db: true,
      asOf: "2026-12-27T12:00:00.000Z",
      feeds: [feed({ verdict: "MISSING", pipelineAgeMs: null, lastFetchedAt: null })],
    };
    const out = await run(["--require", "cmc-crypto"]);
    expect(out.code).toBe(1);

    payload = {
      status: "OK",
      db: true,
      asOf: "2026-12-27T12:00:00.000Z",
      feeds: [feed({ verdict: "FRESH", pipelineAgeMs: 3 * 3600_000 })],
    };
    const out2 = await run(["--require", "cmc-crypto"]);
    expect(out2.code).toBe(1);
  });

  it("never fails on a licence or founder-key state", async () => {
    payload = {
      status: "OK",
      db: true,
      asOf: "2026-12-27T12:00:00.000Z",
      feeds: [
        feed({ feedId: "cmc-crypto", verdict: "NOT_CONFIGURED", pipelineAgeMs: null }),
        feed({ feedId: "fmp-quotes", verdict: "UNLICENSED", pipelineAgeMs: null }),
      ],
    };
    const out = await run(["--require", "cmc-crypto"]);
    expect(out.code).toBe(0);
    expect(out.stdout).toContain("not required by this check");
  });

  it("a required feed missing from the payload is a failure, not a pass", async () => {
    payload = { status: "OK", db: true, asOf: "2026-12-27T12:00:00.000Z", feeds: [] };
    const out = await run(["--require", "cmc-crypto"]);
    expect(out.code).toBe(1);
    expect(out.stdout).toContain("ABSENT");
  });

  it("an unreachable endpoint exits 3 — freshness cannot be claimed when it cannot be measured", async () => {
    const out = await run(["--base-url", "http://127.0.0.1:1", "--require", "cmc-crypto"]);
    expect(out.code).toBe(3);
  });

  it("--warn-only reports the offender without failing the run", async () => {
    payload = { status: "OK", db: true, asOf: "2026-12-27T12:00:00.000Z", feeds: [feed({ verdict: "STALE", pipelineAgeMs: 5 * 3600_000 })] };
    const out = await run(["--require", "cmc-crypto", "--warn-only"]);
    expect(out.code).toBe(0);
    expect(out.stderr).toContain("WARN");
  });
});

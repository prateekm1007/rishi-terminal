#!/usr/bin/env node
// scripts/ci/checkShaParity.mjs — one product, one SHA.
//
// Evidence (audit 2026-12-27, item 1): production was serving TWO builds at
// once. Vercel answered `/api/version` with `ad448c9f` (node v24.24.0); the
// AWS ECS host answered `fb26217c` (node v22.24.0) — one merge behind. The
// same URL path rendered 896 rows on one host and 898 on the other, and a
// reviewer reading either page had no way to know which build they were
// auditing. `/api/version` existed the whole time; nothing compared it to
// anything.
//
// This script compares it. Every configured host must answer with the SAME
// 40-hex commit, and (optionally) that commit must be the one under review.
// A host that cannot name its commit FAILS: "unknown" is not agreement, it
// is the absence of evidence, and silence there is how a stale build hides.
//
// Usage:
//   node scripts/ci/checkShaParity.mjs --bases https://a,https://b
//   node scripts/ci/checkShaParity.mjs --bases https://a --expect 40hex
//   node scripts/ci/checkShaParity.mjs --bases https://a --json
//
// Exit codes: 0 = all hosts agree, 1 = divergence / unknown SHA / bad shape,
// 2 = usage error, 3 = no host answered.

const DEFAULT_BASES = [
  "https://rishi-terminal.vercel.app",
  "https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws",
];

function parseArgs(argv) {
  const opts = {
    bases: (process.env.PROD_BASE_URLS || "").split(",").map((s) => s.trim()).filter(Boolean),
    expect: (process.env.EXPECT_SHA || "").trim() || null,
    json: false,
    timeoutMs: 20_000,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--bases") {
      opts.bases = String(argv[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    } else if (a === "--expect") opts.expect = String(argv[++i] ?? "").trim() || null;
    else if (a === "--json") opts.json = true;
    else if (a === "--timeout-ms") opts.timeoutMs = Number(argv[++i]);
    else {
      console.error(`sha-parity: unknown argument ${a}`);
      process.exit(2);
    }
  }
  if (opts.bases.length === 0) opts.bases = [...DEFAULT_BASES];
  if (opts.expect !== null && !/^[0-9a-f]{40}$/.test(opts.expect)) {
    console.error(`sha-parity: --expect must be a 40-hex commit sha, got "${opts.expect}"`);
    process.exit(2);
  }
  return opts;
}

async function readVersion(base, timeoutMs) {
  const url = `${base.replace(/\/+$/, "")}/api/version`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
    const body = await res.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return { base, url, reachable: true, ok: false, detail: `HTTP ${res.status} with a non-JSON body` };
    }
    const sha = typeof body.sha === "string" ? body.sha : "";
    if (!/^[0-9a-f]{40}$/.test(sha)) {
      return {
        base,
        url,
        reachable: true,
        ok: false,
        sha: sha || null,
        detail: `HTTP ${res.status}: no 40-hex sha (sha=${JSON.stringify(body.sha)}) — a host that cannot name its commit cannot be trusted to be current`,
      };
    }
    return {
      base,
      url,
      reachable: true,
      ok: true,
      sha,
      shaSource: typeof body.shaSource === "string" ? body.shaSource : null,
      host: typeof body.host === "string" ? body.host : null,
      node: typeof body.node === "string" ? body.node : null,
      detail: "answered",
    };
  } catch (e) {
    return { base, url, reachable: false, ok: false, detail: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

async function main(argv) {
  const opts = parseArgs(argv);
  const results = await Promise.all(opts.bases.map((b) => readVersion(b, opts.timeoutMs)));

  if (opts.json) console.log(JSON.stringify({ expect: opts.expect, results }, null, 2));

  const short = (s) => (s ? s.slice(0, 12) : "—");
  console.log(`sha-parity: ${opts.bases.length} host(s)${opts.expect ? `, expected ${short(opts.expect)}` : ""}`);
  for (const r of results) {
    const cells = [
      r.base.padEnd(58),
      r.ok ? short(r.sha).padEnd(13) : "NO SHA".padEnd(13),
      (r.host ?? "?").padEnd(9),
      (r.node ?? "?").padEnd(12),
      r.ok ? `via ${r.shaSource}` : r.detail,
    ];
    console.log(`  ${cells.join(" ")}`);
  }

  const unreachable = results.filter((r) => !r.reachable);
  if (unreachable.length === results.length) {
    console.error("");
    console.error("sha-parity: FAIL — no host answered; parity cannot be claimed when nothing was measured");
    return 3;
  }

  const problems = [];
  for (const r of results) if (!r.ok) problems.push(r);

  const answered = results.filter((r) => r.ok);
  const distinct = [...new Set(answered.map((r) => r.sha))];
  if (distinct.length > 1) {
    problems.push({
      detail: `hosts disagree: ${distinct.map((s) => `${short(s)} on ${answered.filter((a) => a.sha === s).map((a) => a.host ?? a.base).join(", ")}`).join(" vs ")}`,
    });
  }
  if (opts.expect && answered.some((r) => r.sha !== opts.expect)) {
    const behind = answered.filter((r) => r.sha !== opts.expect);
    problems.push({
      detail: `${behind.length} host(s) not serving ${short(opts.expect)}: ${behind.map((b) => `${b.host ?? b.base}=${short(b.sha)}`).join(", ")}`,
    });
  }
  if (opts.bases.length === 1) {
    // Not a failure: a single-host product has nothing to compare. Said out
    // loud so "parity passed" is never mistaken for "parity was checked".
    console.log("  note: only one host configured — this run checked identity, not parity");
  }

  console.log("");
  if (problems.length === 0) {
    console.log(`sha-parity: PASS — every reachable host serves ${short(distinct[0])}`);
    return 0;
  }
  for (const p of problems) console.error(`::error::${p.detail}`);
  console.error(`sha-parity: FAIL — ${problems.length} problem(s)`);
  return 1;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e) => {
    console.error(`sha-parity: crashed — ${e instanceof Error ? e.stack ?? e.message : e}`);
    process.exit(1);
  },
);

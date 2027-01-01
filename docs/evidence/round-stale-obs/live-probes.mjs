// docs/evidence/round-stale-obs/live-probes.mjs — READ-ONLY probe, reproducible.
//
// Target: the ECS canonical origin (FD-34, docs/FOUNDER_DECISIONS.md:81-95),
// the same host the post-deploy smoke targets (scripts/ci/postDeploySmoke.mjs:109-111).
//
// What it does: GET /api/version, then 4x { GET /api/health, POST /api/prices/batch
// for the #707 §5 quick-set symbols } at ~30 s spacing — the same probe shape as
// docs/evidence/round-warm-cadence/ecs-row-oscillation.txt (their obs_age.py).
// No secrets, no DB access, no writes: public app endpoints only.
//
// Run from a worktree root:   node docs/evidence/round-stale-obs/live-probes.mjs
// Appends a "series B"-style block to docs/evidence/round-stale-obs/live-probes.txt
// (creates the file if absent). Series A and B of 2026-12-31 are already in that file.

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ECS = "https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws";
const SYMBOLS = ["RELIANCE", "SBIN", "INFY", "BANKBARODA"];

function ts() { return new Date().toISOString(); }

async function get(url) {
  const r = await fetch(url);
  const body = await r.text();
  return { status: r.status, body: body.length > 4000 ? body.slice(0, 4000) + "…[truncated]" : body };
}

async function batch() {
  const t0 = new Date();
  const r = await fetch(ECS + "/api/prices/batch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ symbols: SYMBOLS }),
    signal: AbortSignal.timeout(30000),
  });
  const data = await r.json().catch(() => ({}));
  const rows = data.prices ?? data.quotes ?? data ?? [];
  const out = [];
  for (const sym of SYMBOLS) {
    const row = Array.isArray(rows) ? rows.find((x) => x && (x.symbol === sym)) : (rows[sym] ?? null);
    if (!row) { out.push("  " + sym.padEnd(12) + " status=ABSENT source=- observedAt=- price=- (raw: " + JSON.stringify(row) + ")"); continue; }
    const obs = row.observedAt ?? row.observed_at ?? null;
    const ageMin = obs ? Math.round(((t0.getTime() - Date.parse(obs)) / 60000) * 10) / 10 : null;
    out.push(
      "  " + sym.padEnd(12) +
      " status=" + (row.status ?? "-") +
      " source=" + (row.source ?? "-") +
      " observedAt=" + obs +
      " age_min=" + (ageMin ?? "-") +
      " price=" + (row.price ?? "-") +
      (row.refreshedAt ? " refreshedAt=" + row.refreshedAt : "")
    );
  }
  return { t0: t0.toISOString(), status: r.status, out };
}

const log = [];
function line(s) { log.push(s); process.stdout.write(s + "\n"); }

line("# round-stale-obs live probes — series appended " + ts() + " · target host: ECS canonical origin");
line("# read-only: GET /api/version, GET /api/health, POST /api/prices/batch — mirrors ecs-row-oscillation.txt probe shape");
line("# (the 2026-12-31 series A block above the === separator carried a round-then-divide bug in its age_min column; observedAt/refreshedAt/lastPriceIngestAt values are verbatim)");

const v = await get(ECS + "/api/version");
line("$ curl -s $ECS/api/version  -> http " + v.status);
line(v.body);

for (let i = 1; i <= 4; i++) {
  const h = await get(ECS + "/api/health");
  const hb = h.body;
  const m = hb.match(/lastPriceIngestAt"\s*:\s*"([^"]+)"/);
  line("\n$ curl -s $ECS/api/health   # sample " + i + "  (probe_now " + ts() + ", http " + h.status + ")");
  line("  lastPriceIngestAt " + (m ? m[1] : "(not found in body)"));
  line("  health body: " + hb.slice(0, 700));
  const b = await batch();
  line("$ POST /api/prices/batch " + JSON.stringify(SYMBOLS) + "  -> http " + b.status + " (probe_now " + b.t0 + ")");
  b.out.forEach((l) => line(l));
  if (i < 4) await new Promise((res) => setTimeout(res, 30000));
}

const target = path.join(path.dirname(fileURLToPath(import.meta.url)), "live-probes.txt");
if (fs.existsSync(target)) {
  fs.appendFileSync(target, "\n\n================================================================\n");
  fs.appendFileSync(target, log.join("\n") + "\n");
} else {
  fs.writeFileSync(target, log.join("\n") + "\n");
}
line("\n[saved -> docs/evidence/round-stale-obs/live-probes.txt]");

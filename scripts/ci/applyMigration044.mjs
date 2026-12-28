#!/usr/bin/env node
// scripts/ci/applyMigration044.mjs — one-shot applier for migration 044
// (P0, live audit 2026-12-28: market_movers.change_abs — the native Δ₹).
// Modeled on applyLicenceSafeMigration.mjs (042): dispatch-only, reads
// SUPABASE_PAT + SUPABASE_URL from the licence-safe-ingest environment's
// named secrets (never serialised, never echoed), POSTs the migration SQL
// to the Supabase Management API, then verifies the column exists.
// ADDITIVE `add column if not exists` — a re-dispatch is a safe no-op.
// DEPLOY_ORDER: none (the code degrades gracefully without the column).

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const sql = readFileSync(join(root, "lib/db/migrations/044_market_movers_change_abs.sql"), "utf8");

const pat = (process.env.SUPABASE_PAT ?? "").trim();
const supabaseUrl = (process.env.SUPABASE_URL ?? "").trim();
if (!pat || !supabaseUrl) {
  console.error("SUPABASE_PAT and SUPABASE_URL are required (environment secrets of licence-safe-ingest)");
  process.exit(1);
}
let ref = "";
try {
  ref = new URL(supabaseUrl).hostname.split(".")[0];
} catch {
  ref = "";
}
if (!/^[a-z0-9]{10,40}$/.test(ref)) {
  console.error("could not derive the Supabase project ref from SUPABASE_URL");
  process.exit(1);
}

async function mgmtQuery(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${pat}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Management API HTTP ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : [];
}

const applied = await mgmtQuery(sql).catch((e) => {
  console.error(`apply 044 failed: ${e.message}`);
  process.exit(1);
});
console.log(`apply 044: HTTP ok (${Array.isArray(applied) ? applied.length : 0} result row(s))`);

const verify = await mgmtQuery(
  "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'market_movers' and column_name = 'change_abs'",
).catch((e) => {
  console.error(`verify failed: ${e.message}`);
  process.exit(1);
});
const cols = (Array.isArray(verify) ? verify : []).map((r) => r.column_name);
console.log(`columns present: ${cols.join(", ") || "NONE"}`);
if (cols.length !== 1) process.exit(1);
console.log("044 applied + verified: market_movers.change_abs carries the native Δ₹");

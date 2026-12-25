#!/usr/bin/env node
// scripts/ci/applyLicenceSafeMigration.mjs — one-shot, dispatch-only
// applier for migration 042 (c3aa9bc6). Invoked ONLY by the
// licence-safe-ingest workflow's apply-042 job (workflow_dispatch,
// never scheduled). Reads SUPABASE_PAT + SUPABASE_URL from env (named
// workflow secrets — never serialised, never echoed) and POSTs the
// migration SQL to the Supabase Management API, then verifies the two
// tables exist. The DDL is IF NOT EXISTS throughout, so a re-dispatch
// is a safe no-op. DEPLOY_ORDER: apply 042 before the lane's first
// --store run (this is that step).

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const sql = readFileSync(join(root, "lib/db/migrations/042_licence_safe_observations.sql"), "utf8");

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
if (!/^[a-z]{10,32}$/.test(ref)) {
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
  console.error(`apply 042 failed: ${e.message}`);
  process.exit(1);
});
console.log(`apply 042: HTTP ok (${Array.isArray(applied) ? applied.length : 0} result row(s))`);

const verify = await mgmtQuery(
  "select table_name from information_schema.tables where table_schema = 'public' and table_name in ('licence_safe_observations','licence_safe_ingest_runs') order by table_name",
).catch((e) => {
  console.error(`verify failed: ${e.message}`);
  process.exit(1);
});
const names = (Array.isArray(verify) ? verify : []).map((r) => r.table_name);
console.log(`tables present: ${names.join(", ") || "NONE"}`);
if (names.length !== 2) process.exit(1);
console.log("042 applied + verified (DEPLOY_ORDER satisfied for the licence-safe lane)");

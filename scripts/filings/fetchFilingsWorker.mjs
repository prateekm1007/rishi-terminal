#!/usr/bin/env node
// scripts/filings/fetchFilingsWorker.mjs — D4B filing fetch worker.
//
// Runs on GitHub Actions schedule (.github/workflows/d4b-filings.yml),
// not in this sandbox: the sandbox has no outbound NSE/BSE access.
// The worker fetches ONLY https URLs listed in a checked-in manifest,
// hashes the raw bytes (SHA-256), and writes a report artifact.
// It writes NO database rows, takes NO secrets, and never fabricates
// page text — page extraction/verification happens downstream in
// lib/filings (verifier + ingest), which is fail-closed.
//
// Usage:
//   node scripts/filings/fetchFilingsWorker.mjs \
//     --manifest data/filings/manifest.json \
//     --out artifacts/d4b/report.json
//
// Exit codes: 0 = manifest parsed (fetches may individually fail and
// are recorded in the report); 1 = manifest invalid / unreadable
// (fail-closed on config, C2).

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const KINDS = new Set(["concall_transcript", "shareholding"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function sha256HexOf(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Validate a manifest. Returns the entries, or throws on any defect. */
export function parseManifest(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("filings manifest: not valid JSON");
  }
  if (!Array.isArray(parsed)) throw new Error("filings manifest: must be an array");
  return parsed.map((entry, i) => {
    if (!entry || typeof entry !== "object") throw new Error(`manifest[${i}]: not an object`);
    if (typeof entry.symbol !== "string" || entry.symbol.trim().length === 0) {
      throw new Error(`manifest[${i}]: symbol is required`);
    }
    if (!KINDS.has(entry.kind)) throw new Error(`manifest[${i}]: kind must be concall_transcript or shareholding`);
    let url;
    try {
      url = new URL(entry.url);
    } catch {
      throw new Error(`manifest[${i}]: url is not a valid URL`);
    }
    if (url.protocol !== "https:") throw new Error(`manifest[${i}]: url must be https`);
    if (!ISO_DATE.test(entry.publishedAt) || Number.isNaN(Date.parse(entry.publishedAt))) {
      throw new Error(`manifest[${i}]: publishedAt must be an ISO date`);
    }
    return { symbol: entry.symbol, kind: entry.kind, url: entry.url, publishedAt: entry.publishedAt };
  });
}

export function buildReport(results) {
  return {
    generatedBy: "scripts/filings/fetchFilingsWorker.mjs",
    total: results.length,
    fetched: results.filter((r) => r.status === "fetched").length,
    refused: results.filter((r) => r.status === "refused").length,
    results,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const manifestPath = args[args.indexOf("--manifest") + 1];
  const outPath = args[args.indexOf("--out") + 1];
  if (!manifestPath || !outPath) {
    console.error("usage: fetchFilingsWorker.mjs --manifest <path> --out <path>");
    process.exit(1);
  }
  let entries;
  try {
    entries = parseManifest(readFileSync(manifestPath, "utf8"));
  } catch (e) {
    console.error(`filings worker: ${e.message}`);
    process.exit(1);
  }
  const results = [];
  for (const entry of entries) {
    try {
      const res = await fetch(entry.url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) {
        results.push({ ...entry, status: "refused", reason: `upstream HTTP ${res.status}`, sha256: null, bytes: null });
        continue;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      results.push({ ...entry, status: "fetched", sha256: sha256HexOf(buf), bytes: buf.length });
    } catch (e) {
      results.push({ ...entry, status: "refused", reason: `upstream error: ${e.message}`, sha256: null, bytes: null });
    }
  }
  const report = buildReport(results);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`filings worker: ${report.fetched}/${report.total} fetched, ${report.refused} refused -> ${outPath}`);
  process.exit(0);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

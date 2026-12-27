#!/usr/bin/env node
// scripts/ci/checkFeedFreshness.mjs — the alarm that was missing.
//
// Evidence (audit 2026-12-27): `/api/ingest/licence-safe/status` reported
// `cmc-crypto` STALE (BTC observed 06:56Z, checked 11:46Z, budget 2h) and
// nothing anywhere said so. The status page is a surface a human has to
// remember to open; a budget that is exceeded has to be an EVENT. Meanwhile
// the only scheduled ingest run was `32 15 * * 1-5` — one weekday attempt
// per day for feeds whose budgets are measured in hours.
//
// This script reads the same public status endpoint the audit read, applies
// the register's own budgets (via the endpoint's verdicts — never a second
// copy of the numbers), and exits non-zero when a REQUIRED feed is STALE or
// MISSING. UNLICENSED / NOT_CONFIGURED are printed and never fail the run:
// they are licence and founder-key states, not outages (a red build for a key
// nobody has added yet trains people to ignore red builds).
//
// Usage:
//   node scripts/ci/checkFeedFreshness.mjs --base-url https://host
//   node scripts/ci/checkFeedFreshness.mjs --require cmc-crypto --warn-only
//   node scripts/ci/checkFeedFreshness.mjs --json
//
// Exit codes: 0 = every required feed FRESH, 1 = at least one STALE/MISSING,
// 2 = usage error, 3 = the status endpoint itself did not answer.

const DEFAULT_REQUIRED = [
  "cmc-crypto",
  "frankfurter-ecb-fx",
  "fred-csv-yields",
  "world-bank-macro",
];

function parseArgs(argv) {
  const opts = {
    baseUrl: process.env.RISHI_BASE_URL || "https://rishi-terminal.vercel.app",
    required: DEFAULT_REQUIRED,
    warnOnly: false,
    json: false,
    timeoutMs: 20_000,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--base-url") opts.baseUrl = argv[++i];
    else if (a === "--require") {
      opts.required = String(argv[++i] ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (a === "--warn-only") opts.warnOnly = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--timeout-ms") opts.timeoutMs = Number(argv[++i]);
    else {
      console.error(`checkFeedFreshness: unknown argument ${a}`);
      process.exit(2);
    }
  }
  if (!opts.baseUrl) {
    console.error("checkFeedFreshness: --base-url (or RISHI_BASE_URL) is required");
    process.exit(2);
  }
  return opts;
}

function humanAge(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "never";
  const min = Math.round(ms / 60_000);
  if (min < 90) return `${min}m`;
  const h = Math.round(min / 6) / 10;
  if (h < 48) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

async function main(argv) {
  const opts = parseArgs(argv);
  const url = `${opts.baseUrl.replace(/\/+$/, "")}/api/ingest/licence-safe/status`;

  let payload;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs);
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
    clearTimeout(timer);
    payload = await res.json().catch(() => null);
    if (!payload) throw new Error(`HTTP ${res.status} with a non-JSON body`);
    if (!res.ok && payload.status !== "UNAVAILABLE") throw new Error(`HTTP ${res.status}`);
  } catch (e) {
    // The endpoint not answering is itself the worst freshness signal there is.
    console.error(`freshness-alert: ${url} did not answer — ${e instanceof Error ? e.message : e}`);
    console.error("freshness-alert: FAIL (cannot measure freshness, so freshness is not claimed)");
    return 3;
  }

  const feeds = Array.isArray(payload.feeds) ? payload.feeds : [];
  if (opts.json) console.log(JSON.stringify({ asOf: payload.asOf, feeds }, null, 2));

  const byId = new Map(feeds.map((f) => [f.feedId, f]));
  const required = new Set(opts.required);
  const offenders = [];

  console.log(`freshness-alert: ${url}`);
  console.log(`freshness-alert: reported asOf ${payload.asOf ?? "unknown"} (db: ${payload.db ?? "unknown"})`);
  console.log("");

  for (const id of opts.required) {
    const f = byId.get(id);
    if (!f) {
      offenders.push({ id, verdict: "ABSENT", detail: "not in the status payload" });
      console.log(`  ${id.padEnd(22)} ABSENT   — not in the status payload`);
      continue;
    }
    const budget = typeof f.budgetMs === "number" ? f.budgetMs : null;
    const age = f.pipelineAgeMs;
    const over = budget !== null && typeof age === "number" && age > budget;
    console.log(
      `  ${id.padEnd(22)} ${String(f.verdict).padEnd(8)} pipeline age ${humanAge(age).padStart(5)}` +
        ` / budget ${humanAge(budget).padStart(4)}` +
        (f.lastFetchedAt ? `  last fetch ${f.lastFetchedAt}` : "  last fetch never"),
    );
    if (f.verdict === "STALE" || f.verdict === "MISSING" || over) {
      offenders.push({
        id,
        verdict: f.verdict,
        detail: `${f.verdict} — age ${humanAge(age)} vs budget ${humanAge(budget)}`,
      });
    }
  }

  // Everything else the register knows about, listed but never failing: a
  // licence state is not an outage.
  const others = feeds.filter((f) => !required.has(f.feedId));
  if (others.length > 0) {
    console.log("");
    for (const f of others) {
      console.log(
        `  ${String(f.feedId).padEnd(22)} ${String(f.verdict).padEnd(8)} (not required by this check)`,
      );
    }
  }

  if (payload.status === "UNAVAILABLE") {
    console.error("");
    console.error("freshness-alert: the status endpoint itself reported UNAVAILABLE (db unreachable)");
    if (!opts.warnOnly) return 3;
  }

  if (offenders.length === 0) {
    console.log("");
    console.log(`freshness-alert: PASS — ${opts.required.length} required feed(s) within budget`);
    return 0;
  }

  console.error("");
  for (const o of offenders) console.error(`::error::${o.id}: ${o.detail}`);
  console.error(
    `freshness-alert: ${opts.warnOnly ? "WARN" : "FAIL"} — ${offenders.length} required feed(s) outside budget`,
  );
  // A stale feed is a real defect: the panel above it renders an old number
  // with a fresh-looking page. Red is the honest colour.
  return opts.warnOnly ? 0 : 1;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e) => {
    console.error(`freshness-alert: crashed — ${e instanceof Error ? e.stack ?? e.message : e}`);
    process.exit(1);
  },
);

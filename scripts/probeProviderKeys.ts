/**
 * scripts/probeProviderKeys.ts — operator probe + missing-only secret
 * sync for provider keys (founder loop, 2026-12-27).
 *
 * Design rule (C2/C23): this script prints NAMES and HTTP STATUSES
 * only. Key values are read from the environment into memory, sent
 * to their provider (probe) or secret store (sync), and never
 * printed, logged, returned in the report, or written to the
 * report file. Run it from GitHub Actions (licence-safe-ingest
 * workflow, `probe-keys` / `sync-secrets` modes) where the runner
 * has internet access and the keys arrive as named secrets.
 *
 * Modes:
 *   (default)            presence booleans + one minimal probe per provider
 *   --presence-only      presence booleans only (zero network)
 *   --sync-vercel        also create MISSING Vercel env vars
 *                        (production+preview) for probe-verified keys
 *   --sync-aws           also add MISSING keys to the AWS Secrets
 *                        Manager secret rishi-terminal/runtime
 * Sync is missing-only and probe-gated: an existing working value is
 * never overwritten, and a candidate key that does not probe HTTP 200
 * is never synced anywhere.
 *
 * Env in: CMC_API_KEY, FMP_API_KEY, FINNHUB_API_KEY,
 * ALPHA_VANTAGE_API_KEY, TWELVE_DATA_API_KEY, COINGECKO_DEMO_API_KEY
 * (fallback COINGECKO_API_KEY) for probing; VERCEL_TOKEN (+ optional
 * VERCEL_TEAM_ID) and AWS credentials (OIDC role in Actions) for sync.
 * Env out: PROBE_REPORT_PATH (JSON report file), GITHUB_STEP_SUMMARY.
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configuredEnvNames, PROVIDER_ENV_NAMES } from "@/lib/ingest/configuredEnv";
import {
  probeResearchProvider,
  RESEARCH_ENV_NAMES,
  type ProviderProbeReport,
  type ResearchProviderId,
} from "@/lib/ingest/researchFeeds";

const RESEARCH_PROVIDERS: ResearchProviderId[] = [
  "fmp",
  "finnhub",
  "alphavantage",
  "twelvedata",
  "coingecko-demo",
];

/** Key name under which a provider's verified value would be synced. */
const PROVIDER_SYNC_NAME: Record<ResearchProviderId, string> = {
  fmp: "FMP_API_KEY",
  finnhub: "FINNHUB_API_KEY",
  alphavantage: "ALPHA_VANTAGE_API_KEY",
  twelvedata: "TWELVE_DATA_API_KEY",
  "coingecko-demo": "COINGECKO_DEMO_API_KEY",
};

function candidateValue(env: Record<string, string | undefined>, name: string): string {
  const direct = (env[name] ?? "").trim();
  if (direct) return direct;
  // CoinGecko: the legacy alias backs the canonical demo name.
  if (name === "COINGECKO_DEMO_API_KEY") return (env.COINGECKO_API_KEY ?? "").trim();
  return "";
}

interface CmcProbe {
  configured: boolean;
  httpStatus: number | null;
  ok200: boolean;
}

/** Minimal CMC probe: one BTC quote, header-only key, status only out. */
async function probeCmc(env: Record<string, string | undefined>): Promise<CmcProbe> {
  const key = (env.CMC_API_KEY ?? "").trim();
  if (!key) return { configured: false, httpStatus: null, ok200: false };
  try {
    const res = await fetch(
      "https://pro-api.coinmarketcap.com/v2/cryptocurrency/quotes/latest?symbol=BTC&convert=USD",
      {
        headers: { "X-CMC_PRO_API_KEY": key, Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) return { configured: true, httpStatus: res.status, ok200: false };
    const body = (await res.json()) as { data?: Record<string, unknown> };
    const btc = body?.data?.BTC;
    return { configured: true, httpStatus: res.status, ok200: Array.isArray(btc) && btc.length > 0 };
  } catch {
    return { configured: true, httpStatus: null, ok200: false };
  }
}

export interface ProbeReport {
  presence: Record<string, boolean>;
  cmc: CmcProbe;
  providers: ProviderProbeReport[];
  /** Names whose candidate value probe-verified HTTP 200 (us target). */
  verified: string[];
  sync: string[];
}

function verifiedNames(
  env: Record<string, string | undefined>,
  cmc: CmcProbe,
  providers: ProviderProbeReport[],
): string[] {
  const out: string[] = [];
  if (cmc.configured && cmc.ok200) out.push("CMC_API_KEY");
  for (const p of providers) {
    const us = p.targets.find((t) => t.target === "us");
    if (p.configured && us?.ok200) out.push(PROVIDER_SYNC_NAME[p.provider]);
  }
  return out.filter((n) => candidateValue(env, n).length > 0);
}

async function buildReport(env: Record<string, string | undefined>): Promise<ProbeReport> {
  const present = new Set(configuredEnvNames(env));
  const presence: Record<string, boolean> = {};
  for (const name of PROVIDER_ENV_NAMES) presence[name] = present.has(name);
  // A fallback alias counts as configured for the demo-preferred name.
  if (candidateValue(env, "COINGECKO_DEMO_API_KEY")) presence.COINGECKO_DEMO_API_KEY = true;

  const cmc = await probeCmc(env);
  const providers: ProviderProbeReport[] = [];
  for (const provider of RESEARCH_PROVIDERS) {
    providers.push(await probeResearchProvider(provider, { env }));
  }
  return { presence, cmc, providers, verified: verifiedNames(env, cmc, providers), sync: [] };
}

// ── Vercel sync (missing-only, probe-gated) ───────────────────────────

export interface ExistingEnv {
  key: string;
  target: string;
}

/** Pure planner: which (key,target) creations are missing? Testable. */
export function planVercelCreations(
  existing: readonly ExistingEnv[],
  candidateNames: readonly string[],
  targets: readonly string[] = ["production", "preview"],
): { key: string; target: string }[] {
  const have = new Set(existing.map((e) => `${e.key}::${e.target}`));
  const plan: { key: string; target: string }[] = [];
  for (const key of candidateNames) {
    for (const target of targets) {
      if (!have.has(`${key}::${target}`)) plan.push({ key, target });
    }
  }
  return plan;
}

async function vercelApi(
  token: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
  const res = await fetch(`https://api.vercel.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15_000),
  });
  let json: unknown = null;
  try {
    json = (await res.json()) as unknown;
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

async function syncVercel(
  env: Record<string, string | undefined>,
  verified: readonly string[],
): Promise<string[]> {
  const lines: string[] = [];
  const token = (env.VERCEL_TOKEN ?? "").trim();
  if (!token) {
    lines.push("VERCEL: UNAVAILABLE (VERCEL_TOKEN not configured in this runner)");
    return lines;
  }
  const teamParam = (env.VERCEL_TEAM_ID ?? "").trim()
    ? `&teamId=${encodeURIComponent((env.VERCEL_TEAM_ID ?? "").trim())}`
    : "";
  try {
    const list = await vercelApi(token, "GET", `/v9/projects?search=rishi-terminal&limit=20${teamParam}`);
    const projects = (list.json as { projects?: { id: string; name: string }[] } | null)?.projects ?? [];
    const project = projects.find((p) => p.name === "rishi-terminal");
    if (!project) {
      lines.push(`VERCEL: UNAVAILABLE (project rishi-terminal not found, HTTP ${list.status})`);
      return lines;
    }
    const envList = await vercelApi(token, "GET", `/v10/projects/${project.id}/env?limit=200${teamParam}`);
    const envs = (envList.json as { envs?: { key: string; target?: string | string[] }[] } | null)?.envs ?? [];
    const existing: ExistingEnv[] = [];
    for (const e of envs) {
      for (const t of Array.isArray(e.target) ? e.target : [e.target ?? "production"]) {
        existing.push({ key: e.key, target: t });
      }
    }
    const plan = planVercelCreations(existing, verified);
    const planned = new Set(plan.map((p) => `${p.key}::${p.target}`));
    for (const name of PROVIDER_ENV_NAMES) {
      for (const target of ["production", "preview"]) {
        if (!verified.includes(name) && candidateValue(env, name)) {
          lines.push(`VERCEL ${name} ${target}: SKIPPED_UNVERIFIED`);
        } else if (planned.has(`${name}::${target}`)) {
          const created = await vercelApi(token, "POST", `/v10/projects/${project.id}/env${teamParam}`, {
            key: name,
            value: candidateValue(env, name),
            target,
            type: "encrypted",
          });
          lines.push(
            `VERCEL ${name} ${target}: ${created.status >= 200 && created.status < 300 ? "CREATED" : `FAILED_HTTP_${created.status}`}`,
          );
        } else if (verified.includes(name)) {
          lines.push(`VERCEL ${name} ${target}: PRESENT`);
        }
      }
    }
  } catch (e) {
    lines.push(`VERCEL: UNAVAILABLE (${e instanceof Error ? e.message.slice(0, 80) : "fetch failed"})`);
  }
  return lines;
}

// ── AWS Secrets Manager sync (missing-only, probe-gated) ──────────────

const AWS_SECRET_ID = "rishi-terminal/runtime";

async function syncAws(
  env: Record<string, string | undefined>,
  verified: readonly string[],
): Promise<string[]> {
  const lines: string[] = [];
  const region = (env.AWS_REGION ?? "").trim() || "ap-southeast-2";
  let current: Record<string, unknown>;
  try {
    const out = execFileSync(
      "aws",
      [
        "secretsmanager",
        "get-secret-value",
        "--secret-id",
        AWS_SECRET_ID,
        "--region",
        region,
        "--query",
        "SecretString",
        "--output",
        "text",
      ],
      { encoding: "utf8", timeout: 30_000 },
    );
    current = JSON.parse(out) as Record<string, unknown>;
  } catch {
    lines.push("AWS: UNAVAILABLE (cannot read rishi-terminal/runtime here — no aws CLI or no permission)");
    return lines;
  }
  const merged: Record<string, unknown> = { ...current };
  let changed = false;
  for (const name of PROVIDER_ENV_NAMES) {
    const has = typeof merged[name] === "string" && (merged[name] as string).trim().length > 0;
    if (has) {
      lines.push(`AWS ${name}: PRESENT`);
    } else if (verified.includes(name)) {
      merged[name] = candidateValue(env, name);
      changed = true;
      lines.push(`AWS ${name}: QUEUED_CREATE`);
    } else if (candidateValue(env, name)) {
      lines.push(`AWS ${name}: SKIPPED_UNVERIFIED`);
    }
  }
  if (!changed) {
    lines.push("AWS: no changes written");
    return lines;
  }
  const dir = mkdtempSync(join(tmpdir(), "rishi-aws-secret-"));
  const file = join(dir, "secret.json");
  try {
    writeFileSync(file, JSON.stringify(merged), { mode: 0o600 });
    execFileSync(
      "aws",
      [
        "secretsmanager",
        "update-secret",
        "--secret-id",
        AWS_SECRET_ID,
        "--region",
        region,
        "--secret-string",
        `file://${file}`,
      ],
      { encoding: "utf8", timeout: 30_000 },
    );
    for (let i = 0; i < lines.length; i++) {
      lines[i] = lines[i].replace("QUEUED_CREATE", "CREATED");
    }
  } catch {
    lines.push("AWS: UPDATE_FAILED (permission or CLI failure; nothing reported as synced)");
    return lines;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return lines;
}

// ── Main ──────────────────────────────────────────────────────────────

async function main(argv: string[]): Promise<number> {
  const env = process.env as Record<string, string | undefined>;
  const presenceOnly = argv.includes("--presence-only");
  const syncVercelFlag = argv.includes("--sync-vercel");
  const syncAwsFlag = argv.includes("--sync-aws");

  const present = new Set(configuredEnvNames(env));
  const presence: Record<string, boolean> = {};
  for (const name of PROVIDER_ENV_NAMES) presence[name] = present.has(name);
  if (candidateValue(env, "COINGECKO_DEMO_API_KEY")) presence.COINGECKO_DEMO_API_KEY = true;

  const lines: string[] = [];
  lines.push("## Provider keys — presence (names only)");
  for (const name of PROVIDER_ENV_NAMES) {
    lines.push(`- ${name}: ${presence[name] ? "PRESENT" : "MISSING"}`);
  }

  let report: ProbeReport;
  if (presenceOnly) {
    report = {
      presence,
      cmc: { configured: false, httpStatus: null, ok200: false },
      providers: RESEARCH_PROVIDERS.map((p) => ({ provider: p, configured: false, targets: [] })),
      verified: [],
      sync: [],
    };
  } else {
    report = await buildReport(env);
    lines.push("", "## Provider probes (HTTP status only)");
    lines.push(
      `- cmc-crypto (CMC_API_KEY): configured=${report.cmc.configured} HTTP ${report.cmc.httpStatus ?? "n/a"} ok200=${report.cmc.ok200}`,
    );
    for (const p of report.providers) {
      for (const t of p.targets) {
        lines.push(
          `- ${p.provider} ${t.target} ${t.symbol}: HTTP ${t.httpStatus ?? "n/a"} ok200=${t.ok200}${t.rateLimit ? ` rate=${t.rateLimit}` : ""}`,
        );
      }
      if (!p.configured) lines.push(`- ${p.provider}: NOT_CONFIGURED`);
    }
    lines.push("", `Verified (probe HTTP 200): ${report.verified.length ? report.verified.join(", ") : "(none)"}`);
  }

  if (syncVercelFlag && !presenceOnly) {
    report.sync.push(...(await syncVercel(env, report.verified)));
  }
  if (syncAwsFlag && !presenceOnly) {
    report.sync.push(...(await syncAws(env, report.verified)));
  }
  if (report.sync.length > 0) {
    lines.push("", "## Secret-store sync (missing-only, probe-gated)", ...report.sync.map((l) => `- ${l}`));
  }
  lines.push(
    "",
    "Research tiers stay unlicensed + prototype-gated (DATA_MODE=prototype) regardless of probe results; see lib/licensing.ts.",
  );

  const text = lines.join("\n");
  console.log(text);
  const reportPath = (env.PROBE_REPORT_PATH ?? "").trim();
  if (reportPath) {
    writeFileSync(reportPath, JSON.stringify(report, null, 2));
  }
  if (env.GITHUB_STEP_SUMMARY) {
    writeFileSync(env.GITHUB_STEP_SUMMARY, text + "\n", { flag: "a" });
  }
  return 0;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exitCode = 1;
    },
  );
}

export { RESEARCH_ENV_NAMES };

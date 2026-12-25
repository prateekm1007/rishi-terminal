/**
 * scripts/ingest/licenceSafe.ts — the licence-safe ingestion worker
 * (c3aa9bc6). Schedule: .github/workflows/licence-safe-ingest.yml
 * (GitHub Actions -> Supabase directly; the Vercel 402 cannot block it).
 *
 *   npx tsx scripts/ingest/licenceSafe.ts --probe [feed,...]
 *       Fetch + normalise + report verdicts. Stores NOTHING.
 *   npx tsx scripts/ingest/licenceSafe.ts --store [feed,...]   (default)
 *       Same, then persist via SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 *       (migration 042 must be applied first). Idempotent: re-runs
 *       store 0 new rows for periods already present.
 *
 * Exit codes: store = 1 if any configured feed failed (quarantine is
 * per-feed; other feeds' rows still land). Probe = 1 only if every
 * attempted feed failed. not_configured (CMC without a key) never
 * fails the run — it is a founder-key state, printed honestly.
 * CMC_API_KEY (optional) is read from env and sent header-only.
 */

import { appendFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import {
  fetchCmcCryptoQuotes,
  fetchFrankfurterWithReconciliation,
  fetchFredYields,
  fetchGleifLeis,
  fetchWorldBankMacro,
  type SourceResult,
} from "@/lib/ingest/licenceSafeSources";
import {
  runLicenceSafeIngest,
  supabaseLicenceSafeStore,
  type FeedRunner,
  type ObservationStore,
} from "@/lib/ingest/writeObservations";
import { evaluateFreshness } from "@/lib/ingest/freshness";
import type { LicenceSafeObservation } from "@/lib/ingest/licenceSafeSources";

const ALL_FEEDS = ["frankfurter-ecb-fx", "fred-csv-yields", "world-bank-macro", "cmc-crypto", "gleif-lei"] as const;

const DEFAULT_GLEIF_NAMES = [
  "Reliance Industries Limited",
  "Tata Consultancy Services Limited",
  "HDFC Bank Limited",
  "Infosys Limited",
  "State Bank of India",
];

/** Text from upstreams goes into markdown/logs: neutralise table breaks. */
const oneLine = (s: string): string => s.replace(/[\r\n|<>`]+/g, " ").slice(0, 300);

function buildFeeds(presentEnv: ReadonlySet<string>, cmcKey: string, gleifNames: string[]): FeedRunner[] {
  const runners: Record<string, FeedRunner> = {
    "frankfurter-ecb-fx": {
      feedId: "frankfurter-ecb-fx",
      run: () => fetchFrankfurterWithReconciliation(fetch),
    },
    "fred-csv-yields": {
      feedId: "fred-csv-yields",
      run: () => fetchFredYields(fetch),
    },
    "world-bank-macro": {
      feedId: "world-bank-macro",
      run: () => fetchWorldBankMacro(fetch),
    },
    "cmc-crypto": {
      feedId: "cmc-crypto",
      run: () => fetchCmcCryptoQuotes(fetch, { apiKey: presentEnv.has("CMC_API_KEY") ? cmcKey : "" }),
    },
    "gleif-lei": {
      feedId: "gleif-lei",
      run: () => fetchGleifLeis(fetch, { names: gleifNames }),
    },
  };
  return ALL_FEEDS.filter((id) => id in runners).map((id) => runners[id]);
}

function probeStore(): ObservationStore {
  return {
    insertObservations: async (rows) => ({ stored: rows.length, skipped: 0 }),
    logRun: async () => {},
  };
}

function maxObservedAt(rows: LicenceSafeObservation[]): string | null {
  let max: string | null = null;
  for (const r of rows) if (r.observedAt && (max === null || r.observedAt > max)) max = r.observedAt;
  return max;
}

async function main(argv: string[]): Promise<number> {
  const mode = argv[0] === "--probe" ? "probe" : argv[0] === "--store" || argv[0] === undefined ? "store" : null;
  if (!mode) throw new Error("usage: licenceSafe.ts [--probe|--store] [feed,...]");
  const wanted = argv[1]?.split(",").map((s) => s.trim()).filter(Boolean);
  if (wanted && wanted.some((id) => !(ALL_FEEDS as readonly string[]).includes(id))) {
    throw new Error(`unknown feed(s): ${wanted.join(", ")} — lane feeds: ${ALL_FEEDS.join(", ")}`);
  }

  const cmcKey = (process.env.CMC_API_KEY ?? "").trim();
  const presentEnv = new Set<string>(cmcKey ? ["CMC_API_KEY"] : []);
  const gleifNames = (process.env.GLEIF_NAMES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const allFeeds = buildFeeds(presentEnv, cmcKey, gleifNames.length > 0 ? gleifNames : DEFAULT_GLEIF_NAMES);
  const feeds = wanted ? allFeeds.filter((f) => wanted.includes(f.feedId)) : allFeeds;

  let store: ObservationStore;
  if (mode === "probe") {
    store = probeStore();
  } else {
    const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY are required for --store");
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    store = supabaseLicenceSafeStore(db);
  }

  const results = new Map<string, SourceResult>();
  const trackingFeeds: FeedRunner[] = feeds.map((f) => ({
    feedId: f.feedId,
    run: async () => {
      const r = await f.run();
      results.set(f.feedId, r);
      return r;
    },
  }));

  const now = new Date();
  const summary = await runLicenceSafeIngest({ feeds: trackingFeeds, store, presentEnv, now: () => now });

  const lines: string[] = [
    `## Licence-safe ingestion (${mode}): ${summary.totals.failedFeeds === 0 ? "ok" : "FAILURES PRESENT"}`,
    "",
    "| Feed | Status | Stored | Skipped | Reason |",
    "|---|---|---|---|---|",
    ...summary.feeds.map(
      (f) => `| ${f.feedId} | ${f.status} | ${f.stored} | ${f.skipped} | ${oneLine(f.reason ?? "")} |`,
    ),
    "",
    "Freshness verdicts (pipeline age vs register budget):",
    "",
    "| Feed | Verdict | Attribution |",
    "|---|---|---|",
  ];
  for (const f of summary.feeds) {
    const r = results.get(f.feedId);
    const verdict = evaluateFreshness(
      f.feedId,
      {
        lastObservedAt: r?.status === "LIVE" ? maxObservedAt(r.rows) : null,
        lastFetchedAt: r ? r.fetchedAt : null,
      },
      now,
      presentEnv,
    );
    lines.push(`| ${f.feedId} | ${verdict.verdict} | ${oneLine(verdict.attribution)} |`);
  }
  lines.push("", `Totals: stored=${summary.totals.stored} skipped=${summary.totals.skipped} failedFeeds=${summary.totals.failedFeeds}`, "");
  const report = lines.join("\n");
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);

  if (mode === "store") return summary.totals.failedFeeds > 0 ? 1 : 0;
  return summary.feeds.length > 0 && summary.feeds.every((f) => f.status === "failed") ? 1 : 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  },
);

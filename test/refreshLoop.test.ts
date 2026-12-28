/**
 * Refresh loop (audit 2026-12-27, item 2) — schedule arithmetic, pinned.
 *
 * The evidence: `licence-safe-ingest.yml` ran once per weekday ("32 15 * * 1-5")
 * for feeds whose register budgets are hours, so `cmc-crypto` was STALE at
 * 11:46Z with a 06:56Z observation, and `quotes-warm.yml` began its window
 * inside the trading session. Neither failure was visible to CI.
 *
 * These tests read the real workflow files and the real register, so the
 * promise "the refresh loop is real" is checked against the numbers rather
 * than against a comment:
 *
 * 1. the crypto lane's worst-case gap is UNDER its register budget, with
 *    slack — a knife-edge cadence turns GitHub cron throttling into a false
 *    STALE verdict;
 * 2. the crypto lane's monthly run count times the served symbol count stays
 *    under CoinMarketCap's Basic plan ceiling (10,000 credits/month), because
 *    exceeding it means the key stops serving mid-month;
 * 3. scheduled fast lanes ingest CRYPTO ONLY — the credit arithmetic above is
 *    only true if the workflow does not quietly run every feed 16×/hour;
 * 4. the freshness alarm exists, is scheduled, and is dependency-free (an
 *    alarm that needs a working lockfile can be silenced by the very kind of
 *    breakage it exists to report).
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FEED_LICENCE_REGISTER } from "@/lib/licensing";
import { CRYPTO_SYMBOLS } from "@/lib/registry/cryptoSymbols";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

/** `m h/step * * *` → the minute offsets within a day the cron fires. */
function dailyOffsetsInMinutes(hours: string, minutes: string): number[] {
  const out: number[] = [];
  const expand = (spec: string, max: number) => {
    const values: number[] = [];
    for (const part of spec.split(",")) {
      const [range, stepRaw] = part.split("/");
      const step = stepRaw ? Number(stepRaw) : 1;
      const [loRaw, hiRaw] = range === "*" ? ["0", String(max)] : range.split("-");
      const lo = Number(loRaw);
      const hi = hiRaw === undefined ? lo : Number(hiRaw);
      for (let v = lo; v <= hi; v += step) values.push(v);
    }
    return values;
  };
  for (const h of expand(hours, 23)) for (const m of expand(minutes, 59)) out.push(h * 60 + m);
  return [...new Set(out)].sort((a, b) => a - b);
}

/** Worst-case gap between consecutive firings, including the midnight wrap. */
function worstGapMinutes(offsets: number[]): number {
  let worst = 0;
  for (let i = 0; i < offsets.length; i += 1) {
    const next = i + 1 < offsets.length ? offsets[i + 1] : offsets[0] + 1440;
    worst = Math.max(worst, next - offsets[i]);
  }
  return worst;
}

/**
 * The staged copies, not the live ones. These four workflows are authored and
 * linted but cannot be pushed from this branch: the Agent's GitHub App lacks
 * `workflows: write`, so `.github/workflows/` refuses the update. Staging them
 * in docs/pending-workflows keeps the intent reviewable AND tested — the
 * schedule arithmetic below is checked against the YAML that will run, not
 * against a promise in a commit message. `docs/pending-workflows/README.md`
 * carries the install command for whoever holds the permission.
 */
const pending = (name: string) => read(`docs/pending-workflows/${name}`);

const ingest = pending("licence-safe-ingest.yml");
const cryptoCrons = [...ingest.matchAll(/- cron: "([^"]+)"/g)]
  .map((m) => m[1].trim())
  .map((cron) => cron.split(/\s+/))
  .filter((parts) => parts.length === 5)
  // the fast lanes are the ones that fire more than twice a day
  .filter((parts) => dailyOffsetsInMinutes(parts[1], parts[0]).length > 2);

const cryptoBudgetRow = FEED_LICENCE_REGISTER.find((r) => r.id === "cmc-crypto");

describe("licence-safe ingest cadence", () => {
  it("keeps cmc-crypto inside its register budget with slack, not on the edge", () => {
    expect(cryptoBudgetRow?.freshnessBudgetMs).toBeTruthy();
    const offsets = cryptoCrons.flatMap((parts) => dailyOffsetsInMinutes(parts[1], parts[0])).sort((a, b) => a - b);
    expect(offsets.length).toBeGreaterThan(8);
    const gapMin = worstGapMinutes(offsets);
    const budgetMin = cryptoBudgetRow!.freshnessBudgetMs / 60_000;
    expect(gapMin).toBeLessThan(budgetMin);
    // slack: at least 25% of the budget left for GitHub's scheduling delay
    expect(budgetMin - gapMin).toBeGreaterThanOrEqual(budgetMin * 0.25);
  });

  it("stays under the CoinMarketCap Basic credit ceiling", () => {
    const offsets = cryptoCrons.flatMap((parts) => dailyOffsetsInMinutes(parts[1], parts[0]));
    const runsPerMonth = offsets.length * 30;
    const creditsPerMonth = runsPerMonth * CRYPTO_SYMBOLS.length;
    // 10,000 credits/month on Basic; quotes/latest is 1 credit per symbol.
    expect(creditsPerMonth).toBeLessThan(10_000);
    // and it must not be so far under that the lane is effectively idle
    expect(creditsPerMonth).toBeGreaterThan(1_000);
  });

  it("scheduled fast lanes ingest crypto only (the arithmetic above depends on it)", () => {
    expect(ingest).toMatch(/SCHEDULE/);
    expect(ingest).toContain('"0 */3 * * *"');
    expect(ingest).toContain('"30 1-22/3 * * *"');
    expect(ingest).toMatch(/FEEDS=cmc-crypto/);
  });

  it("keeps a daily full sweep so FX/FRED/World Bank/GLEIF are not starved", () => {
    expect(ingest).toMatch(/- cron: "\d+ \d+ \* \* \*"/);
  });
});

describe("quotes-warm cutover (EventBridge-primary, 2026-12-28)", () => {
  const warm = pending("quotes-warm.yml");

  it("carries NO GitHub Actions schedule anymore — EventBridge group rishi-warm is the in-session warmer", () => {
    // The founder brief (2026-12-28 item 3): disable the GitHub Actions
    // scheduled cron once the EventBridge rule set is live, keeping the
    // manual dispatch fallback. A reappearance of `schedule:` here would
    // double-warm every tick and is the regression this pins.
    expect(warm).not.toMatch(/^\s*schedule:/m);
    expect(warm).not.toMatch(/- cron:/);
  });

  it("keeps the manual verification dispatch with the force gate", () => {
    expect(warm).toMatch(/workflow_dispatch:/);
    expect(warm).toMatch(/force/);
    expect(warm).toMatch(/RISHI_BASE_URL/);
  });

  it("the in-session 15-minute cadence is pinned verbatim in FOUNDER_DECISIONS (warm-a/b/warm-c)", () => {
    // The cadence moved from YAML to AWS EventBridge; the cron set stays
    // reviewable because the owner-action row records it verbatim, and
    // this test fails if that record is ever deleted or retimed.
    const fd = read("docs/FOUNDER_DECISIONS.md");
    expect(fd).toContain("cron(45 3 ? * MON-FRI *)");
    expect(fd).toContain("cron(0,15,30,45 4-9 ? * MON-FRI *)");
    expect(fd).toContain("cron(0 10 ? * MON-FRI *)");
  });
});

describe("freshness alarm", () => {
  const alert = pending("freshness-alert.yml");

  it("is scheduled and reads the public status endpoint", () => {
    expect(alert).toMatch(/schedule:/);
    expect(alert).toMatch(/checkFeedFreshness\.mjs/);
  });

  it("is dependency-free — no lockfile, no registry cache", () => {
    // Comments describe the choice; only executable lines may be asserted on.
    const body = alert
      .split("\n")
      .filter((line) => !line.trim().startsWith("#"))
      .join("\n");
    expect(body).not.toMatch(/npm (ci|install)/);
    expect(body).not.toMatch(/cache: *['"]?npm/);
  });

  it("drives the real script, which fails on STALE and passes on licence states", () => {
    const script = read("scripts/ci/checkFeedFreshness.mjs");
    expect(script).toMatch(/STALE/);
    expect(script).toMatch(/UNLICENSED/);
    expect(script).toMatch(/return 3;/);
  });
});

describe("staged vs installed", () => {
  const NEW_FILES = ["freshness-alert.yml", "sha-parity.yml"];
  /** A string that only the staged revision of an existing workflow carries. */
  const STAGED_MARKERS: Record<string, string> = {
    "licence-safe-ingest.yml": "30 1-22/3 * * *",
    // EB-primary marker: only the cutover revision of quotes-warm mentions
    // EventBridge; once the live file carries it, live must equal staged.
    "quotes-warm.yml": "EventBridge",
  };

  it("every staged workflow is complete on its own", () => {
    for (const name of Object.keys(STAGED_MARKERS).concat(NEW_FILES)) {
      const text = pending(name);
      expect(text, name).toMatch(/^name: /m);
      expect(text, name).toMatch(/^on:/m);
      expect(text, name).toMatch(/^jobs:/m);
    }
  });

  it("none of the brand-new workflows is half-installed", () => {
    for (const name of NEW_FILES) {
      const livePath = join(process.cwd(), ".github/workflows", name);
      if (!existsSync(livePath)) continue; // awaiting `workflows: write`
      expect(readFileSync(livePath, "utf8"), `${name} drifted from docs/pending-workflows`).toBe(pending(name));
    }
  });

  it("once an edited workflow is installed it must match the reviewed copy exactly", () => {
    for (const [name, marker] of Object.entries(STAGED_MARKERS)) {
      const livePath = join(process.cwd(), ".github/workflows", name);
      if (!existsSync(livePath)) continue;
      const live = readFileSync(livePath, "utf8");
      if (!live.includes(marker)) continue; // still the pre-audit file: installation pending
      expect(live, `${name} is installed but differs from its reviewed copy`).toBe(pending(name));
    }
  });
});

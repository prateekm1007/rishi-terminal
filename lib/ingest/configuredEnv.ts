// Names-only provider-key presence (founder wiring audit, 2026-12-27).
//
// The values of provider keys are founder-held secrets and are NEVER read
// into logs, responses, or the repo. What operations legitimately needs is
// the SET of names that are configured server-side, so "which keys are
// actually plugged in?" is answerable live (GET /api/ingest/licence-safe/
// status) without Vercel/AWS CLI access. This module returns names only;
// the configuredEnvNames result contains no value material by construction.
export const PROVIDER_ENV_NAMES = [
  "CMC_API_KEY",
  "FMP_API_KEY",
  "FINNHUB_API_KEY",
  "ALPHA_VANTAGE_API_KEY",
  "TWELVE_DATA_API_KEY",
  "COINGECKO_API_KEY",
  "COINGECKO_DEMO_API_KEY",
] as const;

/** Names from `names` whose env value is non-empty and not a template placeholder. */
export function configuredEnvNames(
  env: Record<string, string | undefined>,
  names: readonly string[] = PROVIDER_ENV_NAMES,
): string[] {
  return names.filter((name) => {
    const v = (env[name] ?? "").trim();
    return v.length > 0 && !v.includes("placeholder");
  });
}

/**
 * /api/version — what IS this deployment?
 *
 * Audit 2026-12-27 (item 1): production was serving two different builds at
 * once — Vercel at `ad448c9f`, AWS ECS at `fb26217c`, one merge behind — and
 * nothing in CI compared them. A `/api/version` endpoint exists precisely to
 * answer "which commit am I?", so it has to answer three questions without a
 * human guessing: which SHA, WHICH variable supplied it, and which host this
 * is. The old route asked only the first, from Vercel-specific variables, and
 * returned the bare string "unknown" when none matched — indistinguishable
 * from a real answer to any caller that does not validate the shape.
 *
 * Pure and env-injected so the precedence order is testable rather than
 * assumed. Precedence is deliberate: Vercel first (existing deploy), then the
 * generic variables a container deploy sets, so a new host does not silently
 * report "unknown" the way ECS would have if the deploy workflow had not
 * written the Vercel-named variable.
 */

export type VersionInfo = {
  /** 40-hex commit SHA, or "unknown" — never a guessed value. */
  sha: string;
  /** Which environment variable supplied `sha`; "unknown" when none did. */
  shaSource: string;
  /** Coarse host identity, for the parity gate's table. */
  host: "vercel" | "aws-ecs" | "unknown";
  /** Node runtime, unchanged from before. */
  node: string;
};

const SHA_VARS = [
  // APP_GIT_COMMIT_SHA is the host-neutral name the ECS deploy workflow
  // writes (renamed 2026-12-31, founder order item 3 — "shaSource":
  // "VERCEL_GIT_COMMIT_SHA" on "host": "aws-ecs" confused every reader).
  // VERCEL_GIT_COMMIT_SHA stays as the FALLBACK so the Vercel backup —
  // which injects its own variable natively — still reports its SHA.
  "APP_GIT_COMMIT_SHA",
  "VERCEL_GIT_COMMIT_SHA",
  "NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA",
  "GIT_COMMIT_SHA",
  "SOURCE_VERSION",
  "RAILWAY_GIT_COMMIT_SHA",
] as const;

const SHA_RE = /^[0-9a-f]{40}$/;

export function resolveVersionInfo(env: Record<string, string | undefined>, nodeVersion: string): VersionInfo {
  let sha = "unknown";
  let shaSource = "unknown";
  for (const name of SHA_VARS) {
    const value = (env[name] ?? "").trim();
    if (SHA_RE.test(value)) {
      sha = value;
      shaSource = name;
      break;
    }
  }

  let host: VersionInfo["host"] = "unknown";
  if ((env.VERCEL ?? "").trim() === "1" || (env.VERCEL_ENV ?? "").trim() !== "") {
    host = "vercel";
  } else if (
    (env.AWS_EXECUTION_ENV ?? "").trim() !== "" ||
    (env.ECS_CONTAINER_METADATA_URI_V4 ?? "").trim() !== "" ||
    (env.ECS_CONTAINER_METADATA_URI ?? "").trim() !== ""
  ) {
    host = "aws-ecs";
  }

  return { sha, shaSource, host, node: nodeVersion };
}

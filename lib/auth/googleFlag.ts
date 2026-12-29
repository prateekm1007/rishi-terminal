// lib/auth/googleFlag — the Google sign-in feature flag (server-side).
//
// Issue #619 item 5 ("Google sign-in fails"): the Google provider is
// disabled in the Supabase project, so the button led to the auth
// server's raw "Unsupported provider: provider is not enabled" response.
// A control that cannot work must not render: the button shows only when
// the owner has BOTH enabled the provider in Supabase AND set
// GOOGLE_AUTH_ENABLED=true in the runtime environment. Read per request
// by the server component (never inlined at build — flipping the flag
// needs no rebuild).
//
// Explicit opt-in only: "true" enables; every other value (including
// "1", "yes", "TRUE") keeps the button hidden — a typo must fail closed,
// never show a broken button.

export function googleAuthEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.GOOGLE_AUTH_ENABLED === "true";
}

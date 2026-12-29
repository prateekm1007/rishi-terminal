/**
 * lib/auth/googleProvider — live probe for the Google OAuth provider.
 *
 * #619 P0-5: the /auth/signin Google button led to Supabase's raw JSON
 * (`Unsupported provider: provider is not enabled`). The cause: the
 * provider is disabled in the Supabase project (live settings probe,
 * 2026-12-29: `external.google: false`), and `signInWithOAuth` answers by
 * REDIRECTING the browser — the error never reaches `setError`, the user
 * lands on the raw provider error.
 *
 * The fix: ask before offering. `GET {SUPABASE_URL}/auth/v1/settings` is
 * the same public endpoint the client already authenticates against (the
 * publishable/anon key is public by design); its `external` map lists the
 * enabled providers. Fail closed (C2): a failed probe never shows the
 * button — the email magic-link path stays the honest fallback.
 */

/** Parse the /auth/v1/settings response: true only when the external map
 *  says google is enabled. Anything unexpected is false (never a guess). */
export function googleProviderEnabled(settings: unknown): boolean {
  if (!settings || typeof settings !== "object") return false;
  const ext = (settings as { external?: unknown }).external;
  if (!ext || typeof ext !== "object" || Array.isArray(ext)) return false;
  return (ext as Record<string, unknown>).google === true;
}

/** Probe the live Supabase project. `false` on any failure — missing env,
 *  network error, non-200, unparsable body (fail closed, C2). */
export async function probeGoogleProvider(
  supabaseUrl: string | undefined,
  publishableKey: string | undefined,
): Promise<boolean> {
  if (!supabaseUrl || !publishableKey) return false;
  try {
    const r = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: publishableKey },
    });
    if (!r.ok) return false;
    return googleProviderEnabled(await r.json());
  } catch {
    return false;
  }
}

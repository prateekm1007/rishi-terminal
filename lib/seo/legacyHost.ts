import { LEGACY_VERCEL_ORIGIN, SITE_URL } from './site';

/**
 * FD-34 (delegated founder decision, 2026-12-30): the ECS origin is the ONE
 * canonical origin. The legacy Vercel host must answer with a permanent
 * redirect to it instead of serving a second, older copy of the site.
 *
 * Why this lives in proxy.ts and not in vercel.json: Vercel's published
 * schema (openapi.vercel.sh) allows only `host` (with `value`) and
 * `header` / `cookie` / `query` (with `key`) matchers inside
 * `redirects[].has` / `redirects[].missing` — there is NO `path` matcher.
 * The first FD-34 attempt used `missing: [{ type: "path", … }]` to exempt
 * `/api/*`; Vercel rejected the whole project configuration at deployment
 * creation ("Deployment has failed" one second after the push), so the
 * legacy host kept serving a stale build and main's production deployment
 * was red. A rule the deploy target cannot validate locally is not a
 * contract — this function is (test/v81.fd34.canonical.test.ts).
 *
 * `/api/*` is exempt on purpose: route handlers on the legacy host keep
 * answering (cron invocations and any server-to-server caller must never
 * receive a redirect in place of a JSON response).
 */
export const LEGACY_HOST = new URL(LEGACY_VERCEL_ORIGIN).host;

export function isLegacyHost(host: string | null | undefined): boolean {
  return typeof host === 'string' && host.toLowerCase() === LEGACY_HOST;
}

/**
 * The permanent-redirect target for a request on the legacy host, or null
 * when the request must pass through (any other host, or an /api path).
 * Path and query string are preserved exactly.
 */
export function legacyHostRedirect(input: { host: string | null | undefined; pathname: string; search?: string }): string | null {
  if (!isLegacyHost(input.host)) return null;
  if (input.pathname === '/api' || input.pathname.startsWith('/api/')) return null;
  const search = input.search && input.search.length > 0 ? (input.search.startsWith('?') ? input.search : `?${input.search}`) : '';
  return `${SITE_URL}${input.pathname}${search}`;
}

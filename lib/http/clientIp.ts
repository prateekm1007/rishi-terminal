import 'server-only';

/**
 * lib/http/clientIp — THE client-IP resolver (Constitution rule 14: one
 * source of truth per concept).
 *
 * The rule: take the LAST `X-Forwarded-For` entry, never the first.
 *
 * Verified against the Vercel docs (N4, round 3) —
 * https://vercel.com/docs/headers/request-headers#x-forwarded-for :
 * "we currently overwrite the X-Forwarded-For header and do not forward
 * external IPs. This restriction is in place to prevent IP spoofing." So
 * on Vercel the header holds exactly one entry (the client). Behind a
 * conventional APPENDING proxy the entries are `client, hop1, … hopN`
 * and the value the trusted proxy appended sits LAST — every
 * client-supplied prefix sits EARLIER. Parsing the last entry is
 * therefore correct under both models; parsing the first entry trusts a
 * value the caller can set, which lets a caller mint unlimited
 * rate-limit buckets by rotating a fake prefix.
 *
 * `x-real-ip` is a fallback for local/dev where no proxy chain exists.
 * `'unknown'` is the honest last resort: it is NOT an IP, so every such
 * caller shares one bucket instead of minting new ones.
 *
 * Callers: app/api/chat (the pinned reference semantics, see
 * test/chat.quota.order.test.ts), app/api/fundamentals and
 * app/api/csp-report (SEC-IP: both took the spoofable FIRST entry until
 * this helper landed). test/secIp.forwardedFor.test.ts pins the
 * first-entry regression mechanically.
 */

/** The minimal request shape this helper needs (structural, so unit
 *  tests and route handlers can both pass a NextRequest). */
export interface HeadersRequest {
  headers: { get(name: string): string | null };
}

/** The trusted, platform-set client IP, or 'unknown'. Never throws. */
export function clientIp(req: HeadersRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const parts = fwd
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  const real = req.headers.get('x-real-ip');
  if (real && real.trim()) return real.trim();
  return 'unknown';
}

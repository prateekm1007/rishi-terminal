import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import nextConfig from '../next.config';

/**
 * CSP-ENFORCE (auditor finding #2, 2026-12-24).
 *
 * History this file now pins in order:
 *
 *   Audit retest 2026-10-02, finding A.1: `upgrade-insecure-requests` was
 *   carried inside a Content-Security-Policy Report-Only policy. Per spec
 *   the directive is ignored in report-only mode, and Chrome logs a console
 *   error for it on EVERY pageview — the sole console error on the whole
 *   site, capping Lighthouse best-practices at 96. Fix: keep it on the small
 *   ENFORCED policy.
 *
 *   Then the policy stagnated: `next.config.ts` carried its own
 *   "ENFORCEMENT TARGET: 2026-10-07" while the header stayed
 *   `-Report-Only`, so ~11 weeks of the reviewed policy blocked nothing.
 *   docs/ROADMAP.md:445 states the acceptance verbatim —
 *   `curl -sI https://<prod>/ | grep -i "^content-security-policy:"`
 *   → an ENFORCED header, not `-Report-Only`.
 *
 * The assertions below are STRENGTHENED, not relaxed (rule 23): the old
 * file only checked that two directives existed somewhere; this one pins
 * the whole single-policy shape, forbids the Report-Only twin, and pairs
 * enforcement with the still-wired report collector (C9: the optimization —
 * enforcing — may not trade away the feedback loop it depends on).
 */
// next.config.ts now exports through the bundle-analyzer wrapper whose
// TS type is opaque at this boundary; at runtime (ANALYZE unset) it is the
// plain NextConfig object. Narrow once here.
const cfg = nextConfig as unknown as {
  headers: () => Promise<Array<{ source: string; headers: Array<{ key: string; value: string }> }>>;
};
const applied = await cfg.headers();

// next.config's inferred Header type unions in irrelevant shapes; at runtime
// every entry is a flat { key, value: string } pair. Narrow once at the boundary.
const headerPairs = (applied.find((e: { source: string }) => e.source === '/:path*')
  ?.headers ?? []) as { key: string; value: string }[];

const enforced =
  headerPairs.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
const reportOnly = headerPairs.filter((h) => h.key === 'Content-Security-Policy-Report-Only');

describe('next.config.ts security headers', () => {
  it('applies a header set to every path', () => {
    expect(applied.some((e: { source: string }) => e.source === '/:path*')).toBe(true);
    expect(headerPairs.length).toBeGreaterThan(0);
  });

  it('ships NO Report-Only twin — one policy binds (CSP-ENFORCE)', () => {
    expect(reportOnly).toEqual([]);
  });

  it('the enforced policy is the full reviewed directive set, not the old two-directive stub', () => {
    for (const directive of [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      'upgrade-insecure-requests',
    ]) {
      expect(enforced, directive).toContain(directive);
    }
  });

  it('keeps every connect-src origin the app actually talks to', () => {
    for (const origin of [
      "'self'",
      'https://*.supabase.co',
      'wss://*.supabase.co',
      'https://generativelanguage.googleapis.com',
      'https://www.nseindia.com',
      'https://query1.finance.yahoo.com',
      'https://api.coingecko.com',
      'https://open.er-api.com',
    ]) {
      expect(enforced, origin).toContain(origin);
    }
  });

  it('frame-ancestors stays none (regression guard, T9)', () => {
    expect(enforced).toContain("frame-ancestors 'none'");
  });

  it('the violation collector is still wired inside the enforced policy (C9 paired guard)', () => {
    expect(enforced).toContain('report-uri /api/csp-report');
    expect(enforced).toContain('report-to csp-endpoint');
    expect(headerPairs.find((h) => h.key === 'Reporting-Endpoints')?.value ?? '').toContain(
      '/api/csp-report',
    );
    // …and the endpoint it names exists.
    expect(existsSync(path.resolve(__dirname, '..', 'app', 'api', 'csp-report', 'route.ts'))).toBe(
      true,
    );
  });

  it("'unsafe-inline' is documented as a known gap, not accidentally dropped or widened", () => {
    // The initial posture keeps 'unsafe-inline'/'unsafe-eval' (Next.js inline
    // bootstrap). Tightening is a nonce-based follow-up; this pin makes the
    // posture explicit so it cannot drift silently in either direction.
    const source = readFileSync(path.resolve(__dirname, '..', 'next.config.ts'), 'utf8');
    expect(source).toContain("'unsafe-inline'");
    expect(source).toMatch(/nonce-based/i);
  });
});

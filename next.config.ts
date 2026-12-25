import type { NextConfig } from "next";
// Z5/Y6: @next/bundle-analyzer — off by default, enabled only with
// ANALYZE=true, so CI/production builds are byte-identical to before.
// Usage: ANALYZE=true npm run build  → .next/analyze/{nodejs,edge,nodejsclient}*.html
// (Needs `next build --webpack` for a report — Turbopack prints none; the
// webpack build currently fails a pre-existing route-type check, defect
// ledger.) ESM import: the CJS require form trips the repo's
// no-require-imports error (Rule 23 — no disables).
import withBundleAnalyzer from "@next/bundle-analyzer";



// Remediation T9 — baseline security headers.
//
// CSP (CSP-ENFORCE, auditor finding #2, 2026-12-24): ENFORCED, not
// Report-Only. The policy below shipped as `Content-Security-Policy-
// Report-Only` with its own "ENFORCEMENT TARGET: 2026-10-07" comment; that
// date passed ~11 weeks ago and the only enforced policy was
// `frame-ancestors 'none'; upgrade-insecure-requests`, so every other
// directive was advisory and blocked nothing. docs/ROADMAP.md:445 states
// the acceptance as `curl -sI https://<prod>/ | grep -i
// "^content-security-policy:"` returning an ENFORCED header.
//
// The directive set is UNCHANGED from the reviewed report-only policy —
// only its delivery changed — so enforcement cannot newly block a source
// the app did not already declare:
//   - 'unsafe-inline' / 'unsafe-eval' stay for now (Next.js inline theme
//     bootstrap in app/layout.tsx, React refresh in dev). Removing them is
//     a separate, nonce-based change with its own PR — dropping them here
//     would break the app, and silently loosening anything is worse.
//   - img-src still allows any https origin; fonts stay on
//     fonts.googleapis.com / fonts.gstatic.com.
//   - connect-src lists exactly the origins the server-side transports and
//     the Supabase browser client use.
// A directive that turns out to be wrong is now VISIBLE (a blocked
// resource) instead of silent, and /api/csp-report still collects the
// violation (report-uri + report-to are part of the enforced policy), so
// the feedback loop survives the flip.
//
// Audit retest 2026-10-02 (A.1): `upgrade-insecure-requests` is spec-ignored
// inside a Report-Only policy and Chrome logs a console error on EVERY
// pageview — it was the sole console error on the whole site. It is carried
// on the enforced policy (the deployment is HTTPS-only behind HSTS preload,
// so upgrading http:// subresources is belt-and-braces and breaks nothing).
const cspPolicy = [
  "default-src 'self'",
  // inline theme bootstrap in app/layout.tsx;
  // 'unsafe-eval' needed by next dev / React refresh in development.
  // (Commit M4: the Razorpay checkout origins are gone — payments retired.)
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://*.supabase.co https://*.supabase.in wss://*.supabase.co https://generativelanguage.googleapis.com https://www.nseindia.com https://query1.finance.yahoo.com https://query2.finance.yahoo.com https://api.coingecko.com https://open.er-api.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // Carried from the retired two-directive enforced stub (audit retest
  // 2026-10-02, A.1): listing it here is only meaningful because THIS
  // policy is now enforced — in a report-only policy the directive is
  // spec-ignored and consoles an error on every pageview.
  "upgrade-insecure-requests",
  // R8: violations land on /api/csp-report (logged server-side, rate-limited).
  // These stay INSIDE the enforced policy: a blocked resource is still
  // reported, so the collector keeps earning its keep after the flip.
  "report-uri /api/csp-report",
  "report-to csp-endpoint",
].join('; ');

const securityHeaders = [
  // R8: named reporting endpoint group for report-to (modern browsers).
  { key: 'Reporting-Endpoints', value: 'csp-endpoint="/api/csp-report"' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // THE one policy, enforced (CSP-ENFORCE). No Report-Only twin: two
  // policies would double-report every violation and leave a reader asking
  // which one binds.
  { key: 'Content-Security-Policy', value: cspPolicy },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
  },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  typescript: {
    ignoreBuildErrors: false,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
  async redirects() {
    // T12: renamed/legacy NSE symbols 308-redirect to the canonical symbol.
    // Source of truth: lib/registry/tickerAliases.json (require works in
    // plain-JS next.config; TS modules import the same JSON).
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- next.config is CommonJS by design
    const aliasMap = require("./lib/registry/tickerAliases.json");
    const aliasRedirects = Object.entries(aliasMap)
      .filter(([oldSym]) => !oldSym.startsWith("$"))
      .map(([oldSym, canonical]) => ({
        source: `/stock/${oldSym}`,
        destination: `/stock/${encodeURIComponent(String(canonical))}`,
        permanent: true,
      }));
    return [
      ...aliasRedirects,
      // SR (founder directive 6, 2026-10-06): the screener product surface
      // is renamed to Stocks at /stocks; /screener 308-redirects (query
      // strings are preserved by Next.js redirects). API routes under
      // /api/screener/* are internal transport and keep their paths.
      {
        source: '/screener',
        destination: '/stocks',
        permanent: true,
      },
      {
        source: '/crypto/MATIC',
        destination: '/crypto/POL',
        permanent: true,
      },
      {
        source: '/crypto/MKR',
        destination: '/crypto/SKY',
        permanent: true,
      },
      {
        source: '/commodity/:symbol',
        destination: '/commodities/:symbol',
        permanent: true,
      },
      {
        source: '/portfolio',
        destination: '/lab?tab=holdings',
        permanent: true,
      },
      {
        source: '/watchlist',
        destination: '/lab?tab=watchlist',
        permanent: true,
      },
      {
        source: '/compare',
        destination: '/lab?tab=compare',
        permanent: true,
      },
      {
        source: '/backtest',
        destination: '/lab',
        permanent: true,
      },
    ];
  },
};

export default withBundleAnalyzer({ enabled: process.env.ANALYZE === "true" })(nextConfig);
/**
 * Commit N1 (founder decision 2026-10-02: Portfolio Lab works without
 * sign-in) — the PROXY behavior, verified end to end.
 *
 * The path LIST lives in lib/auth/protectedPaths.ts and is unit-pinned by
 * test/protectedPaths.test.ts. This file pins the actual proxy FUNCTION:
 * with Supabase session resolution mocked to "signed out",
 *   - /lab (and /lab?tab=…) passes through — no sign-in redirect;
 *   - /alerts: the PAGE is public since P4-SECONDARY-ROUTES (sample
 *     preview); every other protected path still redirects;
 *   - '/portfolio' (no such route) is not walled either — an honest 404
 *     beats a sign-in wall.
 *
 * Rule 21: the /lab cases FAIL on the pre-N1 proxy (it redirected every
 * signed-out /lab request to /auth/signin).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Signed-out user for every proxy run in this file.
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
  }),
}));

import { proxy } from "@/proxy";
import { NextRequest } from "next/server";

function req(path: string): NextRequest {
  return new NextRequest(`https://rishi-terminal.vercel.app${path}`);
}

// The proxy's protected-path logic only runs when Supabase env is present
// (otherwise it passes through untouched). Stub the env so the gate is
// actually exercised — without this the behavioral cases below are vacuous.
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://stub.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "stub-anon-key");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Commit N1 — the proxy no longer walls off Portfolio Lab", () => {
  it("MUST FAIL PRE-N1: GET /lab signed-out passes through (no sign-in redirect)", async () => {
    const res = await proxy(req("/lab"));
    expect(res.headers.get("location")).toBeNull();
    expect([200, null, undefined]).toContain(res.status);
  });

  it("MUST FAIL PRE-N1: GET /lab?tab=compare signed-out keeps its query (no redirect)", async () => {
    const res = await proxy(req("/lab?tab=compare"));
    expect(res.headers.get("location")).toBeNull();
  });

  it("GET /portfolio (no such route) is not walled — an honest 404 beats a sign-in wall", async () => {
    const res = await proxy(req("/portfolio"));
    expect(res.headers.get("location")).toBeNull();
  });

  // P4-SECONDARY-ROUTES (re-pinned contract change): the /alerts PAGE is
  // public — an anonymous visitor sees a labelled SAMPLE preview
  // (app/alerts/page.tsx). proxy.ts exempts ONLY that page path; the
  // protected-path gate itself still redirects every other protected path
  // (pinned by test/p4SecondaryRoutes.sourcePins.test.ts), and /api/alerts*
  // answers anonymous callers with 401 server-side (test/d3.alertsServer).
  it("GET /alerts signed-out passes through — the page is public (P4)", async () => {
    const res = await proxy(req("/alerts"));
    expect(res.headers.get("location")).toBeNull();
    expect([200, null, undefined]).toContain(res.status);
  });

  it("positive control: the redirect gate still fires — a protected path that is NOT the alerts page redirects", async () => {
    // Same matcher the proxy applies after the P4 exemption: any protected
    // path other than the /alerts page is still sent to sign-in.
    const { isProtectedPath } = await import("@/lib/auth/protectedPaths");
    const proxies = await import("@/proxy");
    expect(typeof proxies.P4_PUBLIC_ALERTS_PAGE).toBe("string");
    // /alerts/<sub> paths stay protected (segment match) — only the page is public.
    const res = await proxy(req("/alerts/some-subpage"));
    const location = res.headers.get("location") ?? "";
    expect(isProtectedPath("/alerts/some-subpage")).toBe(true);
    expect(location).toContain("/auth/signin");
    expect(location).toContain("next=%2Falerts%2Fsome-subpage");
  });

  it("path-segment matching is preserved (R9): /laboratory is not /lab, /alerts-foo is not /alerts", async () => {
    const laboratory = await proxy(req("/laboratory"));
    expect(laboratory.headers.get("location")).toBeNull();
    const alertsFoo = await proxy(req("/alerts-foo"));
    expect(alertsFoo.headers.get("location")).toBeNull();
  });
});

// ── Commit O / U5 (founder round 6): unknown stock symbols must return a
// REAL 404. The page component calls notFound(), but the segment's
// loading.tsx streams the shell first — the docs' sanctioned fix is the
// proxy-level existence check (Next.js docs, loading.md "Status Codes":
// "run this check in proxy ... produce a 404 response"). ──────────────────
describe("MUST FAIL PRE-U5: unknown stock symbols 404 at the proxy, before streaming", () => {
  it("GET /stock/ZZZZ (not in the security master) -> 404", async () => {
    const res = await proxy(req("/stock/ZZZZ"));
    expect(res.status).toBe(404);
  });

  it("GET /stock/reliance unknown-case is not 404 — the page handles alias/canonical flow", async () => {
    const res = await proxy(req("/stock/reliance"));
    // RELIANCE is canonical (uppercase); a lowercase variant is still in
    // the registry's normalized identity — the proxy must NOT block it.
    expect(res.status).not.toBe(404);
  });

  it("non-stock paths are untouched by the registry gate", async () => {
    const res = await proxy(req("/lab"));
    expect(res.status).not.toBe(404);
  });
});

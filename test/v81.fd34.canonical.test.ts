/**
 * FD-34 (30 Dec 2026) — the ECS origin is the single canonical production
 * origin; Vercel is a preview surface and is never canonical.
 *
 * Fail-first on main before the fix: the origin constant, three asset pages
 * and the breadth route hardcoded rishi-terminal.vercel.app, and vercel.json
 * had no redirect. These tests pin the contract so it cannot drift back.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

// The proxy's session refresh is irrelevant to the legacy-host rule (it
// runs first); a signed-out stub keeps the function testable without env.
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
  }),
}));

const ECS_ORIGIN = "https://ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws";
const LEGACY = "rishi-terminal.vercel.app";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !p.includes("node_modules")) out.push(p);
  }
  return out;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("FD-34 — one canonical origin", () => {
  it("defaults to the ECS origin and honours a deploy-time override (custom domain) exactly once", async () => {
    // unset and blank both fall back to the ECS origin (a blank env must never blank the canonical)
    vi.stubEnv("SITE_URL", undefined!);
    const mod = await import("@/lib/seo/site");
    expect(mod.SITE_URL).toBe(ECS_ORIGIN);
    vi.resetModules();
    vi.stubEnv("SITE_URL", "  ");
    const blank = await import("@/lib/seo/site");
    expect(blank.SITE_URL).toBe(ECS_ORIGIN);
    expect(mod.LEGACY_VERCEL_ORIGIN).toBe(`https://${LEGACY}`);
    vi.resetModules();
    vi.stubEnv("SITE_URL", "https://rishi.example.invest/");
    const custom = await import("@/lib/seo/site");
    expect(custom.SITE_URL).toBe("https://rishi.example.invest");
  });

  it("no app or lib source hardcodes the legacy Vercel origin outside the named constant", () => {
    const offenders: string[] = [];
    for (const f of [...walk("app"), ...walk("lib")]) {
      if (f.endsWith(join("lib", "seo", "site.ts"))) continue;
      if (readFileSync(f, "utf8").includes(LEGACY)) offenders.push(f);
    }
    // positive control: the constant itself does carry the legacy host (the redirect needs it)
    expect(readFileSync(join("lib", "seo", "site.ts"), "utf8")).toContain(LEGACY);
    expect(offenders, `legacy origin hardcoded in: ${offenders.join(", ")}`).toEqual([]);
  });

  it("robots.txt points the sitemap at the canonical origin", async () => {
    vi.stubEnv("SITE_URL", "");
    const { default: robots } = await import("@/app/robots");
    const doc = robots();
    expect(doc.sitemap).toBe(`${ECS_ORIGIN}/sitemap.xml`);
    expect(JSON.stringify(doc)).not.toContain("vercel.app");
  });

  it("every sitemap entry is absolute on the canonical origin — none on Vercel", async () => {
    vi.stubEnv("SITE_URL", "");
    const { default: sitemap } = await import("@/app/sitemap");
    const urls = sitemap().map((e) => e.url);
    expect(urls.length).toBeGreaterThan(900);
    for (const u of urls) expect(u.startsWith(`${ECS_ORIGIN}/`), `not on the canonical origin: ${u}`).toBe(true);
    expect(urls.some((u) => u.includes("vercel.app"))).toBe(false);
  });

  // ── Legacy-host redirect (the second half of FD-34) ──────────────────
  //
  // FAIL-FIRST on the first #670 attempt (merged f3f8cbbe): its rule lived
  // in vercel.json as `missing: [{ type: "path", value: "/api/(.*)" }]`.
  // Vercel's published schema (openapi.vercel.sh → redirects.items
  // .properties.has/missing.items.anyOf) admits only `host` (+`value`) and
  // `header`/`cookie`/`query` (+`key`); a `path` matcher does not exist
  // there. Vercel rejected the configuration at deployment creation
  // ("Deployment has failed" 1 s after the push, deployment 8953520445), the
  // legacy host kept serving a stale build and main's production deployment
  // was red. Two guards follow: the config is validated against that
  // matcher vocabulary, and the rule itself moved into proxy.ts via a pure
  // function that CAN be tested here.
  const VERCEL_MATCHER_TYPES = ["host", "header", "cookie", "query"] as const;

  it("vercel.json only uses matcher types Vercel's schema admits (a `path` matcher fails the whole deployment)", () => {
    const v = JSON.parse(readFileSync("vercel.json", "utf8")) as {
      redirects?: Array<{ has?: Array<Record<string, unknown>>; missing?: Array<Record<string, unknown>> }>;
      rewrites?: Array<{ has?: Array<Record<string, unknown>>; missing?: Array<Record<string, unknown>> }>;
    };
    const items = [...(v.redirects ?? []), ...(v.rewrites ?? [])].flatMap((r) => [...(r.has ?? []), ...(r.missing ?? [])]);
    for (const m of items) {
      expect(VERCEL_MATCHER_TYPES, `matcher type ${(m.type as string)} is not in Vercel's schema`).toContain(m.type);
      if (m.type === "host") expect(typeof m.value, "host matcher needs a value").toBe("string");
      else expect(typeof m.key, `${String(m.type)} matcher needs a key`).toBe("string");
    }
    // Positive control: the vocabulary itself is the one the schema lists.
    expect(VERCEL_MATCHER_TYPES).not.toContain("path");
  });

  it("the legacy production host permanently redirects to the canonical origin, path and query preserved", async () => {
    const { legacyHostRedirect, LEGACY_HOST } = await import("../lib/seo/legacyHost");
    expect(LEGACY_HOST).toBe(LEGACY);
    expect(legacyHostRedirect({ host: LEGACY, pathname: "/", search: "" })).toBe(`${ECS_ORIGIN}/`);
    expect(legacyHostRedirect({ host: LEGACY, pathname: "/stocks", search: "" })).toBe(`${ECS_ORIGIN}/stocks`);
    expect(legacyHostRedirect({ host: LEGACY, pathname: "/stock/RELIANCE", search: "?tab=evidence" })).toBe(
      `${ECS_ORIGIN}/stock/RELIANCE?tab=evidence`,
    );
    // host matching is case-insensitive (HTTP host names are)
    expect(legacyHostRedirect({ host: "RISHI-Terminal.Vercel.App", pathname: "/lab" })).toBe(`${ECS_ORIGIN}/lab`);
  });

  it("CONTROL — /api routes on the legacy host pass through (a redirect is never an API response), and no other host redirects", async () => {
    const { legacyHostRedirect } = await import("../lib/seo/legacyHost");
    expect(legacyHostRedirect({ host: LEGACY, pathname: "/api/prices", search: "?symbols=RELIANCE" })).toBeNull();
    expect(legacyHostRedirect({ host: LEGACY, pathname: "/api", search: "" })).toBeNull();
    expect(legacyHostRedirect({ host: "ri-2ee86e92ce714a90a2695afa519769ee.ecs.ap-southeast-2.on.aws", pathname: "/" })).toBeNull();
    expect(legacyHostRedirect({ host: "localhost:3000", pathname: "/" })).toBeNull();
    expect(legacyHostRedirect({ host: null, pathname: "/" })).toBeNull();
  });

  it("proxy.ts applies the legacy-host redirect first, before any session work (a 308, not a vercel.json rule)", () => {
    const src = readFileSync("proxy.ts", "utf8");
    const call = src.indexOf("legacyHostRedirect({");
    const session = src.indexOf("createServerClient(");
    expect(call, "proxy.ts does not call legacyHostRedirect").toBeGreaterThan(-1);
    expect(session, "proxy.ts no longer creates the Supabase server client").toBeGreaterThan(-1);
    expect(call, "the legacy-host redirect must run before the session refresh").toBeLessThan(session);
    expect(src).toMatch(/NextResponse\.redirect\(\s*legacyTarget\s*,\s*308\s*\)/);
  });

  it("the real proxy() answers the legacy host with a 308 to the canonical origin (Host header as a server sets it)", async () => {
    const { proxy } = await import("@/proxy");
    const { NextRequest } = await import("next/server");
    const get = (host: string, path: string) =>
      proxy(new NextRequest(`https://${host}${path}`, { headers: { host } }));
    const page = await get(LEGACY, "/lab?tab=compare");
    expect(page.status).toBe(308);
    expect(page.headers.get("location")).toBe(`${ECS_ORIGIN}/lab?tab=compare`);
    const home = await get(LEGACY, "/");
    expect(home.status).toBe(308);
    expect(home.headers.get("location")).toBe(`${ECS_ORIGIN}/`);
    // CONTROL: an API route on the legacy host is never a redirect …
    const api = await get(LEGACY, "/api/prices?symbols=RELIANCE");
    expect(api.headers.get("location")).toBeNull();
    // … and the canonical host itself is untouched.
    const own = await get(new URL(ECS_ORIGIN).host, "/lab?tab=compare");
    expect(own.headers.get("location")).toBeNull();
  });
});

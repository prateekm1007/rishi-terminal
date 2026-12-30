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

  it("vercel.json 301-redirects the legacy production host to the canonical origin, except /api/ paths", () => {
    const v = JSON.parse(readFileSync("vercel.json", "utf8")) as { redirects?: Array<Record<string, unknown>> };
    const r = (v.redirects ?? []).find((x) => JSON.stringify(x.has ?? []).includes(LEGACY));
    expect(r, "no redirect for the legacy production host").toBeTruthy();
    expect(r!.permanent).toBe(true);
    expect(r!.source).toBe("/(.*)");
    expect(r!.destination).toBe(`${ECS_ORIGIN}/$1`);
    // ingestion/cron endpoints keep working on the legacy host during the transition
    expect(JSON.stringify(r!.missing ?? [])).toContain("/api/");
  });
});

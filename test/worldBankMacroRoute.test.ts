/**
 * #528 reconciled onto #527 @ 6621d86 (auditor direction 2026-12-26):
 * the World Bank API route + pulse panel delta ONLY — the fetcher is
 * #527's canonical lib/ingest/licenceSafeSources.fetchWorldBankMacro.
 *
 * Pins:
 *  - dedup: route imports the canonical fetcher; NO upstream World
 *    Bank URL anywhere in the route or the pulse page; the duplicate
 *    lib/macro/worldBank.ts from #528 does not exist;
 *  - latest-year selection per indicator, reserves scaled USD → Bn;
 *  - register attribution rides verbatim ("World Bank");
 *  - country validation (ISO2) → 400 before any upstream call;
 *  - total failure → generic 503, no upstream reason text (Rule 10).
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

import { GET } from "@/app/api/macro/worldbank/route";

function wbBody(code: string, rows: Array<{ date: string; value: number | null }>) {
  return [
    { page: 1, pages: 1, per_page: 3, total: rows.length, sourceid: "2", lastupdated: "2026-12-16" },
    rows.map((r) => ({
      indicator: { id: code, value: `${code} name` },
      country: { id: "IN", value: "India" },
      countryiso3code: "IND",
      date: r.date,
      value: r.value,
      unit: "",
      obs_status: "",
      decimal: 1,
    })),
  ];
}

const BODIES: Record<string, Array<{ date: string; value: number | null }>> = {
  "NY.GDP.MKTP.KD.ZG": [
    { date: "2026", value: null },
    { date: "2025", value: 7.82 },
    { date: "2024", value: 7.19 },
  ],
  "FP.CPI.TOTL.ZG": [{ date: "2025", value: 4.6 }],
  "SL.UEM.TOTL.ZG.NE": [{ date: "2025", value: 3.5 }],
  "FR.INR.RSIN": [{ date: "2025", value: 6.87e11 }],
};

function stubWorldBankFetch() {
  const fn = vi.fn(async (input: unknown) => {
    const url = String(input);
    expect(url).toContain("api.worldbank.org");
    const code = Object.keys(BODIES).find((c) => url.includes(c));
    const rows = code ? BODIES[code] : [];
    return new Response(JSON.stringify(wbBody(code ?? "?", rows)), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const req = (url: string) => ({ nextUrl: new URL(url) }) as never;

describe("GET /api/macro/worldbank — canonical-fetcher presentation delta", () => {
  it("maps latest years, scales reserves to USD Bn, carries register attribution", async () => {
    stubWorldBankFetch();
    const res = await GET(req("http://x/api/macro/worldbank?country=IN"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe("World Bank");
    expect(body.feedId).toBe("world-bank-macro");
    expect(body.attribution).toBe("World Bank");

    interface Ind { code: string; label: string; unit: string; value: number; year: number }
    const byCode = new Map<string, Ind>(body.indicators.map((i: Ind) => [i.code, i]));
    expect(byCode.get("NY.GDP.MKTP.KD.ZG")).toMatchObject({ year: 2025, value: 7.82, unit: "% YoY" });
    expect(byCode.get("FR.INR.RSIN")?.unit).toBe("USD Bn");
    expect(byCode.get("FR.INR.RSIN")?.value).toBeCloseTo(687, 6);
    expect(byCode.get("FP.CPI.TOTL.ZG")?.year).toBe(2025);
    for (const ind of body.indicators) {
      expect(Number.isInteger(ind.year)).toBe(true);
      expect(Number.isFinite(ind.value)).toBe(true);
    }
  });

  it("defaults to IN when no country param is given", async () => {
    stubWorldBankFetch();
    const res = await GET(req("http://x/api/macro/worldbank"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.country).toBe("IN");
  });

  it("rejects a non-ISO2 country with 400 before any upstream call", async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    const res = await GET(req("http://x/api/macro/worldbank?country=IND"));
    expect(res.status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });

  it("total upstream failure → generic 503, fetcher reason never leaks (Rule 10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("secret upstream host wb.internal.example refused");
      }),
    );
    const res = await GET(req("http://x/api/macro/worldbank?country=IN"));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain("wb.internal.example");
    expect(JSON.stringify(body)).not.toContain("refused");
    expect(body.error).toBe("Macro reference unavailable");
  });
});

describe("dedup contract — #527 fetcher is the only World Bank fetch", () => {
  it("route imports the canonical fetcher and names no upstream URL", () => {
    const src = readFileSync(path.join(process.cwd(), "app/api/macro/worldbank/route.ts"), "utf8");
    expect(src).toContain("@/lib/ingest/licenceSafeSources");
    expect(src).toContain("fetchWorldBankMacro");
    expect(src).not.toContain("api.worldbank.org");
  });

  it("pulse page consumes the route only (no direct upstream fetch)", () => {
    const src = readFileSync(path.join(process.cwd(), "app/pulse/page.tsx"), "utf8");
    expect(src).toContain("/api/macro/worldbank");
    expect(src).not.toContain("api.worldbank.org");
  });

  it("the duplicate #528 fetcher module does not exist", () => {
    expect(existsSync(path.join(process.cwd(), "lib/macro/worldBank.ts"))).toBe(false);
  });
});

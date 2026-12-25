/**
 * Sourcing audit (2026-12-25) direction 2 — World Bank annual macro
 * reference wiring: parser discipline + route contract.
 *
 * Fail-first properties pinned here:
 *  - latest NON-NULL year wins (null years are unobserved, skipped);
 *  - malformed shapes fail closed (null observation, never a guess);
 *  - presentation scale applies (reserves USD → USD Bn);
 *  - one indicator's upstream failure omits only that indicator;
 *  - total failure answers generic 503 with no upstream text;
 *  - a malformed country param is a 400, never forwarded upstream.
 */
import { describe, expect, it, vi, afterEach } from "vitest";

import {
  latestWorldBankObservation,
  worldBankSourceUpdatedAt,
  WORLD_BANK_INDICATORS,
  fetchWorldBankMacro,
} from "@/lib/macro/worldBank";
import { GET } from "@/app/api/macro/worldbank/route";

const gdpDef = WORLD_BANK_INDICATORS[0];
const reservesDef = WORLD_BANK_INDICATORS.find((d) => d.code === "FI.RES.TOTL.CD")!;

function wbBody(rows: Array<{ date: string; value: number | null }>, lastupdated = "2026-12-16") {
  return [
    { page: 1, pages: 1, per_page: 50, total: rows.length, sourceid: "2", lastupdated },
    rows.map((r) => ({
      indicator: { id: "X", value: "X" },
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

describe("World Bank parser — latest non-null observation, fail-closed", () => {
  it("picks the newest year with a value, skipping null years", () => {
    const body = wbBody([
      { date: "2026", value: null },
      { date: "2025", value: 7.81882437165595 },
      { date: "2024", value: 7.19386279098725 },
    ]);
    const obs = latestWorldBankObservation(body, gdpDef);
    expect(obs).toMatchObject({ code: "NY.GDP.MKTP.KD.ZG", year: 2025, unit: "% YoY" });
    expect(obs!.value).toBeCloseTo(7.81882437165595, 12);
  });

  it("applies the presentation scale (reserves USD → USD Bn)", () => {
    const body = wbBody([{ date: "2025", value: 6.87e11 }]);
    const obs = latestWorldBankObservation(body, reservesDef);
    expect(obs!.value).toBeCloseTo(687, 6);
    expect(obs!.unit).toBe("USD Bn");
  });

  it("malformed bodies yield null, never a fabricated zero", () => {
    expect(latestWorldBankObservation(null, gdpDef)).toBeNull();
    expect(latestWorldBankObservation({}, gdpDef)).toBeNull();
    expect(latestWorldBankObservation([{}, []], gdpDef)).toBeNull();
    expect(latestWorldBankObservation(wbBody([{ date: "2025", value: null }]), gdpDef)).toBeNull();
    expect(latestWorldBankObservation(wbBody([{ date: "20X5", value: 1 }]), gdpDef)).toBeNull();
  });

  it("carries the API lastupdated stamp verbatim", () => {
    expect(worldBankSourceUpdatedAt(wbBody([]))).toBe("2026-12-16");
    expect(worldBankSourceUpdatedAt(null)).toBeNull();
  });
});

function routedFetch(overrides: Record<string, () => Response>) {
  return vi.fn(async (input: unknown) => {
    const url = String(input);
    for (const [needle, make] of Object.entries(overrides)) {
      if (url.includes(needle)) return make();
    }
    return new Response(JSON.stringify(wbBody([{ date: "2025", value: 1.5 }])), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchWorldBankMacro — per-indicator omission, total-failure throw", () => {
  it("omits only the failing indicator", async () => {
    const fetchFn = routedFetch({
      "NY.GDP.MKTP.KD.ZG": () =>
        new Response(JSON.stringify(wbBody([{ date: "2025", value: 7.82 }])), { status: 200 }),
      "FP.CPI.TOTL.ZG": () => {
        throw new TypeError("upstream down");
      },
    }) as unknown as typeof fetch;
    const macro = await fetchWorldBankMacro("IND", fetchFn);
    expect(macro.source).toBe("World Bank");
    expect(macro.indicators.some((i) => i.code === "NY.GDP.MKTP.KD.ZG")).toBe(true);
    expect(macro.indicators.some((i) => i.code === "FP.CPI.TOTL.ZG")).toBe(false);
  });

  it("throws when every indicator fails (route maps to 503)", async () => {
    const fetchFn = (async () => {
      throw new Error("all down");
    }) as unknown as typeof fetch;
    await expect(fetchWorldBankMacro("IND", fetchFn)).rejects.toThrow();
  });
});

describe("GET /api/macro/worldbank — route contract", () => {
  const req = (url: string) => ({ nextUrl: new URL(url) }) as never;

  it("rejects a malformed country param with 400 before any upstream call", async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    const res = await GET(req("http://x/api/macro/worldbank?country=IN!!"));
    expect(res.status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });

  it("serves sourced annual observations with years attached", async () => {
    vi.stubGlobal(
      "fetch",
      routedFetch({
        "NY.GDP.MKTP.KD.ZG": () =>
          new Response(JSON.stringify(wbBody([{ date: "2025", value: 7.82 }])), { status: 200 }),
      }),
    );
    const res = await GET(req("http://x/api/macro/worldbank?country=IND"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toBe("World Bank");
    expect(body.country).toBe("IND");
    const gdp = body.indicators.find((i: { code: string }) => i.code === "NY.GDP.MKTP.KD.ZG");
    expect(gdp).toMatchObject({ year: 2025, value: 7.82 });
    for (const ind of body.indicators) {
      expect(typeof ind.year).toBe("number");
      expect(Number.isFinite(ind.value)).toBe(true);
    }
  });

  it("total upstream failure → generic 503, no upstream text (Rule 10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("secret upstream host wb.internal.example refused");
      }),
    );
    const res = await GET(req("http://x/api/macro/worldbank"));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain("wb.internal.example");
    expect(body.detail).toBeUndefined();
  });
});

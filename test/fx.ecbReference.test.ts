// [coder-4d10d552] Fail-first contract for the #526 route delta.
// Network access and independent reconciliation remain owned by #527.
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetchFrankfurterWithReconciliation: vi.fn(),
}));

vi.mock("@/lib/ingest/licenceSafeSources", () => ({
  fetchFrankfurterWithReconciliation: mocks.fetchFrankfurterWithReconciliation,
}));

import { ECB_REFERENCE_SOURCE, fetchEcbReference } from "@/lib/fx/ecbReference";
import { GET } from "@/app/api/fx/reference/route";

const DATE = "2026-12-24";
const FETCHED_AT = "2026-12-25T16:00:00.000Z";

function row(currency: string, value: number) {
  return {
    feedId: "frankfurter-ecb-fx",
    symbol: `USD${currency}`,
    period: DATE,
    value,
    unit: `${currency}_per_USD`,
    currency,
    observedAt: `${DATE}T00:00:00.000Z`,
    source: "frankfurter",
    attribution: "European Central Bank (via Frankfurter)",
    attributes: { base: "USD", kind: "reference-daily" },
  };
}

const liveResult = {
  status: "LIVE" as const,
  feedId: "frankfurter-ecb-fx",
  fetchedAt: FETCHED_AT,
  rows: [row("INR", 92.89), row("EUR", 0.93502), row("GBP", 0.78278), row("JPY", 161.95)],
  warnings: [],
  reconciliation: {
    verdict: "MATCH" as const,
    compared: ["INR", "GBP", "JPY"],
    maxDivergencePct: 0.1,
  },
};

beforeEach(() => {
  mocks.fetchFrankfurterWithReconciliation.mockReset();
});

describe("ECB daily reference FX — canonical #527 source, honest public delta", () => {
  it("maps matched canonical rows without inventing tradable fields", async () => {
    mocks.fetchFrankfurterWithReconciliation.mockResolvedValue(liveResult);

    const result = await fetchEcbReference(["INR", "EUR"]);

    expect(result.status).toBe("LIVE");
    expect(result).toMatchObject({
      kind: "reference-daily",
      source: ECB_REFERENCE_SOURCE,
      base: "USD",
      date: DATE,
      rates: { INR: 92.89, EUR: 0.93502, GBP: 0.78278, JPY: 161.95 },
      fetchedAt: FETCHED_AT,
    });
    expect(result).not.toHaveProperty("bid");
    expect(result).not.toHaveProperty("ask");
    expect(result).not.toHaveProperty("spread");
    expect(mocks.fetchFrankfurterWithReconciliation).toHaveBeenCalledWith(
      expect.any(Function),
      { symbols: ["INR", "EUR"], timeoutMs: 8000 },
    );
  });

  it("serves the route with no-store caching and the same observation date", async () => {
    mocks.fetchFrankfurterWithReconciliation.mockResolvedValue(liveResult);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store, max-age=0");
    expect(body).toMatchObject({
      status: "LIVE",
      kind: "reference-daily",
      source: ECB_REFERENCE_SOURCE,
      date: DATE,
      rates: { INR: 92.89, EUR: 0.93502, GBP: 0.78278, JPY: 161.95 },
    });
  });

  it("suppresses every rate when independent ECB reconciliation diverges", async () => {
    mocks.fetchFrankfurterWithReconciliation.mockResolvedValue({
      ...liveResult,
      reconciliation: { verdict: "DIVERGENT", compared: ["INR"], maxDivergencePct: 2.5 },
    });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe("UNAVAILABLE");
    expect(body.date).toBeNull();
    expect(body.rates).toEqual({});
    expect(JSON.stringify(body)).not.toContain("DIVERGENT");
  });

  it("fails closed on canonical unavailability and schema drift", async () => {
    mocks.fetchFrankfurterWithReconciliation.mockResolvedValueOnce({
      status: "UNAVAILABLE",
      feedId: "frankfurter-ecb-fx",
      fetchedAt: FETCHED_AT,
      reason: "provider HTTP 500",
      rows: [],
    });
    const unavailable = await GET();
    expect(unavailable.status).toBe(503);
    expect((await unavailable.json()).rates).toEqual({});

    mocks.fetchFrankfurterWithReconciliation.mockResolvedValueOnce({
      ...liveResult,
      rows: [{ ...row("INR", 92.89), attributes: { base: "EUR", kind: "reference-daily" } }],
    });
    const drift = await GET();
    expect(drift.status).toBe(503);
    expect((await drift.json()).rates).toEqual({});
  });

  it("rejects mixed snapshots and incomplete requested coverage", async () => {
    mocks.fetchFrankfurterWithReconciliation.mockResolvedValueOnce({
      ...liveResult,
      rows: [row("INR", 92.89), { ...row("EUR", 0.93502), period: "2026-12-23" }],
    });
    const mixed = await fetchEcbReference(["INR", "EUR"]);
    expect(mixed.status).toBe("UNAVAILABLE");
    expect(mixed.rates).toEqual({});

    mocks.fetchFrankfurterWithReconciliation.mockResolvedValueOnce({
      ...liveResult,
      rows: [row("INR", 92.89), row("EUR", 0.93502)],
    });
    const incomplete = await fetchEcbReference(["INR", "EUR", "GBP"]);
    expect(incomplete.status).toBe("UNAVAILABLE");
    expect(incomplete.rates).toEqual({});
  });

  it("does not leak upstream error details to the public response", async () => {
    mocks.fetchFrankfurterWithReconciliation.mockRejectedValue(
      new Error("private upstream detail must not escape"),
    );

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.rates).toEqual({});
    expect(JSON.stringify(body)).not.toContain("private upstream detail");
  });
});

describe("dedup contract — #527 owns all upstream I/O", () => {
  it("uses the canonical fetcher and contains no parallel provider client", () => {
    const adapter = readFileSync(path.join(process.cwd(), "lib/fx/ecbReference.ts"), "utf8");
    const route = readFileSync(path.join(process.cwd(), "app/api/fx/reference/route.ts"), "utf8");

    expect(adapter).toContain("fetchFrankfurterWithReconciliation");
    expect(adapter).not.toContain("api.frankfurter.dev");
    expect(adapter).not.toContain("eurofxref-daily.xml");
    expect(route).not.toContain("api.frankfurter.dev");
    expect(route).not.toContain("eurofxref-daily.xml");
  });
});

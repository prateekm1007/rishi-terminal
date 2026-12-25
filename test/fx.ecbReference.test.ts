import { describe, expect, it } from "vitest";
import { fetchEcbReference, ECB_REFERENCE_SOURCE } from "@/lib/fx/ecbReference";

// Audit sourcing fix: a license-safe LIVE reference FX source (ECB via Frankfurter,
// no API key). Honest daily reference — never a tradable bid/ask/spread; fail-closed.
const okFetch = (() => ({ ok: true, status: 200, json: async () => ({
  amount: 1, base: "USD", date: "2026-12-24", rates: { INR: 92.89, EUR: 0.93502 },
}) })) as unknown as typeof fetch;

describe("ECB reference FX (Frankfurter) — honest daily reference, fail-closed", () => {
  it("parses rates, preserves the ECB publication date, labels reference, no spread", async () => {
    const r = await fetchEcbReference(["INR", "EUR"], okFetch);
    expect(r.status).toBe("LIVE");
    expect(r.kind).toBe("reference-daily");
    expect(r.source).toBe(ECB_REFERENCE_SOURCE);
    expect(r.date).toBe("2026-12-24");
    expect(r.rates.INR).toBe(92.89);
    expect((r as Record<string, unknown>).bid).toBeUndefined();
    expect((r as Record<string, unknown>).spread).toBeUndefined();
  });
  it("fails closed on network error — UNAVAILABLE, no fabricated rates", async () => {
    const bad = (() => { throw new Error("net down"); }) as unknown as typeof fetch;
    const r = await fetchEcbReference(["INR"], bad);
    expect(r.status).toBe("UNAVAILABLE");
    expect(r.rates).toEqual({});
    expect(r.date).toBeNull();
    expect(r.reason).toBeTruthy();
  });
  it("fails closed on non-OK HTTP", async () => {
    const r = await fetchEcbReference(["INR"], (() => ({ ok: false, status: 500, json: async () => ({}) })) as unknown as typeof fetch);
    expect(r.status).toBe("UNAVAILABLE");
    expect(r.rates).toEqual({});
  });
});

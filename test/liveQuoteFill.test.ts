import { describe, expect, it, vi } from "vitest";
import { fillMissingQuotes } from "../lib/ingest/liveQuoteFill";

describe("fillMissingQuotes", () => {
  it("does not call research providers when the gate is off", async () => {
    const fetchImpl = vi.fn();
    const out = await fillMissingQuotes(
      { RELIANCE: { price: null, status: "UNAVAILABLE" } },
      ["RELIANCE"],
      {
        env: { ALLOW_RESEARCH_ONLY_FEEDS: "false", TWELVE_DATA_API_KEY: "sentinel-not-a-real-key" },
        fetchImpl: fetchImpl as unknown as typeof fetch,
      },
    );
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(out.RELIANCE.price ?? null).toBeNull();
  });

  it("never overwrites an existing observed price", async () => {
    const fetchImpl = vi.fn();
    const out = await fillMissingQuotes(
      { RELIANCE: { price: 100, status: "LIVE", observedAt: "2026-12-27T10:00:00.000Z" } },
      ["RELIANCE"],
      {
        env: { ALLOW_RESEARCH_ONLY_FEEDS: "true", TWELVE_DATA_API_KEY: "sentinel-not-a-real-key" },
        fetchImpl: fetchImpl as unknown as typeof fetch,
      },
    );
    expect(out.RELIANCE.price).toBe(100);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

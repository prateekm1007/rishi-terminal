/**
 * P1-1 (pages-bundle overlay pre-warm) — the live-fundamentals overlay must
 * be ONE store across every server bundle, not one Map per bundle.
 *
 * The defect (warm-lane audit 2026-12-28): lib/screener/liveOverlay kept its
 * Map and refresh bookkeeping at module scope. Next.js instantiates a server
 * module once PER BUNDLE — the ingest route handler and the page SSR bundles
 * do not share module instances — so a pre-warm written through one bundle
 * never reached the others: the initial SSR render of a list surface carried
 * seed values, and the live overlay "popped in" only after the page bundle's
 * own background refresh filled its PRIVATE Map (the P1-1 pop-in flash).
 *
 * Rule 21: RED before the fix. This file re-instantiates the module
 * (vi.resetModules + a fresh dynamic import) — the same "second bundle"
 * situation — and pins that the overlay state survives it: entries written
 * through one instance are readable through the next, and the politeness
 * gap is shared so two bundles cannot double-fire the bounded refresh.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();
vi.mock("@/lib/liveFundamentals", () => ({
  fetchFullFundamentals: (...args: unknown[]) => fetchMock(...args),
}));

const GLOBAL_KEY = "__rishiFundamentalsOverlay";

function forgetOverlayStore(): void {
  delete (globalThis as unknown as Record<string, unknown>)[GLOBAL_KEY];
}

beforeEach(() => {
  forgetOverlayStore();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ source: "screener", symbol: "RELIANCE" });
});

afterEach(() => {
  forgetOverlayStore();
});

describe("liveOverlay — one store across server bundles (P1-1)", () => {
  it("keeps entries written by a previous module instance", async () => {
    const first = await import("@/lib/screener/liveOverlay");
    await first.refreshSymbols(["RELIANCE"]);
    expect(first.overlaySnapshot().has("RELIANCE")).toBe(true);

    vi.resetModules(); // the next import is a NEW module instance — a second bundle
    const second = await import("@/lib/screener/liveOverlay");
    expect(second.overlaySnapshot().has("RELIANCE")).toBe(true);
  });

  it("shares the refresh bookkeeping (politeness gap holds across instances)", async () => {
    const first = await import("@/lib/screener/liveOverlay");
    await first.refreshSymbols(["RELIANCE"]);
    const stats1 = first.fundamentalsOverlayStats();
    expect(stats1.size).toBe(1);
    expect(stats1.lastRefreshAt).not.toBeNull();

    vi.resetModules();
    const second = await import("@/lib/screener/liveOverlay");
    const stats2 = second.fundamentalsOverlayStats();
    expect(stats2.size).toBe(1);
    expect(stats2.lastRefreshAt).toBe(stats1.lastRefreshAt);
    // A second bundle calling refresh inside the shared gap is a no-op.
    const refreshed = await second.refreshFundamentalsOverlay();
    expect(refreshed).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

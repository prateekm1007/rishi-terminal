/**
 * The fundamentals overlay must fill from the SERVER BOOT, not from a page
 * render (token `overlaytimer`, 2026-12-31).
 *
 * Root cause reproduced on a local production build of main `5794bfb2`
 * (docs/evidence/round-overlaytimer/README.md): the overlay timer was started
 * from inside `/stock/[symbol]`'s ISR regeneration, so every tick inherited
 * that static-render work unit. Inside it, Next.js refuses `cache: "no-store"`
 * fetches — `[Screener] fetch error for HDFCBANK: Dynamic server usage: Route
 * /stock/[symbol] couldn't be rendered statically because it used … fetch` —
 * the scrapers swallow the error and return null, and the overlay stayed empty
 * by itself. With the warm tick idle since 29 December, every stock page
 * rendered "data quality: seed" (no verdicts anywhere).
 *
 * The clock is therefore started by `instrumentation.ts` at boot, and the
 * page-path getter starts nothing — in ANY bundle. Next.js instantiates a
 * server module once per bundle, so the "already started" flag lives on the
 * shared globalThis state (as the overlay itself does, P1-1): a module-level
 * flag let every bundle's first page render start a second, render-bound
 * timer (reproduced on the same build: one whole batch of 12 symbols failed
 * per such tick, and the cursor moved past them).
 *
 * Fail-first: written before `startFundamentalsOverlayTimer` and
 * `instrumentation.ts` existed (all four cases red on `5794bfb2`).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchFullFundamentals } from "@/lib/liveFundamentals";

vi.mock("@/lib/liveFundamentals", () => ({
  fetchFullFundamentals: vi.fn(async (symbol: string) => ({
    symbol, pe: 20, eps: null, marketCap: 1000, roe: 15, roce: 18, bookValue: 100, dividendYield: null,
    faceValue: 10, debtToEquity: 0.3, opm: 20, revCagr3y: 8, epsCagr: 9, promoterHolding: 50, fcf: null, roa: null,
    lastUpdated: null, source: "screener",
  })),
}));

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const GLOBAL_KEY = "__rishiFundamentalsOverlay";

function forgetOverlayStore(): void {
  delete (globalThis as Record<string, unknown>)[GLOBAL_KEY];
}

describe("overlaytimer — the overlay clock starts at server boot, once per process", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T08:00:00Z"));
    vi.mocked(fetchFullFundamentals).mockClear();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    forgetOverlayStore();
  });

  it("instrumentation.ts starts the clock once, in the Node server runtime", () => {
    const hook = read("instrumentation.ts");
    expect(hook).toContain("export async function register()");
    expect(hook).toContain('process.env.NEXT_RUNTIME !== "nodejs"');
    expect(hook).toContain("startFundamentalsOverlayTimer()");
  });

  it("a boot-started clock fills the overlay one bounded batch per tick, without any page render", async () => {
    forgetOverlayStore();
    const mod = await import("@/lib/screener/liveOverlay");
    const fetchMock = vi.mocked(fetchFullFundamentals);
    expect(mod.fundamentalsOverlayStats().size).toBe(0);
    mod.startFundamentalsOverlayTimer();
    mod.startFundamentalsOverlayTimer(); // idempotent
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mod.fundamentalsOverlayStats().size).toBe(12);
    expect(fetchMock).toHaveBeenCalledTimes(12);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mod.fundamentalsOverlayStats().size).toBe(24);
    // founder-priority order: the first batch is the head of the curated list
    const first = fetchMock.mock.calls[0]![0];
    expect(mod.overlaySnapshot().has(String(first).toUpperCase())).toBe(true);
  });

  it("the page-path getter starts no clock — a render-created timer is the defect", async () => {
    forgetOverlayStore();
    const mod = await import("@/lib/screener/liveOverlay");
    await mod.getFundamentalsOverlay();
    await mod.getFundamentalsOverlay(); // /stock/[symbol] asks twice per render
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(fetchFullFundamentals).not.toHaveBeenCalled();
  });

  it("the clock is ONE per process across server bundles — a second module instance adds none", async () => {
    forgetOverlayStore();
    const first = await import("@/lib/screener/liveOverlay");
    first.startFundamentalsOverlayTimer(); // instrumentation.ts, at boot
    expect(vi.getTimerCount()).toBe(1);

    vi.resetModules(); // the next import is a NEW module instance — a second bundle
    const second = await import("@/lib/screener/liveOverlay");
    await second.getFundamentalsOverlay(); // a page render in that bundle
    second.startFundamentalsOverlayTimer(); // and even an explicit start there
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchFullFundamentals).toHaveBeenCalledTimes(12); // one batch, not two
    expect(second.fundamentalsOverlayStats().size).toBe(12);
  });
});

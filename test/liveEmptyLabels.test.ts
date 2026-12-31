/**
 * PR-Q (consultant directions 2026-12-26) — no LIVE claim over blank
 * data; no conviction copy without signals; no "20 scored" on
 * seed-only stock surfaces.
 *
 * Pre-fix defects:
 *  - Forex header rendered "⚡ Live • Updated {fetch time}" whenever a
 *    fetch had happened — even with zero LIVE observations (values
 *    all '—'). Bonds header identical ("Live - Updated …").
 *  - F&O hub advertised the Short Radar with "high conviction" while
 *    F&O data is unavailable by design.
 *  - Stock wisdom tab desc claimed "21 Rishis: 20 scored" — on
 *    seed-only stocks nothing is scored (no-verdict record), so the
 *    tab promised scored frameworks that do not exist for the stock.
 *
 * Contract: LIVE headers require ≥1 genuine status==='LIVE'
 * observation (presentation 'live'); otherwise the header says
 * unavailable. Copy claims match the unavailable state.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

describe("Forex header — LIVE only over genuine LIVE observations", () => {
  const src = read("app/forex/page.tsx");

  it("counts genuine live spots and gates the header on that count", () => {
    expect(src).toContain("liveSpotCount");
    expect(src).toContain("No live observations");
  });

  it("the raw 'Live • Updated' stamp is not rendered unconditionally on lastUpdated", () => {
    // The stamp may exist only inside the live-count gate.
    const stampIdx = src.indexOf("Live • Updated");
    const gateIdx = src.indexOf("liveSpotCount > 0");
    expect(stampIdx).toBeGreaterThan(-1);
    expect(gateIdx).toBeGreaterThan(-1);
    expect(gateIdx).toBeLessThan(stampIdx);
  });
});

describe("Bonds header — LIVE only over genuine LIVE yields", () => {
  const src = read("app/bonds/page.tsx");

  it("gates the LIVE header stamp on an all-live observed pool, with stored/unavailable else-branches", () => {
    // Full-tab audit 2026-12-27: the stamp now reads "Live yields —
    // updated …" ONLY when every observed yield is status-LIVE
    // (cachedYtms.length === 0); a pool containing cached stored yields
    // reads "Stored yields as of <observation time>" instead, and zero
    // observed yields keep the unavailable disclosure. The PR-Q contract
    // (no LIVE claim over non-LIVE data) is preserved and tightened.
    expect(src).toContain("No live observations");
    const stampIdx = src.indexOf("Live yields — updated");
    // Task bond-avg-ytm-currency (2026-12-31): the pool is per currency now;
    // the gate is `allObservedYieldsLive` (observed, and no cached yield in any
    // currency). Same contract, same ordering.
    const gateIdx = src.indexOf("allObservedYieldsLive");
    expect(stampIdx).toBeGreaterThan(-1);
    expect(gateIdx).toBeGreaterThan(-1);
    expect(gateIdx).toBeLessThan(stampIdx);
    expect(src).toContain("Stored yields as of");
  });
});

describe("F&O copy — no conviction claim while data unavailable", () => {
  it("Short Radar desc does not say 'high conviction'", () => {
    const src = read("app/fno/page.tsx");
    expect(src.toLowerCase()).not.toContain("high conviction");
  });
});

describe("stock '20 scored' — tab copy matches seed-only reality", () => {
  it("en wisdomDesc makes no scored claim and names frameworks instead", () => {
    const en = JSON.parse(read("messages/en.json")) as { stock: { wisdomDesc: string } };
    expect(en.stock.wisdomDesc).not.toContain("20 scored");
    expect(en.stock.wisdomDesc.toLowerCase()).not.toContain("scored");
    expect(en.stock.wisdomDesc.toLowerCase()).toContain("framework");
  });

  it("chat hero makes no '20 scored' claim either", () => {
    const src = read("components/chat/ChatClient.tsx");
    expect(src).not.toContain("20 scored");
  });
});

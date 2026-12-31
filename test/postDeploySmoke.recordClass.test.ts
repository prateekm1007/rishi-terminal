/**
 * Fail-first regression for the post-deploy smoke RELIANCE record-control
 * classifier (task smoke762498, post-#681).
 *
 * Production diagnosis 2026-12-30 against canonical ECS at 3782f744:
 * /stock/RELIANCE first byte contains the CURRENT verdict surfaces
 * "RISHI CONSENSUS" (ConsensusHero) and "Rishi Council" (RishiCouncil),
 * while the detector's stale markers "RISHI COMMENTARY" /
 * "Pillar Breakdown" (RishiScoreDual, no longer rendered on that path)
 * were absent, so a legitimate delayed-overlay verdict record was
 * classified `none` and the smoke went RED. The ledger card
 * (data-ledger-verdict) is counted and reported but is NOT a pass class on
 * its own: it renders only on a page whose data quality is not live/delayed
 * (`app/stock/[symbol]/page.tsx`), i.e. a seed page that carries the seed
 * marker anyway. A ledger card without the seed marker means the seed marker
 * drifted — the failure this control exists to catch — so that page is `none`.
 *
 * The gate itself is unchanged: `none` still fails. These tests pin the
 * classifier as a pure module so its markers and precedence are auditable.
 */
import { describe, expect, it } from "vitest";
import {
  MISSING_RECORD_MARKER,
  SEED_RECORD_MARKER,
  VERDICT_SURFACE_GROUPS,
  classifyRecordClass,
  countOccurrences,
} from "../scripts/ci/recordClass.mjs";

const seedPage = `<h1>RELIANCE</h1><div>${SEED_RECORD_MARKER}</div>`;
const missingPage = `<h1>X</h1><div>${MISSING_RECORD_MARKER}</div>`;
const legacyVerdictPage = `<div>RISHI COMMENTARY</div><div>Pillar Breakdown</div>`;
// Exact current markers verified in the live ECS first byte (3782f744).
const currentDelayedVerdictPage = `<div>RISHI CONSENSUS 60/100</div><h2>Rishi Council — Consensus &amp; Dissent</h2>`;
const ledgerPage = `<section data-ledger-verdict data-ledger-verdict-symbol="RELIANCE">Verdict in the permanent record</section>`;
const seedWithLedger = `${seedPage}${ledgerPage}`;
const genericPage = `<h1>RELIANCE</h1><div>Key Metrics</div><div>Peer Comparison</div>`;

describe("classifyRecordClass — honest record classes", () => {
  it("classifies the seed record", () => {
    const r = classifyRecordClass(seedPage);
    expect(r.cls).toBe("seed");
    expect(r.seed).toBeGreaterThanOrEqual(1);
  });

  it("classifies the whole-page insufficient-data record", () => {
    const r = classifyRecordClass(missingPage);
    expect(r.cls).toBe("missing");
    expect(r.missing).toBeGreaterThanOrEqual(1);
  });

  it("classifies the LEGACY full-verdict layout (commentary + pillars)", () => {
    const r = classifyRecordClass(legacyVerdictPage);
    expect(r.cls).toBe("verdict");
    expect(r.verdictSurfaces).toBeGreaterThanOrEqual(2);
  });

  it("classifies the CURRENT delayed-overlay verdict layout (consensus hero + council)", () => {
    const r = classifyRecordClass(currentDelayedVerdictPage);
    expect(r.cls).toBe("verdict");
    expect(r.verdictSurfaces).toBeGreaterThanOrEqual(2);
    expect(r.presentGroups).toContain("consensus-hero");
    expect(r.presentGroups).toContain("rishi-council");
  });

  it("a ledger card WITHOUT the seed marker is `none` — it cannot stand in for the seed record (auditor finding on 2476056a)", () => {
    const r = classifyRecordClass(ledgerPage);
    expect(r.cls).toBe("none");
    expect(r.ledger).toBeGreaterThanOrEqual(1); // counted and reported, never a pass class on its own
    // The smoke's record-control predicate is cls !== "none"; pin that it fails.
    expect(r.cls !== "none").toBe(false);
  });

  it("keeps seed precedence when a seed page also carries its ledger card", () => {
    const r = classifyRecordClass(seedWithLedger);
    expect(r.cls).toBe("seed");
    expect(r.ledger).toBeGreaterThanOrEqual(1);
  });

  it("does NOT accept a page with no valid record class (the gate still bites)", () => {
    const r = classifyRecordClass(genericPage);
    expect(r.cls).toBe("none");
    // The smoke's record-control predicate is cls !== "none"; pin it here.
    expect(r.cls !== "none").toBe(false);
  });

  it("one verdict surface alone is not a full verdict record", () => {
    const onlyCouncil = classifyRecordClass(`<h2>Rishi Council</h2>`);
    expect(onlyCouncil.cls).toBe("none");
  });

  it("exposes the four verdict surface groups the detector accepts", () => {
    expect(VERDICT_SURFACE_GROUPS.map((g) => g.id)).toEqual([
      "consensus-hero",
      "rishi-council",
      "commentary",
      "pillar-breakdown",
    ]);
  });

  it("countOccurrences is a literal substring counter", () => {
    expect(countOccurrences("a b a", "a")).toBe(2);
    expect(countOccurrences("abc", "z")).toBe(0);
  });
});

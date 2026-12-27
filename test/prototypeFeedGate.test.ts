import { describe, expect, it } from "vitest";
import {
  FEED_LICENCE_REGISTER,
  feedPublicEligible,
  feedStorageEligible,
} from "@/lib/licensing";
import {
  PROTOTYPE_RESEARCH_ONLY_FEED_IDS,
  buildFeedAccessAudit,
  evaluateFeedAccess,
  isPrototypeModeEnabled,
} from "@/lib/ingest/prototypeGate";

const NO_ENV = new Set<string>();
const CMC_ENV = new Set<string>(["CMC_API_KEY"]);
const PROTOTYPE_ENV = {
  DATA_MODE: "prototype",
  ALLOW_RESEARCH_ONLY_FEEDS: "true",
};

describe("isPrototypeModeEnabled (fail-closed dual flag)", () => {
  it("stays false unless BOTH DATA_MODE=prototype AND ALLOW_RESEARCH_ONLY_FEEDS=true", () => {
    expect(isPrototypeModeEnabled({})).toBe(false);
    expect(isPrototypeModeEnabled({ DATA_MODE: "production", ALLOW_RESEARCH_ONLY_FEEDS: "true" })).toBe(false);
    expect(isPrototypeModeEnabled({ DATA_MODE: "prototype" })).toBe(false);
    expect(isPrototypeModeEnabled({ DATA_MODE: "prototype", ALLOW_RESEARCH_ONLY_FEEDS: "false" })).toBe(false);
    expect(isPrototypeModeEnabled({ DATA_MODE: "prototype", ALLOW_RESEARCH_ONLY_FEEDS: "1" })).toBe(false);
    expect(isPrototypeModeEnabled({ ALLOW_RESEARCH_ONLY_FEEDS: "true" })).toBe(false);
  });

  it("enables only when both flags match exactly (trimmed, case-insensitive)", () => {
    expect(isPrototypeModeEnabled(PROTOTYPE_ENV)).toBe(true);
    expect(isPrototypeModeEnabled({ DATA_MODE: " Prototype ", ALLOW_RESEARCH_ONLY_FEEDS: " TRUE " })).toBe(true);
  });
});

describe("evaluateFeedAccess (honest FEED_LICENCE_REGISTER gating)", () => {
  it("keeps commercial licensed feeds in mode=licensed regardless of prototype flags", () => {
    for (const id of ["frankfurter-ecb-fx", "fred-csv-yields", "world-bank-macro", "gleif-lei"]) {
      const prod = evaluateFeedAccess(id, { env: {}, presentEnv: NO_ENV });
      expect(prod.allowed, id).toBe(true);
      expect(prod.mode, id).toBe("licensed");
      expect(prod.label, id).toBe("LICENSED");
      expect(prod.mayLabelLive, id).toBe(true);
      expect(prod.prototypeTag, id).toBeNull();
    }
  });

  it("keeps key-gated cmc-crypto blocked without CMC_API_KEY even in prototype mode", () => {
    const blocked = evaluateFeedAccess("cmc-crypto", { env: PROTOTYPE_ENV, presentEnv: NO_ENV });
    expect(blocked.allowed).toBe(false);
    expect(blocked.mode).toBe("blocked");
    expect(blocked.label).toBe("UNAVAILABLE");
    expect(blocked.mayLabelLive).toBe(false);

    const ok = evaluateFeedAccess("cmc-crypto", { env: {}, presentEnv: CMC_ENV });
    expect(ok.allowed).toBe(true);
    expect(ok.mode).toBe("licensed");
    expect(ok.mayLabelLive).toBe(true);
  });

  it("blocks coingecko-crypto-public unless BOTH prototype flags are enabled", () => {
    const defaultDecision = evaluateFeedAccess("coingecko-crypto-public", { env: {}, presentEnv: NO_ENV });
    expect(defaultDecision.allowed).toBe(false);
    expect(defaultDecision.mode).toBe("blocked");

    const halfEnabled = evaluateFeedAccess("coingecko-crypto-public", {
      env: { DATA_MODE: "prototype" },
      presentEnv: NO_ENV,
    });
    expect(halfEnabled.allowed).toBe(false);
    expect(halfEnabled.mode).toBe("blocked");
  });

  it("admits coingecko-crypto-public in prototype mode ONLY with explicit prototype tag and mayLabelLive=false", () => {
    const decision = evaluateFeedAccess("coingecko-crypto-public", {
      env: PROTOTYPE_ENV,
      presentEnv: NO_ENV,
    });
    expect(decision.allowed).toBe(true);
    expect(decision.mode).toBe("prototype");
    expect(decision.label).toBe("PROTOTYPE_RESEARCH_ONLY");
    expect(decision.mayLabelLive).toBe(false);
    expect(decision.prototypeTag).toMatch(/PROTOTYPE/i);
    expect(decision.attribution).toMatch(/CoinGecko/i);
    expect(decision.attribution).toMatch(/Prototype|Research-Only/i);

    // Core commercial register gates stay strictly false (never widened)
    expect(feedPublicEligible("coingecko-crypto-public", CMC_ENV)).toBe(false);
    expect(feedStorageEligible("coingecko-crypto-public", CMC_ENV)).toBe(false);
  });

  it("never admits unverified-terms, pending-archive, or unknown feeds even in prototype mode", () => {
    for (const id of ["rbi-dbie-macro", "nse-bse-filings", "unknown-feed"]) {
      const decision = evaluateFeedAccess(id, { env: PROTOTYPE_ENV, presentEnv: CMC_ENV });
      expect(decision.allowed, id).toBe(false);
      expect(decision.mode, id).toBe("blocked");
      expect(decision.mayLabelLive, id).toBe(false);
    }
  });

  it("every allowlisted prototype feed ID exists in FEED_LICENCE_REGISTER", () => {
    const registerIds = new Set(FEED_LICENCE_REGISTER.map((r) => r.id));
    for (const id of PROTOTYPE_RESEARCH_ONLY_FEED_IDS) {
      expect(registerIds.has(id), id).toBe(true);
    }
  });

  it("whole-register invariant: no non-licensed row can ever return mode=licensed or mayLabelLive=true", () => {
    for (const env of [{}, PROTOTYPE_ENV]) {
      const audit = buildFeedAccessAudit(env, CMC_ENV);
      expect(audit.length).toBe(FEED_LICENCE_REGISTER.length);
      for (const entry of audit) {
        if (entry.row && entry.row.display !== "licensed") {
          expect(entry.mode, entry.feedId).not.toBe("licensed");
          expect(entry.mayLabelLive, entry.feedId).toBe(false);
        }
      }
    }
  });
});

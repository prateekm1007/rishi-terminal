import { describe, expect, it } from "vitest";
import {
  observationBorder,
  readinessLabel,
  assertLiveNotDashed,
} from "../lib/statusBadge";

describe("2-axis status model", () => {
  it("uses dotted borders for UNAVAILABLE and dashed for STALE", () => {
    expect(observationBorder("UNAVAILABLE")).toBe("dotted");
    expect(observationBorder("STALE")).toBe("dashed");
    expect(observationBorder("LIVE")).toBe("solid");
  });

  it("never renders bare BLOCKED without a gate", () => {
    expect(readinessLabel({ kind: "BLOCKED", gate: "Auth Required" })).toBe("BLOCKED: Auth Required");
    expect(readinessLabel({ kind: "BLOCKED", gate: "Missing Quote" })).toBe("BLOCKED: Missing Quote");
    expect(readinessLabel({ kind: "BLOCKED", gate: "Provider Offline" })).toBe("BLOCKED: Provider Offline");
  });

  it("refuses LIVE next to an em dash", () => {
    expect(() => assertLiveNotDashed("LIVE", "—")).toThrow(/em dash/);
    expect(() => assertLiveNotDashed("UNAVAILABLE", "—")).not.toThrow();
  });
});

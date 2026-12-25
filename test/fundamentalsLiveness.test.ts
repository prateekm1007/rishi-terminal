/**
 * The LIVE chip on the stock page must mean "this is an observation".
 *
 * Auditor's 2026-12-25 deep production sweep, verbatim: `/stock/RELIANCE`
 * showed a **"Key Metrics LIVE"** chip over metrics the stock API itself
 * described as `seedStatus:"placeholder"` (page P/E 20.2 vs API `pe:28`).
 *
 * The rule the chip used was `source !== "static"`. That answers "did the
 * response come from the seed FILE?" — not "was this observed?". A placeholder
 * seed row can arrive in a live-shaped envelope, and then the old rule printed
 * LIVE over seed numbers.
 *
 * Fail-first note, stated rather than hidden: `fundamentalsLiveness` is a NEW
 * export, so at the base commit this file cannot import it and every case
 * fails at module load. The behavioural contrast is therefore pinned explicitly
 * in the first test — the base rule (`source !== 'static'`) returns LIVE for
 * exactly the payload the audit caught, and the shipped rule refuses it.
 */
import { describe, expect, it } from "vitest";
import { fundamentalsLiveness } from "@/lib/liveFundamentals";

/** The base rule, verbatim: `isLive = data.source !== 'static'`. */
const baseRule = (d: { source?: string | null }) => d.source !== "static";

describe("fundamentalsLiveness — LIVE only for an observation", () => {
  it("the payload the audit caught: base rule says LIVE, the shipped rule refuses", () => {
    const placeholderEnvelope = { source: "screener", seedStatus: "placeholder" };
    expect(baseRule(placeholderEnvelope)).toBe(true); // the defect
    expect(fundamentalsLiveness(placeholderEnvelope)).toBe("placeholder");
    expect(fundamentalsLiveness(placeholderEnvelope) === "live").toBe(false);
  });

  it("explicit seed flags are never live", () => {
    expect(fundamentalsLiveness({ source: "screener", isSeed: true })).toBe("placeholder");
    expect(fundamentalsLiveness({ source: "yahoo", seedStatus: "placeholder" })).toBe("placeholder");
  });

  it("the static seed file is 'seed', not 'no-payload' and never live", () => {
    expect(fundamentalsLiveness({ source: "static" })).toBe("seed");
  });

  it("a missing payload or a sourceless payload is 'no-payload' (fail closed)", () => {
    expect(fundamentalsLiveness(null)).toBe("no-payload");
    expect(fundamentalsLiveness(undefined)).toBe("no-payload");
    expect(fundamentalsLiveness({})).toBe("no-payload");
    expect(fundamentalsLiveness({ source: "" })).toBe("no-payload");
    expect(fundamentalsLiveness({ source: null })).toBe("no-payload");
  });

  it("positive control: a real upstream capture stays LIVE", () => {
    expect(fundamentalsLiveness({ source: "screener", seedStatus: null })).toBe("live");
    expect(fundamentalsLiveness({ source: "screener", isSeed: false })).toBe("live");
  });
});

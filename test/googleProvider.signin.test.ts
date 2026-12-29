/**
 * #619 P0-5 regression: the Google button must render only when the live
 * Supabase settings probe says the provider is enabled.
 *
 * Fixtures mirror the LIVE /auth/v1/settings response observed 2026-12-29
 * (external.google: false — the disabled provider that made the button land
 * on Supabase's raw JSON error). Nothing invented: only the project ref is
 * redacted from the real shape.
 */
import { describe, expect, it } from "vitest";
import { googleProviderEnabled, probeGoogleProvider } from "@/lib/auth/googleProvider";

const LIVE_DISABLED = {
  external: {
    anonymous_users: false, apple: false, azure: false, github: false,
    google: false, email: true, phone: false,
  },
  disable_signup: false,
  mailer_autoconfirm: false,
};

describe("googleProviderEnabled — the /auth/v1/settings parser (#619 P0-5)", () => {
  it("the live disabled-project shape is false (the defect's own fixture)", () => {
    expect(googleProviderEnabled(LIVE_DISABLED)).toBe(false);
  });

  it("an enabled provider is true", () => {
    expect(googleProviderEnabled({ ...LIVE_DISABLED, external: { ...LIVE_DISABLED.external, google: true } })).toBe(true);
  });

  it("missing/garbage settings never enable the button (fail closed, C2)", () => {
    expect(googleProviderEnabled(null)).toBe(false);
    expect(googleProviderEnabled(undefined)).toBe(false);
    expect(googleProviderEnabled("google")).toBe(false);
    expect(googleProviderEnabled({})).toBe(false);
    expect(googleProviderEnabled({ external: null })).toBe(false);
    expect(googleProviderEnabled({ external: ["google"] })).toBe(false); // array is not the observed shape — refuse
    expect(googleProviderEnabled({ external: { google: "true" } })).toBe(false); // string is not boolean true
  });
});

describe("probeGoogleProvider — fail closed on every failure", () => {
  it("missing env values resolve false without any fetch", async () => {
    expect(await probeGoogleProvider(undefined, "k")).toBe(false);
    expect(await probeGoogleProvider("https://x.example", undefined)).toBe(false);
  });

  it("an unreachable host resolves false (network failure is not a button)", async () => {
    expect(await probeGoogleProvider("https://invalid.invalid.invalid", "k")).toBe(false);
  });
});

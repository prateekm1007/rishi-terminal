// test/googleFlag.test.ts — the Google sign-in flag contract (issue #619
// item 5). The provider is disabled in Supabase, so the button must stay
// hidden unless the owner explicitly opts in — and a typo must fail
// closed (hidden), never render a broken control.
import { describe, expect, it } from "vitest";
import { googleAuthEnabled } from "@/lib/auth/googleFlag";

describe("googleAuthEnabled", () => {
  it("is hidden by default (no flag set)", () => {
    expect(googleAuthEnabled({})).toBe(false);
    expect(googleAuthEnabled({ GOOGLE_AUTH_ENABLED: undefined })).toBe(false);
  });

  it("enables only on the exact explicit opt-in", () => {
    expect(googleAuthEnabled({ GOOGLE_AUTH_ENABLED: "true" })).toBe(true);
  });

  it("fails closed on every other value (typos never show a broken button)", () => {
    for (const v of ["false", "1", "yes", "TRUE", "True", "on", ""]) {
      expect(googleAuthEnabled({ GOOGLE_AUTH_ENABLED: v })).toBe(false);
    }
  });
});

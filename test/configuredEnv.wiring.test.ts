// Provider-key wiring (2026-12-27 audit): presence is reported by NAME only.
// Values must never appear in the helper output, the status payload, or the
// CoinGecko request URL (header-only transport).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { configuredEnvNames, PROVIDER_ENV_NAMES } from "@/lib/ingest/configuredEnv";

const FAKE = "sk-test-value-must-never-leak";

describe("configuredEnvNames", () => {
  it("reports names with non-empty values, in declaration order", () => {
    const out = configuredEnvNames({
      CMC_API_KEY: FAKE,
      TWELVE_DATA_API_KEY: FAKE,
      FINNHUB_API_KEY: undefined,
    });
    expect(out).toEqual(["CMC_API_KEY", "TWELVE_DATA_API_KEY"]);
  });

  it("treats whitespace-only and placeholder values as not configured", () => {
    const out = configuredEnvNames({
      CMC_API_KEY: "   ",
      FMP_API_KEY: "placeholder",
      FINNHUB_API_KEY: "your-placeholder-key",
      COINGECKO_API_KEY: FAKE,
    });
    expect(out).toEqual(["COINGECKO_API_KEY"]);
  });

  it("never returns value material", () => {
    const out = configuredEnvNames({ CMC_API_KEY: FAKE, FMP_API_KEY: FAKE });
    expect(out.join(",")).not.toContain(FAKE);
    expect(out.join(",")).not.toContain("sk-test");
  });

  it("covers every provider key the founder was asked to set", () => {
    expect(PROVIDER_ENV_NAMES).toEqual([
      "CMC_API_KEY",
      "FMP_API_KEY",
      "FINNHUB_API_KEY",
      "ALPHA_VANTAGE_API_KEY",
      "TWELVE_DATA_API_KEY",
      "COINGECKO_API_KEY",
      "COINGECKO_DEMO_API_KEY",
    ]);
  });
});

describe("wiring pins", () => {
  const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

  it("status route reports configuredEnv names-only in both branches", () => {
    const src = read("app/api/ingest/licence-safe/status/route.ts");
    expect(src).toContain("configuredEnvNames(process.env)");
    expect(src.match(/configuredEnv,/g)?.length).toBe(2);
  });

  it("history route sends the CoinGecko demo key as a header, never a URL param", () => {
    const src = read("app/api/history/route.ts");
    expect(src).toContain("COINGECKO_API_KEY");
    expect(src).toContain("x-cg-demo-api-key");
    expect(src).not.toMatch(/[?&]x-cg-demo-api-key=/);
    expect(src).not.toMatch(/[?&]apikey=/i);
  });

  it(".env.example declares the keys; checkEnv keeps them warn-only in production", () => {
    const envExample = read(".env.example");
    for (const name of ["COINGECKO_API_KEY", "FINNHUB_API_KEY", "ALPHA_VANTAGE_API_KEY", "TWELVE_DATA_API_KEY"]) {
      expect(envExample).toContain(`${name}=`);
    }
    const checkEnv = read("scripts/checkEnv.ts");
    expect(checkEnv).toContain("OPTIONAL_IN_PRODUCTION");
    expect(checkEnv).toContain("COINGECKO_API_KEY");
  });
});

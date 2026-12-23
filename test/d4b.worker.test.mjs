import { describe, expect, it } from "vitest";
import { buildReport, parseManifest, sha256HexOf } from "../scripts/filings/fetchFilingsWorker.mjs";

const VALID = JSON.stringify([
  {
    symbol: "TCS",
    kind: "concall_transcript",
    url: "https://example.invalid/filings/tcs.pdf",
    publishedAt: "2026-12-01",
  },
]);

describe("D4B — fetch worker (report-only, fail-closed manifest)", () => {
  it("parses a valid manifest and hashes bytes", () => {
    expect(parseManifest(VALID)).toHaveLength(1);
    expect(sha256HexOf("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("refuses non-https URLs, bad kinds, bad dates and non-arrays", () => {
    expect(() => parseManifest(JSON.stringify([{ symbol: "X", kind: "concall_transcript", url: "http://x/y", publishedAt: "2026-12-01" }]))).toThrow(/https/);
    expect(() => parseManifest(JSON.stringify([{ symbol: "X", kind: "news", url: "https://x/y", publishedAt: "2026-12-01" }]))).toThrow(/kind/);
    expect(() => parseManifest(JSON.stringify([{ symbol: "X", kind: "shareholding", url: "https://x/y", publishedAt: "12/01/2026" }]))).toThrow(/publishedAt/);
    expect(() => parseManifest("{}")).toThrow(/array/);
    expect(() => parseManifest("not json")).toThrow(/JSON/);
  });

  it("builds a report counting fetched and refused", () => {
    const report = buildReport([
      { status: "fetched", sha256: "a".repeat(64), bytes: 10 },
      { status: "refused", reason: "upstream HTTP 500", sha256: null, bytes: null },
    ]);
    expect(report).toMatchObject({ total: 2, fetched: 1, refused: 1 });
  });

  it("empty manifest is valid (worker reports 0 fetched)", () => {
    expect(parseManifest("[]")).toEqual([]);
    expect(buildReport([])).toMatchObject({ total: 0, fetched: 0, refused: 0 });
  });
});

// stocks-unified-v9 §7 — "Strict Customer UI Exclusions (Never Ship)": no
// internal prototype label may reach a customer-facing Stocks surface. The
// scan is paired with a positive control so an empty result is meaningful
// (C10: a zero count proves nothing on its own).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const BANNED = ["Compare All 3", "Preview: What ZIP", "vs Competitors", "Full Audit"] as const;

const ROOTS = [
  "components/stocksUnified",
  "components/screener",
  "components/stock",
  "app/stocks",
  "app/stock",
  "app/api/v1/stocks",
  "lib/stocksUnified",
] as const;

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.(tsx?|css)$/.test(name)) out.push(full);
  }
  return out;
}

/** Every banned label found in `text`, case-insensitively. */
function findBanned(text: string): string[] {
  const lower = text.toLowerCase();
  return BANNED.filter((label) => lower.includes(label.toLowerCase()));
}

describe("stocks-unified-v9 · customer UI exclusions (§7)", () => {
  it("positive control: the scanner finds a banned label in a scratch string", () => {
    expect(findBanned("Open the Full Audit panel")).toEqual(["Full Audit"]);
    expect(findBanned("Compare All 3 stocks")).toEqual(["Compare All 3"]);
    expect(findBanned("A perfectly fine label")).toEqual([]);
  });

  it("no banned prototype label appears on any Stocks surface", () => {
    const hits: string[] = [];
    let scanned = 0;
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) {
        scanned += 1;
        const found = findBanned(readFileSync(file, "utf8"));
        if (found.length > 0) hits.push(`${file}: ${found.join(", ")}`);
      }
    }
    // the scan really covered the Stocks surfaces
    expect(scanned).toBeGreaterThan(40);
    expect(hits).toEqual([]);
  });

  it("positive control for the roots: every scanned root exists and holds source", () => {
    for (const root of ROOTS) expect(sourceFiles(root).length, root).toBeGreaterThan(0);
  });
});

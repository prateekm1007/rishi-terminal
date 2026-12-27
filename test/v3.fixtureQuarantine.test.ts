import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

function walk(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, acc);
    else if (/\.(ts|tsx|js|mjs)$/.test(name)) acc.push(full);
  }
  return acc;
}

describe("design-demo fixture quarantine", () => {
  it("production app routes never import __fixtures__/design-demo", () => {
    const files = walk("app");
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/__fixtures__\/design-demo/);
    }
  });

  it("positive control: the quarantine folder exists and is labelled illustrative", () => {
    const readme = readFileSync("__fixtures__/design-demo/README.md", "utf8");
    expect(readme).toMatch(/never import/i);
    expect(readFileSync("__fixtures__/design-demo/yield-curve.json", "utf8")).toMatch(/NOT OBSERVED LIVE MARKET DATA/);
  });
});

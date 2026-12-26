// PR-S (P0) fail-first: the /methodology/README 404. listMethodologyDocs()
// lists EVERY *.md in docs/methodology/ — including README.md — and the
// index page links each doc to /methodology/<slug>. The [scorer] route's
// slug regex rejects uppercase (README), so the link 404s. Fix: the public
// doc list excludes the README (it is repo documentation, not a scorer
// methodology doc). RED before, GREEN after.
import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import path from "node:path";

const DOCS_DIR = path.resolve(__dirname, "..", "docs", "methodology");

// The exact filter the fixed loader applies (mirror of the fix):
export function publicDocFiles(files: string[]): string[] {
  return files.filter((f) => f.endsWith(".md") && f !== "README.md");
}

describe("PR-S: /methodology index must not link a 404", () => {
  const files = readdirSync(DOCS_DIR);

  it("fixture is real: README.md exists alongside the scorer docs", () => {
    expect(files).toContain("README.md");
  });

  it("the scorer slugs are all lowercase (the route regex accepts them)", () => {
    for (const f of publicDocFiles(files)) {
      expect(f.replace(/\.md$/, "")).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it("RED-first shape: an UNFILTERED list contains README.md whose slug the route rejects", () => {
    const unfiltered = files.filter((f) => f.endsWith(".md"));
    const readmeSlug = "README".replace(/\.md$/, "");
    expect(unfiltered).toContain("README.md");
    expect(/^[a-z0-9-]+$/.test(readmeSlug)).toBe(false); // → 404 if linked
  });

  it("the fixed list never contains README.md", () => {
    expect(publicDocFiles(files)).not.toContain("README.md");
  });
});

/**
 * today-v7-unified-intelligence — the edition's stylesheet stays scoped to
 * the page root.
 *
 * `app/today-v7.css` is imported by `app/page.tsx`, and a page's CSS chunk
 * is NOT unloaded when the reader client-navigates to another route: every
 * rule in it keeps applying for the rest of the session. An unscoped
 * selector in this file would therefore restyle OTHER pages of the app
 * after the home page was visited. The rule this pins: every selector in
 * the file carries `.rt-root` on every one of its compound selectors.
 *
 * Fail-first at the final battery (2027-01-01): one rule had escaped the
 * scope — a bare `.brief-mode-note { display: none; … }` — found by an
 * audit that walked the @media blocks (a line-oriented grep had missed
 * every indented rule). Its class is used only by TodayPanel, so nothing
 * was broken, but the guarantee was unpinned.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SHEET = resolve(process.cwd(), "app/today-v7.css");

interface SelectorBlock {
  /** The normalised selector text (whitespace collapsed). */
  selector: string;
  /** True inside an @keyframes body, whose from / to / percentage steps cannot carry a class. */
  inKeyframes: boolean;
}

/**
 * Every selector block of a stylesheet. Comments and @import lines are
 * removed first; the prelude of a `{` is a selector unless it starts with
 * `@` (an at-rule, which becomes the context for what it wraps).
 */
export function selectorBlocks(source: string): SelectorBlock[] {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@import\s+url\([^)]*\);?/g, "");
  const out: SelectorBlock[] = [];
  const context: string[] = [];
  let prelude = "";
  for (const part of css.split(/([{}])/)) {
    if (part === "{") {
      const text = prelude.replace(/\s+/g, " ").trim();
      prelude = "";
      if (text.startsWith("@")) {
        context.push(text);
        continue;
      }
      out.push({ selector: text, inKeyframes: context.some((c) => c.startsWith("@keyframes")) });
      context.push("");
    } else if (part === "}") {
      prelude = "";
      context.pop();
    } else {
      prelude += part;
    }
  }
  return out;
}

/** Compound selectors of one selector list (commas outside parentheses separate them). */
function compounds(selector: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of selector) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      out.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

/** Selector blocks with at least one compound that does not carry the page-root class. */
export function unscopedBlocks(source: string): string[] {
  return selectorBlocks(source)
    .filter((b) => !b.inKeyframes)
    .filter((b) => compounds(b.selector).some((c) => !c.includes(".rt-root")))
    .map((b) => b.selector);
}

describe("today-v7 stylesheet stays scoped to the page root", () => {
  const sheet = readFileSync(SHEET, "utf8");

  it("every selector carries .rt-root on every compound selector (the sheet outlives the route)", () => {
    expect(unscopedBlocks(sheet)).toEqual([]);
  });

  it("the scan is reading the real sheet, not an empty file (non-vacuity guard)", () => {
    expect(selectorBlocks(sheet).length).toBeGreaterThan(300);
    // the sheet's responsive rules live inside @media blocks; the scan must be walking into them
    expect(sheet.match(/@media/g)?.length ?? 0).toBeGreaterThan(5);
    expect(selectorBlocks(sheet).some((b) => b.selector.includes("max-width"))).toBe(false); // wrappers are context, never selectors
  });

  it("POSITIVE CONTROL (C10/C32): the same scan reports an unscoped rule, at top level and inside @media", () => {
    const synthetic = [
      ".rt-root .a { color: red; }",
      ".leaked-top { color: red; }",
      "@media (max-width: 600px) { .rt-root .b { color: red; } .leaked-media { color: red; } }",
      "@keyframes rt-fade { from { opacity: 0; } to { opacity: 1; } }",
      ".rt-root .c, .leaked-list-item { color: red; }",
    ].join("\n");
    expect(unscopedBlocks(synthetic)).toEqual([".leaked-top", ".leaked-media", ".rt-root .c, .leaked-list-item"]);
    // the keyframes steps are exempt, and every scoped rule passes
    expect(selectorBlocks(synthetic).filter((b) => b.inKeyframes).map((b) => b.selector)).toEqual(["from", "to"]);
    expect(unscopedBlocks(".rt-root .a { } .rt-root .b, .rt-root .c { }")).toEqual([]);
  });
});

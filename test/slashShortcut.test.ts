// test/slashShortcut.test.ts — regression for issue #619 item 2
// ("Chat cannot take '/'": typing "P/E" in the chat jumped focus to search).
//
// The guard is pure, so the regression is pinned on element SHAPES rather
// than a live DOM: every text-entry context must own its keystrokes.
import { describe, expect, it } from "vitest";
import { slashShortcutIgnored } from "@/lib/keyboard/slashShortcut";

describe("slashShortcutIgnored", () => {
  it("ignores an INPUT (the original exclusion — must not regress)", () => {
    expect(slashShortcutIgnored({ tagName: "INPUT" })).toBe(true);
  });

  it("ignores a TEXTAREA (the chat composer — the reported defect)", () => {
    expect(slashShortcutIgnored({ tagName: "TEXTAREA" })).toBe(true);
  });

  it("ignores a SELECT", () => {
    expect(slashShortcutIgnored({ tagName: "SELECT" })).toBe(true);
  });

  it("ignores a contentEditable host (rich editors)", () => {
    expect(slashShortcutIgnored({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });

  it("ignores a contentEditable host whatever its tag", () => {
    expect(slashShortcutIgnored({ tagName: "SPAN", isContentEditable: true })).toBe(true);
  });

  it("does NOT ignore a plain non-entry element (the shortcut still works)", () => {
    expect(slashShortcutIgnored({ tagName: "DIV" })).toBe(false);
    expect(slashShortcutIgnored({ tagName: "BODY" })).toBe(false);
    expect(slashShortcutIgnored({ tagName: "MAIN", isContentEditable: false })).toBe(false);
  });

  it("does NOT ignore a missing target (nothing focused -> shortcut fires)", () => {
    expect(slashShortcutIgnored(null)).toBe(false);
    expect(slashShortcutIgnored(undefined)).toBe(false);
  });

  it("matches tag names case-insensitively (SVG/foreign casing)", () => {
    expect(slashShortcutIgnored({ tagName: "textarea" })).toBe(true);
    expect(slashShortcutIgnored({ tagName: "input" })).toBe(true);
  });

  it("never treats isContentEditable truthy-but-not-true as an entry context", () => {
    // The DOM property is boolean; a host that reports "false" as a string
    // is not contentEditable — only the boolean true counts (fail-open to
    // the shortcut, never a false block).
    expect(slashShortcutIgnored({ tagName: "DIV", isContentEditable: "true" as unknown as boolean })).toBe(false);
  });
});

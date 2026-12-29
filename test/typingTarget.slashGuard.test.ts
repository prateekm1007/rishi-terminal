/**
 * #619 P0-2 regression: the global "/" shortcut must not steal focus from
 * ANY typing surface. The live defect: typing "P/E of TCS?" in the AskRishi
 * chat (a <textarea>) jumped focus to the global search bar mid-sentence.
 *
 * The guard is exercised as the pure predicate the keydown handler calls
 * (lib/ui/typingTarget) with DOM-shaped fakes — tagName/isContentEditable
 * are the only properties the predicate reads.
 */
import { describe, expect, it } from "vitest";
import { isTypingTarget } from "@/lib/ui/typingTarget";

function el(tagName: string, isContentEditable = false): Element {
  return { tagName, isContentEditable } as unknown as Element;
}

describe("isTypingTarget — the '/' guard (#619 P0-2)", () => {
  it("input (the original guard) is a typing target", () => {
    expect(isTypingTarget(el("INPUT"))).toBe(true);
  });

  it("textarea (the chat defect — AskRishi, Rishis) is a typing target", () => {
    expect(isTypingTarget(el("TEXTAREA"))).toBe(true);
  });

  it("select is a typing target", () => {
    expect(isTypingTarget(el("SELECT"))).toBe(true);
  });

  it("contentEditable rich editors are typing targets", () => {
    expect(isTypingTarget(el("DIV", true))).toBe(true);
  });

  it("plain surfaces are not — '/' focuses the search bar there", () => {
    expect(isTypingTarget(el("BODY"))).toBe(false);
    expect(isTypingTarget(el("DIV"))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

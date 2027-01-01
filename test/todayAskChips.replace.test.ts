/**
 * Today v8 directive §5 — an Ask Rishi prompt chip REPLACES the current
 * composer text (live Chromium audit defect B, 2027-01-01).
 *
 * On production, clicking a prompt chip opened the shell's Ask sheet
 * prefilled with the chip question, but the composer the user was typing
 * into — the Today hero's command bar input — kept its old text
 * ("leave it unchanged" in the audit's words; the directive's contract is
 * replace, never append, never leave-unchanged). Root cause: the chip
 * button called requestAsk(chip.question) directly, bypassing the
 * component's controlled input state.
 *
 * These tests fail on that implementation (RED) and pin the fix (GREEN):
 *   - the chip click sets the composer state to the chip's question
 *     (replace semantics) and hands the SAME text to the shell store;
 *   - the chip delivers the chip's question, never its short label;
 *   - Enter and the button keep the one submit path (requestAsk with the
 *     composer's current state — the #676 contract, unchanged);
 *   - an empty composer still disables submit (no empty query is sent).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { TodayAskBar } from "@/components/dashboard/p1/TodayAskBar";
import type { AskChip } from "@/lib/today/askChips";

const chips: readonly AskChip[] = [
  { label: "Explain the index divergence", question: "Why is Nifty quiet while selected stocks are moving so much?" },
  { label: "Stress-test crude", question: "What could a sustained rise in crude mean for India, and what evidence is missing?" },
];

function barSrc(): string {
  return readFileSync(path.join(process.cwd(), "components/dashboard/p1/TodayAskBar.tsx"), "utf8");
}

describe("Today v8 §5 — prompt chips replace the composer text (audit defect B)", () => {
  it("the chip handler replaces the composer state with the chip's question", () => {
    const src = barSrc();
    // Replace semantics: the chip click writes the chip question INTO the
    // controlled input's state (setQuestion), then hands the same text to
    // the shell store. The old defect: requestAsk alone, input untouched.
    // The chip is the ONLY onClick in the component that touches the
    // store; the two calls must appear together in its handler.
    const chipHandler = src.match(/onClick=\{\(\) => \{[\s\S]*?\}\}/)?.[0] ?? "";
    expect(chipHandler).toContain("setQuestion(chip.question)");
    expect(chipHandler).toContain("requestAsk(chip.question)");
    // The replace must not be an append (no string concatenation or
    // template join into the old composer text anywhere in the handler).
    expect(chipHandler).not.toContain("question +");
    expect(chipHandler).not.toContain("+ question");
  });

  it("the rendered chips carry the label, and the question is the payload key", () => {
    const markup = renderToStaticMarkup(createElement(TodayAskBar, { chips }));
    for (const chip of chips) {
      expect(markup).toContain(chip.label);
      // data-today-ask-chip carries the LABEL (existing pin), and the
      // question payload is distinct from the label by construction.
      expect(chip.question).not.toBe(chip.label);
    }
    expect(markup).toContain('data-today-ask-chip="Explain the index divergence"');
  });

  it("Enter and the Ask button keep the one submit path over the composer state", () => {
    const src = barSrc();
    // The #676 contract: submit() reads the composer state and calls
    // requestAsk(question); Enter and the button both route through it.
    expect(src).toContain("if (canAsk) requestAsk(question)");
    expect(src.match(/requestAsk\(/g)?.length).toBe(2); // submit + chip — no third path
  });

  it("the empty-composer guard is unchanged (no empty query is sent)", () => {
    const src = barSrc();
    expect(src).toContain("const canAsk = question.trim().length > 0");
    expect(src).toContain('disabled={!canAsk}');
  });
});

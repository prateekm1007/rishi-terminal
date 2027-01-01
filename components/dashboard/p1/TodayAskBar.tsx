"use client";

import { useRef, useState } from "react";

import { MAX_QUESTION_CHARS, requestAsk } from "@/components/v81/askStore";
import type { AskChip } from "@/lib/today/askChips";

/**
 * Today hero command bar (v8.7 §01, "signal-first briefing"): one text
 * input, one Ask button and the page's data-derived prompt chips. It does
 * NOT call any AI itself — it hands the question to the shell's ONE Ask
 * Rishi sheet (the existing /api/chat route with all of its quota,
 * verification and refusal gates), which opens prefilled.
 */
export function TodayAskBar({
  chips,
  prompts = [],
}: {
  chips: readonly AskChip[];
  /** today-v8-integrated-today: the edition's standing prompts (explain a
   *  divergence, stress-test a cross-asset move, check a headline against
   *  the tape, stress-test the reader's own book). Each replaces the
   *  composer text exactly like a data chip does. */
  prompts?: ReadonlyArray<{ label: string; question: string }>;
}) {
  const [question, setQuestion] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  // a standing prompt that a data chip already offers this render is not
  // repeated in the prompt row (one chip, one question)
  const shownPrompts = prompts.filter((p) => !chips.some((c) => c.label === p.label));
  const canAsk = question.trim().length > 0;
  const submit = () => {
    if (canAsk) requestAsk(question);
  };
  return (
    <div data-today-ask-bar>
      <div className="ask-bar v81">
        <input
          ref={inputRef}
          type="text"
          className="ask-input"
          value={question}
          maxLength={MAX_QUESTION_CHARS}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="Ask Rishi: explain a market move, a stock, a macro theme, or your book…"
          aria-label="Ask Rishi"
        />
        <button type="button" className="btn-primary" onClick={submit} disabled={!canAsk} data-today-ask-submit>
          Ask Rishi ↵
        </button>
      </div>
      {chips.length > 0 ? (
        <div className="chip-row" role="group" aria-label="Suggested questions">
          <span className="lbl">Try:</span>
          {chips.map((chip) => (
            <button
              key={chip.question}
              type="button"
              className="prompt-chip"
              onClick={() => {
                // Today v8 §5 (live Chromium audit defect B): a chip
                // REPLACES the composer's current text — it never appends
                // and never leaves the input unchanged. The same question
                // is handed to the shell's one Ask sheet, so the sheet
                // opens prefilled with exactly what the composer shows.
                setQuestion(chip.question);
                requestAsk(chip.question);
              }}
              data-today-ask-chip={chip.label}
            >
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}

      {shownPrompts.length > 0 ? (
        <div className="chip-row rt-prompts" role="group" aria-label="Suggested questions for Ask Rishi">
          <span className="lbl">Try:</span>
          {shownPrompts.map((prompt) => (
            <button
              key={prompt.question}
              type="button"
              className="prompt-chip"
              onClick={() => {
                setQuestion(prompt.question);
                inputRef.current?.focus();
              }}
              data-today-ask-prompt={prompt.label}
            >
              {prompt.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

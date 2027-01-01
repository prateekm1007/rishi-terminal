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
export function TodayAskBar({ chips }: { chips: readonly AskChip[] }) {
  const [question, setQuestion] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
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
              // today-v8-audit-defects (live Chromium audit 2027-01-01): a chip
              // REPLACES the composer's text and returns focus to it — the
              // reader sees the question they picked and submits it with
              // Enter or the Ask button (the one submit path). The old
              // handler opened the sheet directly and left whatever the
              // reader had typed sitting in the composer.
              onClick={() => {
                setQuestion(chip.question);
                inputRef.current?.focus();
              }}
              data-today-ask-chip={chip.label}
            >
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

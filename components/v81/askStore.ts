"use client";

/**
 * Ask Rishi request store — the page → shell channel for the Ask Rishi
 * sheet (v8.7 §01: the Today hero's command bar and prompt chips open the
 * ONE Ask Rishi sheet the shell already owns, prefilled with the question).
 * React context cannot carry this (the shell sits above the page in the
 * tree), so a tiny external store does — same subscription semantics as
 * the metric registry store (components/v81/registryStore). One request
 * object per call: Object.is-identical requests are not re-delivered.
 */
export interface AskRequest {
  question: string;
}

export const MAX_QUESTION_CHARS = 2000; // the /api/chat route's own limit

let current: AskRequest | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Ask the shell to open the Ask Rishi sheet with this question prefilled. */
export function requestAsk(question: string) {
  const trimmed = question.trim();
  if (!trimmed) return;
  current = { question: trimmed.slice(0, MAX_QUESTION_CHARS) };
  emit();
}

/** Called by the sheet's close so the same request can be delivered again later. */
export function consumeAsk(request: AskRequest) {
  if (current === request) {
    current = null;
    emit();
  }
}

export function readAskRequest(): AskRequest | null {
  return current;
}

export function subscribeAsk(listener: () => void) {
  return subscribe(listener);
}

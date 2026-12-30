"use client";

import { useState } from "react";
import { Drawer } from "./Drawer";

/**
 * <AskRishiSheet> — the shell's global "Ask Rishi" entry: a one-shot
 * composer over the EXISTING /api/chat (the one conversation endpoint —
 * rule 14; no second chat path, no new endpoint). Mirrors the dossier's
 * <AskRishi> contract exactly:
 *   - payload { personaId, message } — symbol is optional on the route;
 *   - a refusal renders AS the refusal it is (the route's error text
 *     verbatim), never reworded into content, never auto-retried;
 *   - a network / 5xx failure renders the honest unavailable state;
 *   - empty input disables submit;
 *   - the route's own quota / burst / spend / human-verification gates
 *     apply to every ask unchanged.
 */

const PERSONAS = [
  { id: "damani", label: "Damani" },
  { id: "munger", label: "Munger" },
  { id: "buffett", label: "Buffett" },
  { id: "jhunjhunwala", label: "Jhunjhunwala" },
] as const;

const MAX_MESSAGE_CHARS = 2000; // the route's own limit

type AskState =
  | { phase: "idle" }
  | { phase: "asking" }
  | { phase: "answered"; text: string; personaId: string }
  | { phase: "refused"; text: string }
  | { phase: "unavailable" };

export function AskRishiSheet({
  open,
  onClose,
  defaultQuestion = "",
}: {
  open: boolean;
  onClose: () => void;
  /** Prefill from a prompt chip or the Today command bar. */
  defaultQuestion?: string;
}) {
  const [question, setQuestion] = useState(defaultQuestion);
  const [personaId, setPersonaId] = useState<string>(PERSONAS[0].id);
  const [state, setState] = useState<AskState>({ phase: "idle" });

  const canSend = question.trim().length > 0 && state.phase !== "asking";

  async function ask() {
    const message = question.trim().slice(0, MAX_MESSAGE_CHARS);
    if (!message || state.phase === "asking") return;
    setState({ phase: "asking" });
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personaId, message }),
      });
      if (!res.ok) {
        // Non-2xx is a refusal (quota, burst, verification gate, spend, bad
        // input). Surface the route's own error text verbatim when present.
        let text = `Request failed (${res.status}).`;
        try {
          const j = (await res.json()) as { error?: unknown };
          if (j && typeof j.error === "string" && j.error) text = j.error;
        } catch {
          /* keep the status line */
        }
        setState({ phase: "refused", text });
        return;
      }
      const data = (await res.json()) as { reply?: unknown; text?: unknown; message?: unknown };
      const reply = [data.reply, data.text, data.message].find((v) => typeof v === "string" && v);
      if (typeof reply !== "string") {
        setState({ phase: "unavailable" });
        return;
      }
      setState({ phase: "answered", text: reply, personaId });
    } catch {
      setState({ phase: "unavailable" });
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      variant="sheet"
      titleId="ask-rishi-title"
      title={
        <div>
          <div className="lbl pos">Ask Rishi · simulated framework</div>
          <h2 id="ask-rishi-title" style={{ margin: "2px 0 0", fontSize: 17 }}>
            Ask anything across Indian equities, yields, FX or your book
          </h2>
        </div>
      }
    >
      <div role="radiogroup" aria-label="Rishi persona" className="seg" style={{ alignSelf: "flex-start" }}>
        {PERSONAS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={personaId === p.id}
            className={personaId === p.id ? "active" : ""}
            onClick={() => setPersonaId(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "stretch", flexWrap: "wrap" }}>
        <input
          type="text"
          className="ask-input"
          style={{ flex: "1 1 240px" }}
          value={question}
          maxLength={MAX_MESSAGE_CHARS}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void ask();
            }
          }}
          placeholder="Ask Rishi: Why did PSU Banks diverge from Bank Nifty?"
          aria-label="Question for Rishi"
        />
        <button type="button" className="btn-primary" onClick={() => void ask()} disabled={!canSend} data-ask-submit>
          {state.phase === "asking" ? "Asking…" : "Ask Rishi ↵"}
        </button>
      </div>

      <div aria-live="polite" data-ask-result={state.phase}>
        {state.phase === "answered" ? (
          <div className="chat-msg bot" style={{ maxWidth: "100%" }}>
            <div className="chat-bubble" style={{ whiteSpace: "pre-wrap" }}>{state.text}</div>
            <div className="chat-meta">
              Simulated {state.personaId} framework · educational interpretation, not the investor&apos;s view · not investment advice
            </div>
          </div>
        ) : null}
        {state.phase === "refused" ? (
          <div className="alert-strip" role="status" style={{ borderColor: "var(--neg-fg)", background: "var(--neg-bg)" }}>
            <strong>Not answered.</strong> <span>{state.text}</span>
          </div>
        ) : null}
        {state.phase === "unavailable" ? (
          <div className="alert-strip" role="status">
            <strong>Rishi is unavailable right now.</strong> <span>Please try again shortly.</span>
          </div>
        ) : null}
        {state.phase === "idle" ? (
          <p className="ks">Replies are simulated interpretations of public investing principles. They are not endorsements and never predict prices.</p>
        ) : null}
      </div>
    </Drawer>
  );
}

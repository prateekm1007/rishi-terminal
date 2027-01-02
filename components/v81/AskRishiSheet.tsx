"use client";

import { useEffect, useState } from "react";
import { Drawer } from "./Drawer";
import {
  NOT_DISCLOSED,
  UNDISCLOSED_NOTE,
  buildAnswerContract,
  readAnswerContractProvenance,
  type AnswerContractProvenance,
} from "@/lib/chat/answerContract";
import { CHAT_UNCONFIGURED_REASON, composerGate, type ComposerGateResearch } from "@/lib/chat/composerGate";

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
 *
 * v8.8.4 (task ask-rishi-contract) — this ONE sheet is also the surface the
 * stock-detail Research Chat section opens, so both chat surfaces carry
 * the contract here:
 *   - the open-time notice: the responder is an AI simulation, plus —
 *     provider-gated, from the SERVER's runtime report — which provider
 *     serves the request (never hardcoded client-side, C2). When the
 *     provider is unconfigured the notice says chat is unavailable in the
 *     route's own failure vocabulary;
 *   - the five-field response contract on rendered answers (Framework,
 *     Methodology, Inputs Used, Evidence Cited, Clear Limitations) — a
 *     rendering scaffold populated from what the /api/chat payload
 *     actually carries; absent slots render Not disclosed, never
 *     fabricated (C1/C36);
 *   - the consistent composer disable: chat API unconfigured, or — when a
 *     research-chat section opened the sheet — the instrument's
 *     history/fundamentals are seed-only (lib/chat/composerGate).
 */

const PERSONAS = [
  { id: "damani", label: "Damani" },
  { id: "munger", label: "Munger" },
  { id: "buffett", label: "Buffett" },
  { id: "jhunjhunwala", label: "Jhunjhunwala" },
] as const;

const MAX_MESSAGE_CHARS = 2000; // the route's own limit

/** The server's runtime report, read once per open. "ready" carries the
 *  env-sourced provider label the server reports (C2: the server is the
 *  authority; the client renders it, never names a provider itself).
 *  "unknown" = an unreadable status check — never treated as unconfigured. */
type ProviderStatus =
  | { phase: "checking" }
  | { phase: "ready"; label: string | null }
  | { phase: "unconfigured" }
  | { phase: "unknown" };

type AskState =
  | { phase: "idle" }
  | { phase: "asking" }
  | { phase: "answered"; text: string; personaId: string; provenance: AnswerContractProvenance | null }
  | { phase: "refused"; text: string }
  | { phase: "unavailable" };

/** The five-field scaffold under a substantive answer (v8.8.4). The slots
 *  come from the payload the server actually returned; absent slots render
 *  the honest Not-disclosed placeholder plus the one-line note. */
function AnswerContractFields({
  frameworkLabel,
  provenance,
}: {
  frameworkLabel: string | null;
  provenance: AnswerContractProvenance | null;
}) {
  const slots = buildAnswerContract({ frameworkLabel, provenance });
  const undisclosed = slots.filter((s) => s.value === null).length;
  return (
    <div data-ask-contract style={{ marginTop: 4 }}>
      <dl
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 4,
          margin: 0,
          padding: "8px 10px",
          border: "1px solid var(--border-subtle)",
          borderRadius: 10,
        }}
      >
        {slots.map((s) => (
          <div key={s.field} style={{ display: "flex", gap: 8 }}>
            <dt className="lbl" style={{ minWidth: 122, flexShrink: 0, paddingTop: 1 }}>
              {s.label}
            </dt>
            <dd className="ks" style={{ margin: 0, flex: 1, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
              {s.value ?? NOT_DISCLOSED}
            </dd>
          </div>
        ))}
      </dl>
      {undisclosed > 0 ? (
        <div className="ks" style={{ marginTop: 2 }}>
          {UNDISCLOSED_NOTE}
        </div>
      ) : null}
    </div>
  );
}

export function AskRishiSheet({
  open,
  onClose,
  defaultQuestion = "",
  research = null,
}: {
  open: boolean;
  onClose: () => void;
  /** Prefill from a prompt chip or the Today command bar. */
  defaultQuestion?: string;
  /** Research-chat context (stock-detail Research Chat): the
   *  server-resolved observed-inputs state for the instrument the section
   *  opened for. Null for the global entries (shell button, Today hero). */
  research?: ComposerGateResearch | null;
}) {
  const [question, setQuestion] = useState(defaultQuestion);
  const [personaId, setPersonaId] = useState<string>(PERSONAS[0].id);
  const [state, setState] = useState<AskState>({ phase: "idle" });
  const [provider, setProvider] = useState<ProviderStatus>({ phase: "checking" });

  // The open-time provider check — the same server report /rishis uses
  // (/api/runtime/status: chatConfigured + the env-sourced chatProvider
  // label). A failed/unreadable check leaves the state unknown (it must
  // not lock the composer on a guess); only the server's explicit report
  // does that.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/runtime/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: unknown) => {
        if (cancelled) return;
        if (d && typeof d === "object" && !Array.isArray(d) && "chatConfigured" in d) {
          const cfg = (d as { chatConfigured?: unknown }).chatConfigured;
          if (cfg === false) {
            setProvider({ phase: "unconfigured" });
            return;
          }
          if (cfg === true) {
            const label = (d as { chatProvider?: unknown }).chatProvider;
            setProvider({
              phase: "ready",
              label: typeof label === "string" && label ? label : null,
            });
            return;
          }
        }
        setProvider({ phase: "unknown" });
      })
      .catch(() => {
        if (!cancelled) setProvider({ phase: "unknown" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const chatConfigured =
    provider.phase === "ready" ? true : provider.phase === "unconfigured" ? false : null;
  const gate = composerGate({ chatConfigured, research });
  const canSend = question.trim().length > 0 && state.phase !== "asking" && !gate.disabled;

  async function ask() {
    const message = question.trim().slice(0, MAX_MESSAGE_CHARS);
    if (!message || state.phase === "asking" || gate.disabled) return;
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
        // The route's own unconfigured failure shape (503 {"error":
        // "Chat unavailable"}) — reuse it: the notice and the composer
        // gate flip to the same unavailable state the server just reported.
        if (text === "Chat unavailable") setProvider({ phase: "unconfigured" });
        setState({ phase: "refused", text });
        return;
      }
      const data = (await res.json()) as {
        reply?: unknown;
        text?: unknown;
        message?: unknown;
        provenance?: unknown;
      };
      const reply = [data.reply, data.text, data.message].find((v) => typeof v === "string" && v);
      if (typeof reply !== "string") {
        setState({ phase: "unavailable" });
        return;
      }
      setState({ phase: "answered", text: reply, personaId, provenance: readAnswerContractProvenance(data.provenance) });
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
      {/* v8.8.4: the compact open-time notice — the responder is an AI
          simulation, and — provider-gated, from the server's runtime report —
          which provider serves the request. Unconfigured → the notice says
          the chat is unavailable in the route's own failure vocabulary. */}
      <p className="ks" data-ask-notice role="note" style={{ margin: "0 0 10px" }}>
        Rishis are AI simulations — fictional interpretations, not the real investors. Not investment advice.
        {provider.phase === "ready" && provider.label ? (
          <>
            {" "}
            Served by <span data-ask-provider>{provider.label}</span>.
          </>
        ) : null}
        {provider.phase === "unconfigured" ? <> {CHAT_UNCONFIGURED_REASON}</> : null}
      </p>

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
          disabled={gate.disabled}
        />
        <button type="button" className="btn-primary" onClick={() => void ask()} disabled={!canSend} data-ask-submit>
          {state.phase === "asking" ? "Asking…" : "Ask Rishi ↵"}
        </button>
      </div>
      {gate.reason ? (
        <p className="ks" role="status" data-ask-composer-reason style={{ margin: "6px 0 0" }}>
          {gate.reason}
        </p>
      ) : null}

      <div aria-live="polite" data-ask-result={state.phase}>
        {state.phase === "answered" ? (
          <div className="chat-msg bot" style={{ maxWidth: "100%" }}>
            <div className="chat-bubble" style={{ whiteSpace: "pre-wrap" }}>{state.text}</div>
            <AnswerContractFields
              frameworkLabel={`Simulated ${PERSONAS.find((p) => p.id === state.personaId)?.label ?? state.personaId} framework`}
              provenance={state.provenance}
            />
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

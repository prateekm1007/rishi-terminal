/**
 * lib/chat/composerGate — ONE place that decides whether an Ask-Rishi
 * composer is disabled, and why (the v8.8.4 consistent-disable contract).
 *
 * THE DEFECT THIS MODULE FIXES (task ask-rishi-contract): the stock-detail
 * Research Chat was offered even when the instrument has no observed
 * history/fundamentals (a seed-only record), and the global Ask Rishi sheet
 * never disabled at all — two surfaces, two behaviors, both able to reach
 * an enabled-but-erroring state.
 *
 * THE RULES ENCODED HERE (C2 — the server is the authority; C1 — honest
 * wording; never a silent no-op):
 *   - The chat API unconfigured (the server's runtime report says so, or
 *     the route's own 503 "Chat unavailable" was observed) → the composer
 *     disables with the route's own failure vocabulary.
 *   - Research chat only: the instrument's history/fundamentals are
 *     seed-only (server-resolved at page render) → the composer disables,
 *     naming the symbol and the reason.
 *   - An UNREADABLE status check is not an unconfigured one — it must not
 *     lock the composer on a guess; the send path still surfaces failures
 *     through the route's existing honest error states.
 *
 * Pure and dependency-free so the disable logic is unit-testable.
 */

/** The instrument context a stock-detail Research Chat section passes to
 *  the sheet (the ask store carries it alongside the question). */
export interface ComposerGateResearch {
  /** The registry symbol the research chat was opened for. */
  symbol: string;
  /** Server-resolved on the stock page (the page's own verdict gate):
   *  observed history/fundamentals exist. false = seed-only record. */
  observedInputs: boolean;
}

export interface ComposerGateInput {
  /** /api/runtime/status's chatConfigured, or the route's own unconfigured
   *  503 observed at send time. null = unknown (an unreadable status
   *  check — never treated as unconfigured). */
  chatConfigured: boolean | null;
  /** Present when a stock-detail Research Chat section opened the sheet. */
  research?: ComposerGateResearch | null;
}

export interface ComposerGateDecision {
  disabled: boolean;
  /** The reason, stated inline next to the composer. null when enabled. */
  reason: string | null;
}

/** Reuses the /api/chat route's own unconfigured failure shape ("Chat
 *  unavailable" — its 503 error text) rather than new words. */
export const CHAT_UNCONFIGURED_REASON =
  "Chat unavailable — no approved AI provider is configured on this deployment.";

/** The seed-only research-chat reason: names the instrument and the fact. */
export function researchInputsUnavailableReason(symbol: string): string {
  return `Research Chat unavailable — ${symbol} has no observed history or fundamentals (seed-only record).`;
}

export function composerGate(input: ComposerGateInput): ComposerGateDecision {
  if (input.chatConfigured === false) {
    return { disabled: true, reason: CHAT_UNCONFIGURED_REASON };
  }
  const research = input.research ?? null;
  if (research && !research.observedInputs) {
    return { disabled: true, reason: researchInputsUnavailableReason(research.symbol) };
  }
  return { disabled: false, reason: null };
}

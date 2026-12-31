/**
 * lib/chat/answerContract — the v8.8.4 five-field response contract for
 * rendered Ask-Rishi answers.
 *
 * THE CONTRACT (design package PDF p.9 "REQUIRED PERSONA RESPONSE CONTRACT
 * (NOT GENERIC CHAT)", already pinned as PERSONA_REPLY_FIELDS in
 * lib/lab/frameworkRows): every substantive answer from a named framework
 * surfaces exactly five fields — framework · methodology · portfolio
 * inputs used · evidence cited · clear limitations.
 *
 * This module is the RENDERING SCAFFOLD, populated from what the /api/chat
 * response payload actually carries. The model's response does not carry
 * the five fields as such — so the honest rules are:
 *   - Framework comes from the request's persona (the surface's own
 *     verified fact: the personaId it sent, which the server built the
 *     system prompt from through the canonical registry). The wire payload
 *     does not carry it.
 *   - Methodology / Inputs Used / Evidence Cited read provenance
 *     (groundingMode, synthesis, toolCalls, claims) — the router's own
 *     stamped record of how the answer was produced.
 *   - Clear Limitations reads `uncertainties` — the things the model said
 *     it could NOT verify, passed through the route on the wire.
 *   - An absent slot renders as NOT_DISCLOSED plus the one-line
 *     UNDISCLOSED_NOTE. NEVER fabricate the content (C1/C36: a missing
 *     value is a real value; the scaffold must not invent it).
 *
 * Pure and dependency-free (beyond the design-package field list) so it is
 * unit-testable with absent-field payloads and no browser.
 */

import { PERSONA_REPLY_FIELDS, type PersonaReplyField } from "@/lib/lab/frameworkRows";

/** The five design-package field ids, in the design-package order (one list). */
export type AnswerContractField = PersonaReplyField;

/** The v8.8.4 display labels — one per design-package field id. */
export const ANSWER_CONTRACT_LABELS: Record<AnswerContractField, string> = {
  framework: "Framework",
  methodology: "Methodology",
  portfolioInputsUsed: "Inputs Used",
  evidenceCited: "Evidence Cited",
  clearLimitations: "Clear Limitations",
};

/** What an absent slot renders — the honest placeholder, never a guess. */
export const NOT_DISCLOSED = "Not disclosed by the provider";

/** The one-line note rendered beside slots the provider did not disclose. */
export const UNDISCLOSED_NOTE =
  "Fields marked Not disclosed are absent from the provider's response — this surface never invents them.";

/** How many evidence ids the Evidence Cited slot lists before counting the rest. */
const EVIDENCE_ID_LIST_CAP = 8;

/** The slice of the /api/chat response payload the contract reads. */
export interface AnswerContractProvenance {
  groundingMode?: string | null;
  synthesis?: string | null;
  toolCalls?: Array<{ tool: string; symbol?: string; status: string }> | null;
  claims?: Array<{ claim?: string; evidenceIds?: string[] }> | null;
  uncertainties?: string[] | null;
}

export interface AnswerContractPayload {
  /** The framework the REQUEST used (the persona the surface sent) — the
   *  surface's own verified fact; the wire payload does not carry it. */
  frameworkLabel?: string | null;
  provenance?: AnswerContractProvenance | null;
}

export interface AnswerContractSlot {
  field: AnswerContractField;
  label: string;
  /** The rendered value; null when the payload does not carry the field. */
  value: string | null;
}

/**
 * Narrow the untrusted `provenance` member of a /api/chat response into the
 * contract shape (a trust boundary — junk is dropped, never coerced).
 */
export function readAnswerContractProvenance(v: unknown): AnswerContractProvenance | null {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
  const p = v as Record<string, unknown>;
  const str = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
  const toolCalls = Array.isArray(p.toolCalls)
    ? p.toolCalls
        .filter(
          (t): t is { tool: string; symbol?: string; status: string } =>
            typeof t === "object" &&
            t !== null &&
            !Array.isArray(t) &&
            typeof (t as { tool?: unknown }).tool === "string" &&
            typeof (t as { status?: unknown }).status === "string" &&
            ((t as { symbol?: unknown }).symbol === undefined ||
              typeof (t as { symbol?: unknown }).symbol === "string"),
        )
        .map((t) => ({
          tool: t.tool,
          ...(t.symbol !== undefined ? { symbol: t.symbol } : {}),
          status: t.status,
        }))
    : null;
  const claims = Array.isArray(p.claims)
    ? p.claims
        .filter((c): c is { evidenceIds?: string[] } => {
          if (typeof c !== "object" || c === null || Array.isArray(c)) return false;
          const ids = (c as { evidenceIds?: unknown }).evidenceIds;
          return (
            ids === undefined ||
            (Array.isArray(ids) && ids.every((id) => typeof id === "string" && id))
          );
        })
        .map((c) => ({ ...(c.evidenceIds ? { evidenceIds: c.evidenceIds } : {}) }))
    : null;
  const uncertainties = Array.isArray(p.uncertainties)
    ? p.uncertainties.filter((u): u is string => typeof u === "string" && u.length > 0)
    : null;
  return {
    groundingMode: str(p.groundingMode),
    synthesis: str(p.synthesis),
    ...(toolCalls && toolCalls.length > 0 ? { toolCalls } : { toolCalls: null }),
    ...(claims && claims.length > 0 ? { claims } : { claims: null }),
    ...(uncertainties && uncertainties.length > 0 ? { uncertainties } : { uncertainties: null }),
  };
}

/** Methodology — how the answer was produced, from the router's stamped record. */
function methodologyValue(p: AnswerContractProvenance | null | undefined): string | null {
  if (!p) return null;
  if (p.synthesis === "deterministic") {
    return "deterministic — the server-generated verified surface (no model synthesis pass)";
  }
  switch (p.groundingMode) {
    case "structured-claims":
      return "structured-claims — every claim validated against the platform evidence package";
    case "context-only":
      return "context-only — no verified claims; unverified interpretation";
    case "evidence-context":
      return "evidence-context — claims not fully grounded; served as unverified context";
    default:
      // an unrecognized mode is still the server's own value — render it verbatim
      return typeof p.groundingMode === "string" && p.groundingMode ? `grounding mode: ${p.groundingMode}` : null;
  }
}

/** Inputs Used — the platform data actually fed to the model (tool calls). */
function inputsUsedValue(p: AnswerContractProvenance | null | undefined): string | null {
  const toolCalls = p?.toolCalls ?? [];
  if (toolCalls.length === 0) return null;
  return toolCalls.map((t) => `${t.tool}${t.symbol ? `(${t.symbol})` : ""} → ${t.status}`).join("; ");
}

/** Evidence Cited — the observation/filing references the validated claims cite. */
function evidenceCitedValue(p: AnswerContractProvenance | null | undefined): string | null {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const c of p?.claims ?? []) {
    for (const id of c.evidenceIds ?? []) {
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
  }
  if (ids.length === 0) return null;
  const head = ids.slice(0, EVIDENCE_ID_LIST_CAP).join("; ");
  return ids.length > EVIDENCE_ID_LIST_CAP ? `${head}; +${ids.length - EVIDENCE_ID_LIST_CAP} more` : head;
}

/** Clear Limitations — what the loop could NOT verify (the passed-through uncertainties). */
function clearLimitationsValue(p: AnswerContractProvenance | null | undefined): string | null {
  const u = p?.uncertainties ?? [];
  if (u.length === 0) return null;
  return u.join("; ");
}

/**
 * Build the five rendering slots. Every value is either what the payload
 * actually carries or null (→ NOT_DISCLOSED at render time). Never a
 * fabricated value.
 */
export function buildAnswerContract(payload: AnswerContractPayload): AnswerContractSlot[] {
  const provenance = payload.provenance ?? null;
  const values: Record<AnswerContractField, string | null> = {
    framework: typeof payload.frameworkLabel === "string" && payload.frameworkLabel ? payload.frameworkLabel : null,
    methodology: methodologyValue(provenance),
    portfolioInputsUsed: inputsUsedValue(provenance),
    evidenceCited: evidenceCitedValue(provenance),
    clearLimitations: clearLimitationsValue(provenance),
  };
  return PERSONA_REPLY_FIELDS.map((field) => ({
    field,
    label: ANSWER_CONTRACT_LABELS[field],
    value: values[field],
  }));
}

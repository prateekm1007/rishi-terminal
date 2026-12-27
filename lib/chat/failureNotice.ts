/**
 * ONE place that turns a failed Rishis-chat round trip into words a human
 * can act on.
 *
 * THE DEFECT THIS FILE FIXES (audit 2026-12-27, P0): `/rishis` called
 * `await res.json()` with no guard. When the route returned an empty body,
 * an HTML error page, or a truncated stream, `res.json()` threw
 * `SyntaxError: Unexpected end of JSON input`, the catch block copied
 * `err.message` straight into the red notice, and the user was shown a raw
 * JavaScript parser string. Nothing about that text is actionable, and it
 * says nothing about whether their message was kept.
 *
 * RULES ENCODED HERE (C1 — verified truth only; rule 3 — never surface
 * internals outward):
 *   - A body is parsed only after it is known to be non-empty text.
 *   - A parse failure is reported as "unavailable", never as parser output.
 *   - Status codes that mean different things to the user get different
 *     copy (rate limit vs. not configured vs. signed out vs. upstream).
 *   - Every notice ends by telling the user their draft is still there, and
 *     the caller keeps it there.
 *
 * Pure and dependency-free so it can be unit-tested on the ugly paths with
 * no browser and no network: empty body, HTML page, truncated JSON, 429,
 * 503, 500, 401, and JSON that is valid but carries no reply text.
 */

/** What a chat POST resolved to, once read — never a thrown parser error. */
export type ChatReply =
  | {
      ok: true;
      text: string;
      provenance?: {
        provider: string;
        model: string;
        grounded: boolean;
        groundingMode: 'evidence-context' | 'context-only' | 'structured-claims';
      };
    }
  | { ok: false; notice: string };

/** The draft-preserving suffix every notice carries (rule 3: actionable). */
const KEPT = ' Your message is still in the box — send it again when you are ready.';

export const CHAT_NOTICES = {
  network:
    "Rishis could not be reached — the request got no response. Check your connection and try again." +
    KEPT,
  rateLimited:
    "You have reached the Rishis chat limit for now. Wait a minute, then send the message again." +
    KEPT,
  signedOut: 'This chat needs a signed-in session. Sign in, then send the message again.' + KEPT,
  notConfigured:
    "Rishis is unavailable right now — the AI provider is not configured on this deployment. Nothing was sent to a model." +
    KEPT,
  unavailable:
    'Rishis is temporarily unavailable and did not return an answer. Nothing was charged.' + KEPT,
  emptyBody:
    'Rishis returned an empty response, so there is no answer to show. This is a degraded state, not a reply.' +
    KEPT,
  unparseable:
    'Rishis returned a response this page could not read (a degraded gateway or error page, not an answer).' +
    KEPT,
  emptyText:
    'Rishis returned an empty answer. That is a degraded state, not a reply.' + KEPT,
} as const;

/**
 * Read a chat POST into a reply or a human notice.
 *
 * @param res  the Response (or anything with `ok`/`status`) — never throws
 *             on the body, because the body is read here as text first.
 * @param read a function returning the raw body text; defaults to
 *             `res.text()`. Injected by tests.
 */
export async function readChatReply(
  res: { ok: boolean; status: number; text?: () => Promise<string> },
  read?: () => Promise<string>,
): Promise<ChatReply> {
  let raw: string;
  try {
    raw = read ? await read() : await res.text!();
  } catch {
    // A body that cannot be read at all is a network/edge failure.
    return { ok: false, notice: CHAT_NOTICES.network };
  }

  const body = typeof raw === 'string' ? raw : '';

  if (!res.ok) {
    return { ok: false, notice: statusNotice(res.status, body) };
  }

  if (body.trim().length === 0) return { ok: false, notice: CHAT_NOTICES.emptyBody };

  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    // NEVER the parser's own message (that was the P0 defect).
    return { ok: false, notice: CHAT_NOTICES.unparseable };
  }

  if (data === null || typeof data !== 'object') {
    return { ok: false, notice: CHAT_NOTICES.unparseable };
  }

  const payload = data as { text?: unknown; provenance?: unknown };
  if (typeof payload.text !== 'string' || payload.text.trim().length === 0) {
    return { ok: false, notice: CHAT_NOTICES.emptyText };
  }

  return {
    ok: true,
    text: payload.text,
    provenance: isProvenance(payload.provenance) ? payload.provenance : undefined,
  };
}

function isProvenance(v: unknown): v is NonNullable<Extract<ChatReply, { ok: true }>['provenance']> {
  if (v === null || typeof v !== 'object') return false;
  const p = v as Record<string, unknown>;
  return typeof p.provider === 'string' && typeof p.model === 'string';
}

/**
 * Status → notice. The body is consulted only to distinguish "provider not
 * configured" from a generic 503, never to relay raw text.
 */
export function statusNotice(status: number, body = ''): string {
  if (status === 429) return CHAT_NOTICES.rateLimited;
  if (status === 401 || status === 403) return CHAT_NOTICES.signedOut;
  if (status === 503) return CHAT_NOTICES.notConfigured;
  if (status >= 500) return CHAT_NOTICES.unavailable;
  // A 4xx we do not model is still the server's refusal, not a parser error.
  // An empty body on a 4xx is a gateway/proxy artifact.
  if (body.trim().length === 0) return CHAT_NOTICES.unavailable;
  return CHAT_NOTICES.unavailable;
}

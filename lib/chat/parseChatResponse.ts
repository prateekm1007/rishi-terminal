// lib/chat/parseChatResponse.ts — T4 (coder directions): the Rishis
// chat client parses the /api/chat response WITHOUT ever surfacing a
// JSON parser error. The platform in front of the route can answer
// with an empty body or an HTML error page (502), and the route's own
// failure paths are JSON — but the client must not care: anything
// that is not a usable JSON success becomes one plain sentence.
//
// Pure and client-safe (no server imports) so the contract is
// unit-tested directly (test/chat.safeResponse.test.ts).

export interface ChatProvenanceLike {
  provider: string;
  model: string;
  grounded: boolean;
  groundingMode: "evidence-context" | "context-only" | "structured-claims";
}

export type ParsedChatResponse =
  | { ok: true; text: string; provenance: ChatProvenanceLike | undefined }
  | { ok: false; error: string };

const UNAVAILABLE = "Chat is unavailable right now. Please try again in a moment.";

/**
 * Plain user-facing message for a THROWN transport error (fetch
 * reject / abort). Deliberate server errors never reach here — the
 * page renders parseChatResponseBody's error directly — so transport
 * noise ("fetch failed", "Load failed", parser text) always maps to
 * a plain sentence, never the raw engine message.
 */
export function chatErrorMessage(err: unknown): string {
  if (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) {
    return "The chat request timed out. Please try again.";
  }
  return "Something went wrong sending your message. Please try again.";
}

/**
 * Parse a response BODY TEXT (never res.json() upstream of this) at a
 * given HTTP status. Rules:
 *  - non-empty JSON with a string `error` -> that plain server error;
 *  - JSON success with a non-empty string `text` -> ok (+ provenance);
 *  - JSON success without text -> plain empty-response message;
 *  - empty / non-JSON body (HTML 502, empty 500) -> plain unavailable
 *    message (5xx) or a status-named plain failure (other statuses,
 *    e.g. a challenge 429 whose body shape this surface does not use).
 */
export function parseChatResponseBody(bodyText: string, status: number): ParsedChatResponse {
  let data: unknown = null;
  if (typeof bodyText === "string" && bodyText.trim()) {
    try {
      data = JSON.parse(bodyText);
    } catch {
      data = null; // HTML/empty error page — handled below, never thrown
    }
  }

  if (data !== null && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (typeof obj.error === "string" && obj.error.trim()) {
      return { ok: false, error: obj.error };
    }
    if (status >= 200 && status < 300) {
      if (typeof obj.text === "string" && obj.text.trim()) {
        return {
          ok: true,
          text: obj.text,
          provenance: (obj.provenance ?? undefined) as ChatProvenanceLike | undefined,
        };
      }
      return { ok: false, error: "The chat returned an empty response. Please try again." };
    }
  }

  if (status >= 500) return { ok: false, error: UNAVAILABLE };
  return { ok: false, error: `Chat request failed (${status}). Please try again.` };
}

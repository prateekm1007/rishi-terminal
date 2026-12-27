/**
 * lib/chat/clientOutcome — reading a chat response WITHOUT trusting it
 * (Task 4, coder directions 2026-12-27).
 *
 * THE LIVE DEFECT: app/rishis/page.tsx did `const data = await res.json()`
 * before checking `res.ok`. Any non-JSON failure body — an empty 500 from
 * the platform, an HTML 502 from a proxy, a gateway timeout page — threw a
 * `SyntaxError` ("Unexpected end of JSON input" / "Unexpected token '<'"),
 * and the catch block put THAT message in the error banner. The user was
 * shown a parser error instead of "the chat service is unavailable".
 *
 * The rule (C1 / C2): the client is untrusted, and so is every response
 * body it receives. Parse defensively, and turn every transport-level
 * failure into ONE plain sentence a user can act on — never a parser
 * message, never a status-code soup, never an empty red box.
 *
 * Client-safe: no `server-only`, no imports. The page and its tests both
 * call these helpers directly.
 */

/** A successful chat reply. */
export interface ChatSuccess {
  kind: 'ok';
  text: string;
  /** Server provenance (provider/model/grounding) when present. */
  provenance: unknown;
}

/** Any failure, already phrased for a human. */
export interface ChatFailure {
  kind: 'error';
  /** Plain sentence for the banner — never a parser message. */
  message: string;
  /** HTTP status when a response was received, null for transport failures. */
  status: number | null;
}

export type ChatOutcome = ChatSuccess | ChatFailure;

/** How long the client waits before declaring the request timed out. */
export const CHAT_CLIENT_TIMEOUT_MS = 120_000;

/** The user-facing message for a status with no usable server message. */
function messageForStatus(status: number): string {
  if (status === 429) return 'You have reached the chat limit for now. Please try again later.';
  if (status === 401 || status === 403) return 'Chat is not available for this session.';
  if (status === 408 || status === 504) return 'The chat service took too long to answer. Please try again.';
  if (status === 502 || status === 503) return 'Chat is temporarily unavailable. Please try again in a moment.';
  if (status >= 500) return 'The chat service ran into a problem. Please try again.';
  return 'The chat request could not be completed. Please try again.';
}

function stringField(value: unknown, key: string): string | null {
  if (!value || typeof value !== 'object') return null;
  const raw = (value as Record<string, unknown>)[key];
  return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : null;
}

/**
 * Read a chat response body defensively.
 *
 * Never throws. `res.ok` JSON is validated; a non-JSON body (empty 500,
 * HTML 502) becomes a plain failure message carrying the status; a
 * server-supplied `{ error }` string is preferred when it is present,
 * because the route already phrases those for users.
 */
export async function readChatOutcome(res: Response): Promise<ChatOutcome> {
  const status = typeof res.status === 'number' ? res.status : 0;

  let body: unknown = null;
  let parsed = false;
  try {
    body = await res.json();
    parsed = true;
  } catch {
    // An empty body, an HTML error page, a truncated stream: no JSON.
    parsed = false;
  }

  const serverMessage = parsed ? stringField(body, 'error') : null;

  if (!res.ok) {
    return { kind: 'error', status, message: serverMessage ?? messageForStatus(status) };
  }

  if (!parsed || !body || typeof body !== 'object') {
    // 200 with an unreadable body — still a failure, still plain.
    return {
      kind: 'error',
      status,
      message: 'The chat service sent a response we could not read. Please try again.',
    };
  }

  const text = stringField(body, 'text');
  if (text === null) {
    return {
      kind: 'error',
      status,
      message: 'The chat service returned an empty answer. Please try again.',
    };
  }

  return { kind: 'ok', text, provenance: (body as Record<string, unknown>).provenance };
}

/**
 * Turn a thrown transport/abort error into a plain sentence. Used by the
 * page's catch block, so a rejected `fetch` (offline, DNS, CORS, abort)
 * never shows the raw DOMException text.
 */
export function describeChatTransportFailure(err: unknown): string {
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
  if (name === 'AbortError' || name === 'TimeoutError') {
    return 'The chat request timed out. Please try again.';
  }
  if (err instanceof TypeError) {
    // The browser's network failure type ("Failed to fetch").
    return 'Could not reach the chat service. Check your connection and try again.';
  }
  return 'Something went wrong while asking the Rishi. Please try again.';
}

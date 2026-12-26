/**
 * lib/chat/safeBody — the ONE safe JSON-body reader for chat surfaces
 * (ported from #538 PR-S3, extended to WisdomChat in PR-W).
 *
 * `await res.json()` on a non-JSON error body (an edge HTML page, a
 * 502 text body) throws a SyntaxError whose parser message ("Unexpected
 * token…") used to surface verbatim to the user. The guard converts any
 * parse failure to null; callers render CHAT_UNAVAILABLE_MESSAGE and
 * never a parser/vendor error string (errors: generic outward, C2).
 */

export const CHAT_UNAVAILABLE_MESSAGE = "Chat is unavailable right now. Please try again in a moment.";

export interface JsonBodyLike {
  json: () => Promise<unknown>;
}

export async function readJsonBody<T = Record<string, unknown>>(
  res: JsonBodyLike,
): Promise<T | null> {
  try {
    const data = await res.json();
    if (data === null || typeof data !== "object") return null;
    return data as T;
  } catch {
    return null;
  }
}

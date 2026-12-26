// lib/chat/safeBody.ts — PR-S3 (cherry-picked from #538 into PR-W
// 1d821355: the unique WisdomChat guard the single-task PRs did not carry):
// chat responses may have empty/non-JSON
// bodies (a 503 from a missing AI key, a proxy HTML error page).
//
// `await res.json()` on an empty body throws SyntaxError
// "Unexpected end of JSON input", and WisdomChat rendered that raw parser
// message to the user. These helpers read the body as TEXT first and
// parse defensively: empty/non-JSON → null, which every caller maps to
// the one human unavailable message below.

export const CHAT_UNAVAILABLE_MESSAGE =
  "AI unavailable — no answer was generated. Please try again.";

/** Parse a response-body TEXT as a JSON object; null when it is not one. */
export function parseJsonBodyText(text: string): Record<string, unknown> | null {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Read a fetch Response's body as JSON-object-or-null (never throws). */
export async function readJsonBody(
  res: { text(): Promise<string> },
): Promise<Record<string, unknown> | null> {
  try {
    return parseJsonBodyText(await res.text());
  } catch {
    return null;
  }
}

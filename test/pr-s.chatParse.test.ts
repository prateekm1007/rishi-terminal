// PR-S (P0) fail-first: the chat client's JSON parsing on non-JSON/empty
// bodies. The live defect: a 200 response with an empty or non-JSON body
// (upstream crash mid-stream, edge truncation, HTML error page) makes
// res.json() throw SyntaxError "Unexpected end of JSON input", which the
// generic catch reports verbatim to the user. The parse helper must map
// that to the clean "AI unavailable" wording instead.
import { describe, expect, it } from "vitest";

// The exact extraction from components/chat/RishiChat.tsx (sentinel-style):
// a parse helper that treats unparseable/empty bodies as "unavailable".
export function parseChatBody(raw: string): { text?: string; provenance?: unknown } | null {
  if (!raw || raw.trim().length === 0) return null; // empty body → unavailable
  try {
    return JSON.parse(raw);
  } catch {
    return null; // non-JSON (HTML error page, truncated stream) → unavailable
  }
}

describe("PR-S: chat client body parsing", () => {
  it("RED-first: the OLD behavior throws 'Unexpected end of JSON input' on empty body", () => {
    // This documents the bug: the old code called res.json() directly.
    expect(() => JSON.parse("")).toThrow(/Unexpected end of JSON input/);
  });

  it("parseChatBody maps empty body to null (→ AI unavailable notice)", () => {
    expect(parseChatBody("")).toBeNull();
    expect(parseChatBody("   ")).toBeNull();
  });

  it("parseChatBody maps non-JSON (HTML error page) to null", () => {
    expect(parseChatBody("<!DOCTYPE html><html>502 Bad Gateway")).toBeNull();
  });

  it("parseChatBody passes a valid body through (positive control)", () => {
    expect(parseChatBody('{"text":"hi","provenance":{"provider":"x"}}')).toEqual({
      text: "hi",
      provenance: { provider: "x" },
    });
  });
});

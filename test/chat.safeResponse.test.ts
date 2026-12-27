/**
 * T4 (coder directions) — the Rishis chat surface must never show a
 * JSON parser error to the user.
 *
 * Defect: app/rishis/page.tsx called `await res.json()` directly. An
 * empty 500 body, an HTML error page from the platform in front
 * (502), or a slow upstream that never answers all surfaced as
 * "Unexpected end of JSON input" / a hung spinner — parser noise, not
 * a plain message. The server side of the same contract: every
 * failure path returns JSON (an uncaught throw in POST used to
 * become Next's HTML 500).
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const getSessionUserMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/session", () => ({
  getSessionUser: () => getSessionUserMock(),
}));

import { POST } from "@/app/api/chat/route";
import {
  chatErrorMessage,
  parseChatResponseBody,
} from "@/lib/chat/parseChatResponse";

describe("T4 client — parseChatResponseBody never throws a parser error", () => {
  it("empty 500 body -> plain unavailable message", () => {
    const r = parseChatResponseBody("", 500);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toMatch(/unavailable|try again/i);
      expect(r.error).not.toMatch(/JSON|Unexpected/i);
    }
  });

  it("HTML 502 page -> plain unavailable message", () => {
    const r = parseChatResponseBody("<html><body>502 Bad Gateway</body></html>", 502);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/unavailable|try again/i);
  });

  it("JSON error body -> the server's plain error is shown", () => {
    const r = parseChatResponseBody(JSON.stringify({ error: "Chat temporarily unavailable" }), 503);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("Chat temporarily unavailable");
  });

  it("JSON success -> text + provenance pass through", () => {
    const provenance = { provider: "p", model: "m", grounded: false, groundingMode: "context-only" };
    const r = parseChatResponseBody(JSON.stringify({ text: "hello", provenance }), 200);
    expect(r).toMatchObject({ ok: true, text: "hello" });
  });

  it("JSON success without text -> plain empty-response message", () => {
    const r = parseChatResponseBody(JSON.stringify({}), 200);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/empty|try again/i);
  });

  it("timeout/abort -> plain timed-out message, not the AbortError text", () => {
    const err = new Error("The operation was aborted");
    err.name = "AbortError";
    expect(chatErrorMessage(err)).toMatch(/timed out|try again/i);
    expect(chatErrorMessage(new Error("fetch failed"))).toMatch(/try again/i);
  });

  it("the Rishis page no longer calls res.json() unguarded", () => {
    const src = readFileSync(join(process.cwd(), "app/rishis/page.tsx"), "utf8");
    expect(src).not.toMatch(/await res\.json\(\)/);
    expect(src).toContain("readChatReply"); // mainline text-first parser (lib/chat/failureNotice)
  });
});

describe("T4 server — POST /api/chat returns JSON on every failure path", () => {
  it("an unexpected throw (session lookup) becomes a JSON 500, not HTML", async () => {
    getSessionUserMock.mockRejectedValueOnce(new Error("session store down"));
    const req = {
      headers: { get: () => "1.2.3.4" },
      json: async () => ({ personaId: "buffett", message: "hi" }),
      text: async () => "{}",
      url: "http://test.local/api/chat",
    } as never;
    const res = await POST(req);
    expect(res.status).toBe(500);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = await res.json();
    expect(typeof body.error).toBe("string");
    expect(body.error.length).toBeGreaterThan(0);
  });
});

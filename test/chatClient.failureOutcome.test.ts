/**
 * Task 4 (coder directions, 2026-12-27) — the Rishis chat error path.
 *
 * THE LIVE DEFECT (two halves, one symptom):
 *   1. app/rishis/page.tsx called `await res.json()` BEFORE checking
 *      `res.ok`, so an empty 500 / HTML 502 / gateway timeout page threw a
 *      `SyntaxError`, and the catch block showed THAT text to the user.
 *   2. app/api/chat/route.ts returned JSON on every MODELLED failure but an
 *      unmodelled throw escaped to the framework, which answers with an
 *      HTML/empty 500 body.
 *
 * This file pins both: the client never surfaces a parser error for an
 * empty 500, an HTML 502 or a timeout, and the route answers JSON even when
 * its first dependency throws.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  readChatOutcome,
  describeChatTransportFailure,
  CHAT_CLIENT_TIMEOUT_MS,
} from "@/lib/chat/clientOutcome";

const PARSE_ERROR_MARKERS = [
  "Unexpected token",
  "Unexpected end of JSON",
  "JSON.parse",
  "SyntaxError",
  "is not valid JSON",
];

function expectPlainMessage(message: string) {
  expect(message.length).toBeGreaterThan(10);
  for (const marker of PARSE_ERROR_MARKERS) {
    expect(message).not.toContain(marker);
  }
  // No raw markup leaked from an HTML error page either.
  expect(message).not.toContain("<");
  expect(message).not.toContain("DOCTYPE");
}

describe("Task 4 — the client reads the chat response defensively", () => {
  it("an EMPTY 500 shows a plain message, never a JSON parser error", async () => {
    const res = new Response("", { status: 500, headers: { "Content-Type": "text/plain" } });
    const outcome = await readChatOutcome(res);
    expect(outcome.kind).toBe("error");
    if (outcome.kind !== "error") return;
    expectPlainMessage(outcome.message);
    expect(outcome.status).toBe(500);
  });

  it("an HTML 502 (proxy/gateway page) shows a plain message", async () => {
    const res = new Response("<!DOCTYPE html><html><body>502 Bad Gateway</body></html>", {
      status: 502,
      headers: { "Content-Type": "text/html" },
    });
    const outcome = await readChatOutcome(res);
    expect(outcome.kind).toBe("error");
    if (outcome.kind !== "error") return;
    expectPlainMessage(outcome.message);
    expect(outcome.message).toContain("temporarily unavailable");
  });

  it("a TIMEOUT (aborted fetch) shows the timeout message, not the DOMException text", () => {
    const aborted = new DOMException("The operation was aborted.", "AbortError");
    const message = describeChatTransportFailure(aborted);
    expectPlainMessage(message);
    expect(message).toContain("timed out");

    const timeoutErr = Object.assign(new Error("The operation timed out."), { name: "TimeoutError" });
    expect(describeChatTransportFailure(timeoutErr)).toContain("timed out");
    expect(describeChatTransportFailure(new TypeError("Failed to fetch"))).toContain("Could not reach");
    // Anything else still gets a plain sentence, never the raw text.
    expectPlainMessage(describeChatTransportFailure(new Error("ECONNRESET at 10.0.0.1")));
  });

  it("the client's own wait is bounded (a hung request must abort)", () => {
    expect(CHAT_CLIENT_TIMEOUT_MS).toBeGreaterThan(0);
    expect(CHAT_CLIENT_TIMEOUT_MS).toBeLessThanOrEqual(180_000);
  });

  it("positive control: a real reply still passes through with its text and provenance", async () => {
    const res = new Response(
      JSON.stringify({
        text: "TCS is priced at 3,200.",
        provenance: { provider: "test", model: "m", grounded: true, groundingMode: "structured-claims" },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
    const outcome = await readChatOutcome(res);
    expect(outcome.kind).toBe("ok");
    if (outcome.kind !== "ok") return;
    expect(outcome.text).toBe("TCS is priced at 3,200.");
    expect(outcome.provenance).toMatchObject({ grounded: true });
  });

  it("a 429 keeps the server's own plain message", async () => {
    const res = new Response(JSON.stringify({ error: "Too many requests" }), {
      status: 429,
      headers: { "Content-Type": "application/json" },
    });
    const outcome = await readChatOutcome(res);
    expect(outcome.kind).toBe("error");
    if (outcome.kind !== "error") return;
    expect(outcome.message).toBe("Too many requests");
  });

  it("a 200 with an empty or unreadable body is a failure, not a blank reply", async () => {
    const bodyless = await readChatOutcome(new Response("", { status: 200 }));
    expect(bodyless.kind).toBe("error");
    const blank = await readChatOutcome(new Response(JSON.stringify({ text: "   " }), { status: 200 }));
    expect(blank.kind).toBe("error");
    if (blank.kind !== "error") return;
    expectPlainMessage(blank.message);
  });
});

describe("Task 4 — the route answers JSON even on an unmodelled throw", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("@/lib/auth/session");
  });

  it("a throwing identity dependency returns a JSON 500, never an HTML error page", async () => {
    vi.resetModules();
    vi.doMock("@/lib/auth/session", () => ({
      // The pre-fix route let this escape the handler and the framework
      // answered with an HTML/empty 500 body.
      getSessionUser: async () => {
        throw new Error("session store unreachable");
      },
    }));
    vi.stubEnv("ANON_ID_PEPPER", "task-4-test-pepper");
    const { POST } = await import("@/app/api/chat/route");
    const req = {
      url: "https://x/api/chat",
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ personaId: "buffett", message: "hi" }),
    } as never;
    const res = await POST(req);
    expect(res.status).toBe(500);
    expect(res.headers.get("content-type") ?? "").toContain("application/json");
    const body = await res.json();
    expect(typeof body.error).toBe("string");
    expect(body.error).not.toContain("session store unreachable"); // generic outward
  });
});

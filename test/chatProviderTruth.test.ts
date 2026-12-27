/**
 * Auditor deep-audit 2026-12-25, contradiction C6:
 *
 * "/chat 'Powered by Google Gemini' vs /rishis 'chat unavailable until
 * an approved provider exists · model: not yet reported'."
 *
 * Both halves were static claims disconnected from the provider truth:
 *  - messages/*.json carried chat.poweredBy = "Powered by Google
 *    Gemini" — a HARDCODED vendor claim rendered in RishiChat's empty
 *    state before any reply (hence any provenance) could exist. The
 *    repo's own rule (rishis/page.tsx, Commit M7 §4): "a model name is
 *    presented only when the server's provenance supplied it — no
 *    hardcoded vendor claims." The actual provider is env-driven
 *    (OpenAI-compatible primary, Gemini fallback — lib/ai/router.ts);
 *    the badge asserted Gemini regardless of config or of which
 *    provider answered.
 *  - /rishis' empty state asserted the chat "is unavailable until an
 *    approved provider exists" unconditionally — contradicting the
 *    same page's provenance-derived label and the fail-closed router
 *    (which errors honestly per-request when unconfigured).
 *
 * One truth: provider/model names come from reply provenance or not at
 * all. Fail-first: pre-fix both static claims are present.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

describe("C6 — one AI-provider truth (provenance or nothing)", () => {
  it("no locale ships a hardcoded vendor claim in chat.poweredBy", () => {
    const files = readdirSync("messages").filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const parsed = JSON.parse(readFileSync(`messages/${f}`, "utf8"));
      const v = parsed?.chat?.poweredBy;
      if (v !== undefined) {
        expect(String(v), `${f} chat.poweredBy must not name a vendor`).not.toMatch(/gemini/i);
      }
    }
  });

  it("RishiChat derives its footer label from reply provenance", () => {
    const src = readFileSync("components/chat/RishiChat.tsx", "utf8");
    expect(src).not.toContain('t("chat.poweredBy")');
    expect(src).not.toContain("t('chat.poweredBy')");
    // the honest fallback (mirrors rishis/page.tsx M7 §4)
    expect(src).toMatch(/Awaiting first reply provenance/);
    expect(src).toContain("provenance");
  });

  it("/rishis empty state asserts no unconditional unavailability", () => {
    const src = readFileSync("app/rishis/RishisClient.tsx", "utf8");
    expect(src).not.toContain("unavailable until an approved provider");
    expect(src).toContain("BLOCKED: Provider Offline");
  });

  it("positive control: the Gemini FALLBACK capability itself is retained", () => {
    const route = readFileSync("app/api/chat/route.ts", "utf8");
    expect(route).toContain("GEMINI_API_KEY");
    const router = readFileSync("lib/ai/router.ts", "utf8");
    expect(router).toContain("callGemini");
  });
});

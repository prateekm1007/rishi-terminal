/**
 * Task ask-rishi-contract (v8.8.4) — the Ask-Rishi chat surfaces contract:
 *
 *   1. Provider-gated notice — both chat surfaces (the global Ask Rishi
 *      sheet, which the stock-detail Research Chat section also opens)
 *      show a compact AI-simulation notice when the sheet opens, with the
 *      provider label the SERVER reports (env-sourced on the
 *      /api/runtime/status payload; /api/chat stamps the per-reply provider
 *      on provenance.provider). Nothing provider-ish is hardcoded in the
 *      client (C2). Unconfigured → the notice says chat unavailable in the
 *      route's own failure vocabulary.
 *   2. Five-field response contract — every substantive answer renders
 *      Framework / Methodology / Inputs Used / Evidence Cited / Clear
 *      Limitations (the design package's PERSONA_REPLY_FIELDS), populated
 *      from what the /api/chat payload actually carries; absent slots
 *      render Not disclosed with a one-line note — never fabricated
 *      content (C1/C36).
 *   3. Consistent composer disable — when the underlying inputs are
 *      missing (chat API unconfigured; research chat only: the
 *      instrument's history/fundamentals are seed-only) the composer
 *      disables with the reason stated inline. Never a silent no-op.
 *
 * Fail-first evidence: docs/evidence/round-ask-rishi-contract/{red,green}.txt
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  ANSWER_CONTRACT_LABELS,
  NOT_DISCLOSED,
  UNDISCLOSED_NOTE,
  buildAnswerContract,
  readAnswerContractProvenance,
} from "@/lib/chat/answerContract";
import {
  CHAT_UNCONFIGURED_REASON,
  composerGate,
  researchInputsUnavailableReason,
} from "@/lib/chat/composerGate";
import { PERSONA_REPLY_FIELDS } from "@/lib/lab/frameworkRows";
import { toChatWire } from "@/lib/ai/router";
import { ChatWireSchema, type AiAnswer } from "@/lib/ai/schemas";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const sheet = "components/v81/AskRishiSheet.tsx";
const shell = "components/shell/AppShell.tsx";
const askStorePath = "components/v81/askStore.ts";
const chatSection = "components/stock/detail/ChatSection.tsx";
const askButton = "components/stock/detail/StockAskButton.tsx";
const stockPage = "app/stock/[symbol]/page.tsx";
const runtimeStatusRoute = "app/api/runtime/status/route.ts";

const answeredAnswer: AiAnswer = {
  answer: "The verified surface text.",
  claims: [],
  uncertainties: ["could not verify the promoter pledge"],
  provider: "chat-api",
  model: "test-model",
  generatedAt: "2027-01-01T00:00:00.000Z",
  claimsVerified: false,
  groundingRejections: [],
};

describe("five-field response contract — buildAnswerContract (behavioral)", () => {
  it("renders all five design-package fields, in the design-package order", () => {
    const slots = buildAnswerContract({
      frameworkLabel: "Simulated Damani framework",
      provenance: {
        groundingMode: "structured-claims",
        synthesis: "model",
        toolCalls: [{ tool: "getPrices", symbol: "RELIANCE", status: "ok" }],
        claims: [
          { claim: "trades at 1741.05", evidenceIds: ["price:RELIANCE:2026-10-05T08:40:00.000Z"] },
        ],
        uncertainties: ["could not verify the promoter pledge"],
      },
    });
    expect(slots.map((s) => s.field)).toEqual([...PERSONA_REPLY_FIELDS]);
    expect(slots.map((s) => s.label)).toEqual([
      "Framework",
      "Methodology",
      "Inputs Used",
      "Evidence Cited",
      "Clear Limitations",
    ]);
  });

  it("populates each slot only from what the payload actually carries", () => {
    const slots = buildAnswerContract({
      frameworkLabel: "Simulated Damani framework",
      provenance: {
        groundingMode: "structured-claims",
        synthesis: "model",
        toolCalls: [{ tool: "getPrices", symbol: "RELIANCE", status: "ok" }],
        claims: [
          { claim: "trades at 1741.05", evidenceIds: ["price:RELIANCE:2026-10-05T08:40:00.000Z"] },
        ],
        uncertainties: ["could not verify the promoter pledge"],
      },
    });
    const byField = Object.fromEntries(slots.map((s) => [s.field, s.value]));
    expect(byField.framework).toBe("Simulated Damani framework");
    expect(byField.methodology).toContain("structured-claims");
    expect(byField.portfolioInputsUsed).toContain("getPrices(RELIANCE) → ok");
    expect(byField.evidenceCited).toContain("price:RELIANCE:2026-10-05T08:40:00.000Z");
    expect(byField.clearLimitations).toBe("could not verify the promoter pledge");
  });

  it("an absent-field payload renders honest Not-disclosed slots — never fabricated content", () => {
    const slots = buildAnswerContract({
      frameworkLabel: null,
      // only the grounding mode is present; every other payload field is absent
      provenance: { groundingMode: "context-only" },
    });
    const byField = Object.fromEntries(slots.map((s) => [s.field, s.value]));
    expect(byField.framework).toBeNull();
    expect(byField.methodology).toContain("context-only");
    expect(byField.portfolioInputsUsed).toBeNull();
    expect(byField.evidenceCited).toBeNull();
    expect(byField.clearLimitations).toBeNull();
    // the absent-slot rendering contract: an explicit honest placeholder …
    expect(NOT_DISCLOSED).toMatch(/^Not disclosed by the provider$/);
    expect(ANSWER_CONTRACT_LABELS.clearLimitations).toBe("Clear Limitations");
    // … plus the one-line note that the provider does not disclose the field
    expect(UNDISCLOSED_NOTE).toContain("provider");
    expect(UNDISCLOSED_NOTE).not.toContain("\n");
  });

  it("a payload with no provenance at all leaves every payload-sourced slot empty", () => {
    const slots = buildAnswerContract({ frameworkLabel: "Simulated Munger framework" });
    const byField = Object.fromEntries(slots.map((s) => [s.field, s.value]));
    expect(byField.framework).toBe("Simulated Munger framework"); // the request's own fact
    expect(byField.methodology).toBeNull();
    expect(byField.portfolioInputsUsed).toBeNull();
    expect(byField.evidenceCited).toBeNull();
    expect(byField.clearLimitations).toBeNull();
  });

  it("caps the evidence-id list without hiding that more exist (a count, not a guess)", () => {
    const ids = Array.from({ length: 11 }, (_, i) => `price:TCS:2026-10-0${(i % 9) + 1}T00:00:00.000Z-${i}`);
    const slots = buildAnswerContract({
      provenance: { claims: [{ evidenceIds: ids }] },
    });
    const cited = slots.find((s) => s.field === "evidenceCited")?.value ?? "";
    expect(cited).toContain("+3 more");
    expect(cited).not.toContain("T00:00:00.000Z-10"); // the 11th id is counted, not listed
  });

  it("readAnswerContractProvenance narrows the wire payload and drops junk instead of trusting it", () => {
    expect(readAnswerContractProvenance(null)).toBeNull();
    expect(readAnswerContractProvenance("junk")).toBeNull();
    expect(readAnswerContractProvenance({ groundingMode: "context-only" })).toEqual({
      groundingMode: "context-only",
      synthesis: null,
      toolCalls: null,
      claims: null,
      uncertainties: null,
    });
    // malformed members are dropped (honest empty), never coerced
    const p = readAnswerContractProvenance({
      groundingMode: 7,
      toolCalls: "nope",
      uncertainties: ["ok", 42],
      claims: [{ evidenceIds: ["a:1"] }],
    });
    expect(p?.groundingMode).toBeNull();
    expect(p?.toolCalls).toBeNull();
    expect(p?.uncertainties).toEqual(["ok"]);
    expect(p?.claims).toEqual([{ evidenceIds: ["a:1"] }]);
  });
});

describe("the route passes through what the provider returns (Clear Limitations)", () => {
  it("toChatWire carries the answer's uncertainties on the wire, schema-valid", () => {
    const wire = toChatWire(answeredAnswer);
    expect(wire.provenance.uncertainties).toEqual(["could not verify the promoter pledge"]);
    expect(ChatWireSchema.safeParse(wire).success).toBe(true);
  });
});

describe("consistent composer disable — composerGate (behavioral)", () => {
  it("disables with the route's own unconfigured failure wording when the chat API is not configured", () => {
    const d = composerGate({ chatConfigured: false });
    expect(d.disabled).toBe(true);
    expect(d.reason).toBe(CHAT_UNCONFIGURED_REASON);
    // reuses the /api/chat route's 503 failure vocabulary, not new words
    expect(CHAT_UNCONFIGURED_REASON.startsWith("Chat unavailable")).toBe(true);
  });

  it("disables the research chat on a seed-only instrument, naming the symbol and the reason", () => {
    const d = composerGate({ chatConfigured: true, research: { symbol: "TCS", observedInputs: false } });
    expect(d.disabled).toBe(true);
    expect(d.reason).toBe(researchInputsUnavailableReason("TCS"));
    expect(d.reason).toContain("TCS");
    expect(d.reason).toContain("seed-only");
    expect(d.reason).toContain("no observed history or fundamentals");
  });

  it("a configured provider and observed research inputs leave the composer usable", () => {
    expect(composerGate({ chatConfigured: true, research: { symbol: "TCS", observedInputs: true } })).toEqual({
      disabled: false,
      reason: null,
    });
    expect(composerGate({ chatConfigured: true })).toEqual({ disabled: false, reason: null });
  });

  it("an unreadable status check never locks the composer (unknown is not unconfigured)", () => {
    expect(composerGate({ chatConfigured: null }).disabled).toBe(false);
    // the seed-only fact is server-resolved at render time, so it disables even unknown
    expect(composerGate({ chatConfigured: null, research: { symbol: "TCS", observedInputs: false } }).disabled).toBe(
      true,
    );
  });

  it("when both inputs are missing the chat-unavailable reason wins (the more fundamental one)", () => {
    const d = composerGate({ chatConfigured: false, research: { symbol: "TCS", observedInputs: false } });
    expect(d.disabled).toBe(true);
    expect(d.reason).toBe(CHAT_UNCONFIGURED_REASON);
  });
});

describe("the runtime status route reports the chat provider label (behavioral)", () => {
  it("serves the env-sourced provider label; chatConfigured false + null label when unconfigured", async () => {
    const { GET } = await import("@/app/api/runtime/status/route");
    const saved = { ...process.env };
    try {
      delete process.env.CHAT_API_BASE_URL;
      delete process.env.CHAT_API_KEY;
      delete process.env.CHAT_MODEL;
      delete process.env.GEMINI_API_KEY;
      const unconfigured = (await (await GET()).json()) as { chatConfigured?: unknown; chatProvider?: unknown };
      expect(unconfigured.chatConfigured).toBe(false);
      expect(unconfigured.chatProvider).toBeNull();

      process.env.CHAT_API_BASE_URL = "https://provider.example/v1";
      process.env.CHAT_API_KEY = "k-test";
      const configured = (await (await GET()).json()) as { chatConfigured?: unknown; chatProvider?: unknown };
      expect(configured.chatConfigured).toBe(true);
      expect(configured.chatProvider).toBe("chat-api");
    } finally {
      Object.assign(process.env, saved);
    }
  });
});

describe("the notice + scaffold wiring (source pins)", () => {
  it("the sheet renders the compact AI-simulation + provider notice from the server's report", () => {
    const src = read(sheet);
    // the open-time server check (the same report /rishis uses)
    expect(src).toContain("/api/runtime/status");
    expect(src).toContain("chatProvider");
    // the established AI-simulations vocabulary, one compact line
    expect(src).toContain("AI simulations");
    expect(src).toContain("fictional interpretations");
    // the provider-gated label rendering
    expect(src).toContain("Served by");
    expect(src).toContain("data-ask-notice");
    // the unavailable notice reuses the route's failure wording (rendered from
    // the shared constant, so the notice and the composer reason cannot drift)
    expect(src).toContain("CHAT_UNCONFIGURED_REASON");
    expect(CHAT_UNCONFIGURED_REASON.startsWith("Chat unavailable")).toBe(true);
  });

  it("nothing provider-ish is hardcoded client-side (C2) — the label is rendered, never named", () => {
    const src = read(sheet);
    // zero-count pin …
    expect(src).not.toMatch(/["'](chat-api|gemini|Gemini)["']/);
    // … with its positive control: the sheet DOES render the server-served label
    expect(src).toContain("provider.label");
  });

  it("the sheet renders the five-field scaffold on answered states", () => {
    const src = read(sheet);
    expect(src).toContain("buildAnswerContract");
    expect(src).toContain("readAnswerContractProvenance");
    expect(src).toContain("data-ask-contract");
    expect(src).toContain("NOT_DISCLOSED");
    expect(src).toContain("UNDISCLOSED_NOTE");
    // the five labels render from the shared design-package mapping, not as five ad-hoc strings
    expect(src).toMatch(/\{s\.label\}|\{slot\.label\}/);
    expect(src).toContain("AnswerContractFields");
  });

  it("the composer disables through the gate, with the reason stated inline", () => {
    const src = read(sheet);
    expect(src).toContain("composerGate");
    expect(src).toContain("disabled={gate.disabled}"); // the input
    expect(src).toContain("!gate.disabled"); // the send path folds the same gate in
    expect(src).toContain("data-ask-composer-reason");
    // the route's own unconfigured 503 flips the notice + gate to unavailable (reuse the failure shape)
    expect(src).toContain('"Chat unavailable"');
  });

  it("both chat surfaces funnel through the ONE sheet and it carries the research context", () => {
    const storeSrc = read(askStorePath);
    expect(storeSrc).toContain("research?: AskResearchContext");
    expect(storeSrc).toMatch(/requestAsk\(question: string, research\?/);
    const shellSrc = read(shell);
    expect(shellSrc).toContain("<AskRishiSheet key={askQuestion}");
    expect(shellSrc).toContain("research={askResearch}");
  });

  it("the stock Research Chat passes the page's observed-inputs gate to the sheet ask", () => {
    const pageSrc = read(stockPage);
    // the page's own verdict gate (the closed data-quality vocabulary) — one source of truth
    expect(pageSrc).toMatch(/observedInputs=\{verdictsAllowed\(consensus\.dataQuality\)\}/);
    const sectionSrc = read(chatSection);
    expect(sectionSrc).toContain("observedInputs");
    expect(sectionSrc).toContain('stockDetailSection("sd-sec-chat")');
    const buttonSrc = read(askButton);
    expect(buttonSrc).toContain("observedInputs");
    expect(buttonSrc).toMatch(/requestAsk\(/);
  });

  it("the runtime status route serves the label from the provider resolver (server authority)", () => {
    const routeSrc = read(runtimeStatusRoute);
    expect(routeSrc).toContain("chatProvider");
    expect(routeSrc).toContain("resolveAiProvider");
    expect(routeSrc).toContain('dynamic = "force-dynamic"');
  });
});

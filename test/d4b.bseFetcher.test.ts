import { SITE_URL } from "../lib/seo/site";
/**
 * D4B-BSE — the BSE filings fetcher contract (fail-first, C5/C18).
 *
 * The fetcher is the D4 boundary component: it turns a BSE
 * announcement/corporate-filing URL into raw bytes + fetch metadata,
 * and composes a FilingRecord (D4A lib/filings/types) whose sha256
 * comes from the ONE verifier (no second hash), whose publishedAt is
 * the filing's OWN publication date (never Date.now()), and whose
 * pages are deterministic text. Fail-closed everywhere:
 *
 *   - feature switch OFF by default → explicit `disabled` state
 *     (503-class) even for a perfect upstream (C2, the chatDisabled
 *     precedent — the FD-8/open chat decision 503s structurally);
 *   - upstream down / network error / non-200 / timeout → explicit
 *     `unavailable`, no numbers, nothing cached (C18);
 *   - missing publication date → the record is NOT buildable →
 *     `unavailable` with reason "missing_publication_date" (C1/rule 18);
 *   - PDF payload with no PDF text extractor in the dependency tree →
 *     honest "pdf_text_extraction_unavailable", never a pretend
 *     extraction (C1);
 *   - a URL that is not a BSE filing URL → refused (rule 9: validate
 *     at every trust boundary).
 *
 * The switch is a SOURCE constant (`BSE_FETCH_ENABLED = false`, the
 * PRICE_DATA_LICENSE shape): no env spelling flips it (rule 7), so the
 * ugly-path/happy-path suites exercise the enabled-path core
 * (`fetchBseFilingWhenEnabled`) directly — the route/core split the
 * repo uses for chat (chatDisabled gates the route; the core functions
 * stay individually tested). A source pin (the rankingsFlag.test.ts
 * pattern) proves the public entry delegates to the core ONLY behind
 * the switch, so the OFF state is the shipped state.
 *
 * Happy path: a fixture HTML filing → FilingRecord with the sha256 the
 * verifier's own sha256Hex computes, the fixture's pub date, extracted
 * pages — then the D4A verifyQuote gate accepts an exact quote from
 * page 1 and rejects a paraphrase (the fetcher output feeds the gate).
 *
 * Rule 21: watched RED before lib/filings/bseFetcher.ts existed
 * (module not found, exit 1), then GREEN; both raw outputs ride the PR.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  BSE_FETCH_ENABLED,
  bseFetchEnabled,
  buildFilingRecord,
  extractHtmlPages,
  fetchBseFiling,
  fetchBseFilingWhenEnabled,
} from "@/lib/filings/bseFetcher";
import { sha256Hex, verifyQuote } from "@/lib/filings/verifier";
import type { FilingKind } from "@/lib/filings/types";

const REAL_FETCH = globalThis.fetch;
const REPO = path.resolve(__dirname, "..");

const BSE_URL = "https://www.bseindia.com/xml-data/corpfiling/AttachLive/Example_121224.pdf";
const ANNOUNCE_URL = "https://www.bseindia.com/corporates/ann.html";

/** A fixture HTML filing — the document bytes the upstream would return. */
const FIXTURE_HTML =
  "<html><head><title>Q2 FY27 Concall Transcript</title></head><body>" +
  "<p>Management guidance for FY27: revenue growth of 12 to 14 percent.</p>" +
  "<p>Promoter holding increased to 58.2 percent in the quarter.</p>" +
  "</body></html>";

/** The filing's OWN publication date, as the source discloses it. */
const PUB_DATE = "2026-12-01";

function htmlResponse(body: string, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", ...headers },
  });
}

function pdfResponse(): Response {
  // A minimal real PDF header — enough to trip the %PDF magic-byte sniff.
  const bytes = new TextEncoder().encode(
    "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< >>\n%%EOF\n",
  );
  return new Response(bytes, {
    status: 200,
    headers: { "Content-Type": "application/pdf" },
  });
}

afterEach(() => {
  (globalThis as { fetch: unknown }).fetch = REAL_FETCH;
});

describe("D4B-BSE — feature switch: OFF by default, fail-closed (C2)", () => {
  it("the source constant BSE_FETCH_ENABLED is false (founder decision pending)", () => {
    expect(BSE_FETCH_ENABLED).toBe(false);
  });

  it("bseFetchEnabled() stays false — a source constant, not an env read", () => {
    // The switch is a SOURCE constant, like PRICE_DATA_LICENSE in
    // lib/licensing.ts: the founder flips it in the PR that records the
    // filings-permission decision. Env cannot (rule 7: the server
    // decides; an operator typo must not silently enable a fetcher).
    expect(bseFetchEnabled()).toBe(false);
  });

  it("fetchBseFiling returns the explicit disabled state even for a perfect upstream", async () => {
    let upstreamCalled = false;
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => {
      upstreamCalled = true;
      return htmlResponse(FIXTURE_HTML);
    }) as unknown as typeof fetch;
    const result = await fetchBseFiling({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    expect(result).toEqual({
      status: "disabled",
      reason: "bse_fetch_disabled",
      httpStatus: 503,
    });
    expect(upstreamCalled).toBe(false); // OFF means OFF: no upstream call at all
  });

  it("source pin: the public entry gates on bseFetchEnabled before delegating to the core", () => {
    const src = readFileSync(path.join(REPO, "lib", "filings", "bseFetcher.ts"), "utf8");
    // The gate read comes from the source constant...
    expect(src).toMatch(/BSE_FETCH_ENABLED = false as const/);
    // ...the public entry checks it before ANY other work...
    expect(src).toMatch(
      /export async function fetchBseFiling\([^)]*\)[^{]*\{\s*\n\s*\/\/ 0\. The feature switch[\s\S]*?if \(!bseFetchEnabled\(\)\) \{\s*\n\s*return \{ status: "disabled", reason: "bse_fetch_disabled", httpStatus: 503 \};\s*\n\s*\}\s*\n\s*return fetchBseFilingWhenEnabled\(input\);/,
    );
    // ...and nothing else in the module re-reads process.env (rule 14:
    // one flag source; the switch is not env-driven).
    expect(src).not.toMatch(/process\.env/);
  });
});

describe("D4B-BSE — ugly paths: the upstream is down or lying (C18/C2)", () => {
  // The enabled-path core, exercised directly (the route/core split —
  // the shipped public entry stays OFF; these tests pin what the D4
  // ingestion layer WILL get once the founder flips the switch).
  const fetchCore = fetchBseFilingWhenEnabled;

  it("network error → explicit unavailable, no record, nothing served", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    expect(result).toEqual({ status: "unavailable", reason: "network_error" });
    expect("record" in result).toBe(false);
  });

  it("non-200 → unavailable (no body parsing, no partial trust)", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () =>
      new Response("Gateway Timeout", { status: 504 }),
    ) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    expect(result).toEqual({ status: "unavailable", reason: "http_504" });
  });

  it("timeout → unavailable, never a hang", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(
      (_u: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("The operation was aborted due to timeout", "TimeoutError")),
          );
        }),
    ) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
      timeoutMs: 20, // test seam: pins the bounded-timeout refusal fast
    });
    expect(result).toEqual({ status: "unavailable", reason: "timeout" });
  });

  it("missing publication date → the record is NOT buildable (never Date.now())", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => htmlResponse(FIXTURE_HTML)) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: null, // the source disclosed no publication date
    });
    expect(result).toEqual({
      status: "unavailable",
      reason: "missing_publication_date",
    });
    expect("record" in result).toBe(false);
  });

  it("a malformed publication date is refused too (shape gate, not just presence)", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => htmlResponse(FIXTURE_HTML)) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: "not-a-date",
    });
    expect(result).toEqual({
      status: "unavailable",
      reason: "missing_publication_date",
    });
  });

  it("PDF payload with no extractor → honest pdf_text_extraction_unavailable", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => pdfResponse()) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    expect(result).toEqual({
      status: "unavailable",
      reason: "pdf_text_extraction_unavailable",
    });
    expect("record" in result).toBe(false);
  });

  it("a non-BSE URL → refused before any fetch (rule 9 trust boundary)", async () => {
    let upstreamCalled = false;
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => {
      upstreamCalled = true;
      return htmlResponse(FIXTURE_HTML);
    }) as unknown as typeof fetch;
    const result = await fetchCore({
      url: "https://evil.example/filing.pdf",
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    expect(result).toEqual({ status: "unavailable", reason: "url_not_allowed" });
    expect(upstreamCalled).toBe(false);
  });

  it("a plain-http BSE URL → refused (https only)", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => htmlResponse(FIXTURE_HTML)) as unknown as typeof fetch;
    const result = await fetchCore({
      url: "http://www.bseindia.com/xml-data/corpfiling/AttachLive/Example_121224.pdf",
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    expect(result).toEqual({ status: "unavailable", reason: "url_not_allowed" });
  });

  it("empty body bytes → unavailable (an empty filing proves nothing)", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => htmlResponse("")) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    expect(result).toEqual({ status: "unavailable", reason: "empty_body" });
  });

  it("an HTML body with no extractable text → unavailable, never a blank-page record", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () =>
      htmlResponse("<html><body><img src=\"x.png\"></body></html>"),
    ) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    expect(result).toEqual({ status: "unavailable", reason: "empty_body" });
  });
});

describe("D4B-BSE — happy path: fixture HTML filing → FilingRecord", () => {
  const fetchCore = fetchBseFilingWhenEnabled;

  it("fetches with the honest product User-Agent and a bounded timeout", async () => {
    let seenInit: RequestInit | undefined;
    (globalThis as { fetch: unknown }).fetch = vi.fn(async (_u: unknown, init?: RequestInit) => {
      seenInit = init;
      return htmlResponse(FIXTURE_HTML);
    }) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    expect(result.status).toBe("fetched");
    // Honest UA: names the product, no browser masquerade.
    const headers = new Headers(seenInit?.headers);
    expect(headers.get("User-Agent")).toBe(
      `RishiTerminal/1.0 (+${SITE_URL}; contact via repo)`,
    );
    // Bounded timeout (AbortSignal.timeout, the duplicatePRGate pattern).
    expect(seenInit?.signal).toBeInstanceOf(AbortSignal);
    expect(result.status === "fetched" && result.record.sha256).toBe(sha256Hex(FIXTURE_HTML));
  });

  it("ann.html (the BSE announcements page host path) is inside the allow-list", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => htmlResponse(FIXTURE_HTML)) as unknown as typeof fetch;
    const result = await fetchCore({
      url: ANNOUNCE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    expect(result.status).toBe("fetched");
  });

  it("builds the FilingRecord: sha256 via the verifier, pub date from the source, pages extracted", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => htmlResponse(FIXTURE_HTML)) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    expect(result.status).toBe("fetched");
    if (result.status !== "fetched") throw new Error("unreachable");
    expect(result.record).toEqual({
      symbol: "TCS",
      kind: "concall_transcript",
      url: BSE_URL,
      sha256: sha256Hex(FIXTURE_HTML),
      publishedAt: PUB_DATE, // the filing's OWN date — never Date.now()
      pages: [
        {
          page: 1,
          text:
            "Management guidance for FY27: revenue growth of 12 to 14 percent. " +
            "Promoter holding increased to 58.2 percent in the quarter.",
        },
      ],
    });
    expect(result.rawBytes).toEqual(new TextEncoder().encode(FIXTURE_HTML));
  });

  it("buildFilingRecord composes url + bytes + publishedAt into the record (pure)", () => {
    const bytes = new TextEncoder().encode(FIXTURE_HTML);
    const record = buildFilingRecord({
      url: BSE_URL,
      rawBytes: bytes,
      symbol: "TCS",
      kind: "shareholding",
      publishedAt: PUB_DATE,
      pages: extractHtmlPages(FIXTURE_HTML),
    });
    expect(record).toEqual({
      symbol: "TCS",
      kind: "shareholding",
      url: BSE_URL,
      sha256: sha256Hex(bytes),
      publishedAt: PUB_DATE,
      pages: [
        {
          page: 1,
          text:
            "Management guidance for FY27: revenue growth of 12 to 14 percent. " +
            "Promoter holding increased to 58.2 percent in the quarter.",
        },
      ],
    });
  });

  it("buildFilingRecord rejects a missing publication date (fail-closed, rule 18)", () => {
    const bytes = new TextEncoder().encode(FIXTURE_HTML);
    expect(() =>
      buildFilingRecord({
        url: BSE_URL,
        rawBytes: bytes,
        symbol: "TCS",
        kind: "concall_transcript",
        publishedAt: null,
        pages: extractHtmlPages(FIXTURE_HTML),
      }),
    ).toThrow(/publication date/);
  });
});

describe("D4B-BSE — extractHtmlPages: deterministic HTML → page text", () => {
  it("strips tags and collapses whitespace, mirroring the verifier's normalizeWhitespace", () => {
    const pages = extractHtmlPages(
      "<html><body>\n  <p>Revenue   growth\nof 12 to 14 percent.</p>\n\n" +
      "<script>ignored()</script>\n<style>.ignored{}</style>\n" +
      "<p>Promoter holding increased to 58.2 percent.</p>\n</body></html>",
    );
    expect(pages).toEqual([
      {
        page: 1,
        text:
          "Revenue growth of 12 to 14 percent. Promoter holding increased to 58.2 percent.",
      },
    ]);
  });

  it("an HTML body with no text is an empty page list, never fabricated content", () => {
    expect(extractHtmlPages("<html><body><img src=\"x.png\"></body></html>")).toEqual([]);
  });
});

describe("D4B-BSE — integration with D4A: the fetcher output feeds the verifier gate", () => {
  const fetchCore = fetchBseFilingWhenEnabled;

  it("verifyQuote passes on an exact quote from page 1 of the fetched record", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => htmlResponse(FIXTURE_HTML)) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    if (result.status !== "fetched") throw new Error(`expected fetched, got ${result.status}`);
    const verification = verifyQuote(result.record, result.rawBytes, {
      quote: "revenue growth of 12 to 14 percent",
      page: 1,
    });
    expect(verification).toEqual({
      status: "verified",
      quote: "revenue growth of 12 to 14 percent",
      page: 1,
      url: BSE_URL,
      sha256: result.record.sha256,
      publishedAt: PUB_DATE,
      symbol: "TCS",
      kind: "concall_transcript",
    });
  });

  it("verifyQuote rejects a paraphrase — the gate stays verbatim-only on fetcher output", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => htmlResponse(FIXTURE_HTML)) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    if (result.status !== "fetched") throw new Error("unreachable");
    const verification = verifyQuote(result.record, result.rawBytes, {
      quote: "revenue will grow by 12-14%",
      page: 1,
    });
    expect(verification.status).toBe("not_found");
    if (verification.status === "not_found") {
      expect(verification.reason).toBe("quote_not_verbatim");
    }
  });

  it("verifyQuote fails with hash_mismatch when the served bytes differ from the fetched bytes", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => htmlResponse(FIXTURE_HTML)) as unknown as typeof fetch;
    const result = await fetchCore({
      url: BSE_URL,
      symbol: "TCS",
      kind: "concall_transcript",
      publishedAt: PUB_DATE,
    });
    if (result.status !== "fetched") throw new Error("unreachable");
    const verification = verifyQuote(result.record, "tampered bytes", {
      quote: "revenue growth of 12 to 14 percent",
      page: 1,
    });
    expect(verification.status).toBe("not_found");
    if (verification.status === "not_found") {
      expect(verification.reason).toBe("hash_mismatch");
    }
  });
});

describe("D4B-BSE — kind vocabulary is the D4A FilingKind (no second registry)", () => {
  it("a kind outside the D4A vocabulary is refused (rule 9)", async () => {
    (globalThis as { fetch: unknown }).fetch = vi.fn(async () => htmlResponse(FIXTURE_HTML)) as unknown as typeof fetch;
    const result = await fetchBseFilingWhenEnabled({
      url: BSE_URL,
      symbol: "TCS",
      kind: "annual_report" as FilingKind,
      publishedAt: PUB_DATE,
    });
    expect(result).toEqual({ status: "unavailable", reason: "invalid_filing_kind" });
  });
});

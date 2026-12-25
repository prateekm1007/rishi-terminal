/**
 * D4B — filing ingestion. Payload rows are copied from NSE's responses
 * (test/fixtures/nse-filings.ts); PDF and XBRL bytes are built here because
 * this repository does not store filings.
 */
import { createHash } from "node:crypto";
import { describe, it, expect, vi } from "vitest";
import {
  announcementsUrl,
  isTranscriptAnnouncement,
  lastEndedQuarters,
  parseAnnouncements,
  parsePledge,
  parseShareholding,
  percentStatedInXbrl,
  quarterEndBefore,
} from "@/lib/filings/nse";
import { classifyPages, cleanText, extractPdfPages } from "@/lib/filings/extract";
import { fetchExchange, SourceRefusedError, SourceUnreachableError } from "@/lib/filings/transport";
import { ingestCompanies, type FilingStore, type IngestDeps, type StoredFiling } from "@/lib/filings/ingest";
import universe from "@/data/filings-universe.json";
import {
  ANNOUNCEMENTS as A,
  PLEDGE_ADANIPORTS,
  PLEDGE_JSW,
  SHAREHOLDING_ADANIPORTS,
  SHAREHOLDING_JSW_SEP26,
} from "./fixtures/nse-filings";

const NOW = Date.parse("2026-12-23T15:37:00Z");
const enc = (s: string) => new TextEncoder().encode(s);
const json = (v: unknown) => enc(JSON.stringify(v));

/** A real, minimal PDF: one text line per array entry, one page per array. */
function pdf(pages: string[][]): Uint8Array {
  const objs: string[] = [];
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  objs[1] = "<</Type/Catalog/Pages 2 0 R>>";
  objs[2] = `<</Type/Pages/Count ${pages.length}/Kids[${kids}]>>`;
  objs[3] = "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>";
  pages.forEach((lines, i) => {
    const body = `BT /F1 9 Tf 40 800 Td 11 TL ${lines.map((l) => `(${l.replace(/[()\\]/g, "\\$&")}) Tj T*`).join(" ")} ET`;
    objs[4 + i * 2] = `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`;
    objs[5 + i * 2] = `<</Length ${body.length}>>stream\n${body}\nendstream`;
  });
  let out = "%PDF-1.4\n";
  const at: number[] = [];
  for (let n = 1; n < objs.length; n++) { at[n] = out.length; out += `${n} 0 obj${objs[n]}endobj\n`; }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${at.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size ${objs.length}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return enc(out);
}
const LINE = "Management said demand held steady through the quarter across all regions served.";
const callPdf = (marker: string) => pdf([["Cover letter"], [marker, ...Array(40).fill(LINE)], Array(40).fill(LINE), Array(40).fill(LINE)]);

describe("which announcements are earnings-call transcripts", () => {
  it.each([["hdfcTranscript"], ["infyTranscript"], ["rilTranscript"], ["mmTranscript"]] as const)("%s is", (k) => {
    expect(isTranscriptAnnouncement(A[k])).toBe(true);
  });
  it.each([["hdfcRecording"], ["hdfcPresentation"], ["infyPrize"], ["rilRecording"], ["itcSchedule"]] as const)("%s is not", (k) => {
    expect(isTranscriptAnnouncement(A[k])).toBe(false);
  });
  it("an AGM transcript is not an earnings call", () => {
    expect(isTranscriptAnnouncement({ ...A.hdfcTranscript, attchmntText: "Transcript of the Annual General Meeting" })).toBe(false);
  });
});

describe("quarters", () => {
  it("lists the last four ended quarters", () => {
    expect(lastEndedQuarters(NOW, 4)).toEqual(["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31"]);
  });
  it("uses the Indian calendar date at the quarter boundary", () => {
    expect(quarterEndBefore("2026-09-30T18:29:59.000Z")).toBe("2026-06-30"); // 30 Sep 23:59 IST
    expect(quarterEndBefore("2026-09-30T18:30:00.000Z")).toBe("2026-09-30"); // 1 Oct 00:00 IST
  });
});

describe("NSE payloads", () => {
  it("reads publication time as IST and keeps the exchange's reference", () => {
    const [f] = parseAnnouncements([A.hdfcTranscript], "HDFCBANK");
    expect(f).toMatchObject({ kind: "concall_transcript", symbol: "HDFCBANK", publishedAt: "2026-10-23T17:20:22.000Z", quarterEnd: "2026-09-30", exchangeRef: "106827180" });
  });
  it("refuses a payload that is not a list, and a row for another company", () => {
    expect(() => parseAnnouncements({ data: "Missing index or key." }, "TCS")).toThrow(/unexpected/i);
    expect(() => parseAnnouncements([A.hdfcTranscript], "TCS")).toThrow(/HDFCBANK/);
  });
  it("drops an attachment on any other host", () => {
    expect(parseAnnouncements([{ ...A.hdfcTranscript, attchmntFile: "https://nsearchives.nseindia.in.evil.example/x.pdf" }], "HDFCBANK")).toEqual([]);
  });
  it("encodes M&M", () => {
    expect(announcementsUrl("M&M", "2026-01-01", "2026-12-23")).toContain("symbol=M%26M&from_date=01-01-2026&to_date=23-12-2026");
  });
  it("keeps quarter-end shareholding only (23-Dec-2025 is an event filing)", () => {
    const rows = parseShareholding(SHAREHOLDING_ADANIPORTS, "ADANIPORTS", lastEndedQuarters(NOW, 4));
    expect(rows.map((r) => [r.quarterEnd, r.promoterPct])).toEqual([["2026-09-30", 66.03], ["2026-06-30", 66.03], ["2026-03-31", 68.02], ["2025-12-31", 68.02]]);
  });
  it("uses the latest filing when a quarter was refiled", () => {
    const refiled = { ...SHAREHOLDING_ADANIPORTS[0], broadcastDate: "15-OCT-2026 10:00:00", pr_and_prgrp: "66.10", public_val: "33.90", recordId: "999" };
    const rows = parseShareholding([refiled, ...SHAREHOLDING_ADANIPORTS], "ADANIPORTS", ["2026-09-30"]);
    expect(rows).toHaveLength(1);
    expect(rows[0].promoterPct).toBe(66.1);
  });
  it("keeps a missing percentage null, never 0", () => {
    const [r] = parseShareholding([{ ...SHAREHOLDING_JSW_SEP26, pr_and_prgrp: "-" }], "JSWSTEEL", ["2026-09-30"]);
    expect(r.promoterPct).toBeNull();
    expect(r.employeeTrustPct).toBe(0.15);
  });
  it("reads the promoter pledge and checks it against the share counts", () => {
    expect(parsePledge(PLEDGE_JSW)).toMatchObject({ asOf: "2026-09-30", pledgedPctOfPromoter: 12.21, pledgedShares: 132730505, promoterShares: 1086787248 });
    // numSharesPledged covers every depository pledge, not the promoters'.
    expect(parsePledge(PLEDGE_ADANIPORTS)).toMatchObject({ pledgedPctOfPromoter: 0, pledgedShares: 0 });
    const wrong = { ...PLEDGE_JSW, data: [{ ...PLEDGE_JSW.data[0], percPromoterShares: "1.22" }] };
    expect(() => parsePledge(wrong)).toThrow(/does not match/);
    expect(parsePledge({ comNameList: [], data: [] })).toBeNull();
  });
  it("finds a percentage in XBRL facts only as a whole value", () => {
    const x = "<a>0.6603</a><b>1521337573</b>";
    expect(percentStatedInXbrl(x, 66.03)).toBe(true);
    expect(percentStatedInXbrl(x, 66.0)).toBe(false);
    expect(percentStatedInXbrl("<a>10.6603</a>", 66.03)).toBe(false);
  });
});

describe("PDF text", () => {
  it("returns text by page number", async () => {
    const pages = await extractPdfPages(pdf([["Cover letter"], ["Guidance is 1% to 3% in constant currency."]]));
    expect(pages.map((p) => p.page)).toEqual([1, 2]);
    expect(pages[1].text).toContain("Guidance is 1% to 3% in constant currency.");
    expect(pages[0].text).not.toContain("Guidance");
  });
  it("removes characters Postgres JSON refuses", () => {
    expect(cleanText("a\u0000b\ud800c")).toBe("ab\ufffdc");
  });
  it("tells a transcript from a cover letter and from a scan", async () => {
    expect(classifyPages(await extractPdfPages(callPdf("x")))).toBe("text");
    expect(classifyPages(await extractPdfPages(pdf([["The transcript is on our website."]])))).toBe("letter_only");
    expect(classifyPages(await extractPdfPages(pdf([["Cover"], [], [], []])))).toBe("scanned");
  });
});

describe("transport", () => {
  const res = (status: number, body = "", headers: Record<string, string> = {}) => new Response(status >= 300 && status < 400 ? null : body, { status, headers });
  it("follows a redirect inside NSE and refuses one that leaves it", async () => {
    const ok = vi.fn().mockResolvedValueOnce(res(302, "", { location: "https://www.nseindia.in/api/x" })).mockResolvedValueOnce(res(200, "[]"));
    expect(new TextDecoder().decode(await fetchExchange("https://www.nseindia.com/api/x", ok))).toBe("[]");
    const out = vi.fn().mockResolvedValue(res(302, "", { location: "http://169.254.169.254/latest" }));
    await expect(fetchExchange("https://www.nseindia.com/api/x", out)).rejects.toThrow(/not an allowed/);
    expect(out).toHaveBeenCalledTimes(1);
  });
  it.each([401, 403, 429])("HTTP %i means stop, not retry", async (s) => {
    const f = vi.fn().mockResolvedValue(res(s));
    await expect(fetchExchange("https://www.nseindia.com/api/x", f)).rejects.toBeInstanceOf(SourceRefusedError);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("refuses a body over the size limit", async () => {
    await expect(fetchExchange("https://www.nseindia.com/api/x", async () => res(200, "x".repeat(50)), 10)).rejects.toThrow(/larger than/);
  });
});

describe("a run", () => {
  const XBRL = "<x><p>0.443</p><q>0.5556</q></x>";
  function rig(over: Partial<Record<string, () => Uint8Array>> = {}) {
    const store = { filings: new Map<string, StoredFiling>(), pledges: [] as unknown[] };
    const fetched: string[] = [];
    const s: FilingStore = {
      known: async (urls) => new Map(urls.flatMap((u) => { const f = store.filings.get(u); return f ? [[u, f.contentState] as const] : []; })),
      saveFiling: async (f) => { store.filings.set(f.sourceUrl, f); },
      savePledge: async (p) => { store.pledges.push(p); },
    };
    const deps: IngestDeps = {
      now: () => NOW,
      pause: async () => {},
      store: s,
      fetchBytes: async (url) => {
        fetched.push(url);
        for (const [k, v] of Object.entries(over)) if (url.includes(k)) return v!();
        if (url.includes("corporate-announcements")) return json(url.includes("JSWSTEEL") ? [{ ...A.hdfcTranscript, symbol: "JSWSTEEL" }] : []);
        if (url.includes("share-holdings-master")) return json(url.includes("JSWSTEEL") ? [SHAREHOLDING_JSW_SEP26] : []);
        if (url.includes("pledgedata")) return json(url.includes("JSWSTEEL") ? PLEDGE_JSW : { comNameList: [], data: [] });
        if (url.endsWith(".xml")) return enc(XBRL);
        return callPdf("Revenue guidance is 1% to 3%.");
      },
    };
    return { deps, store, fetched };
  }
  const JSW = [{ symbol: "JSWSTEEL", isin: "INE019A01038" }];

  it("stores the hash of the exact bytes, the publication time and the page text", async () => {
    const { deps, store } = rig();
    const r = await ingestCompanies(JSW, deps, { quarters: 4 });
    const t = [...store.filings.values()].find((f) => f.kind === "concall_transcript")!;
    expect(t.sha256).toBe(createHash("sha256").update(callPdf("Revenue guidance is 1% to 3%.")).digest("hex"));
    expect(t.contentState).toBe("text");
    expect(t.pages[1].text).toContain("Revenue guidance is 1% to 3%.");
    expect(t.publishedAt).toBe("2026-10-23T17:20:22.000Z");
    expect(r.status).toBe("ok");
    expect(store.pledges).toHaveLength(1);
  });

  it("names the quarters with no filing instead of hiding them", async () => {
    const { deps } = rig();
    const r = await ingestCompanies(JSW, deps, { quarters: 4 });
    expect(r.companies[0].transcripts).toEqual({ found: ["2026-09-30"], missing: ["2026-06-30", "2026-03-31", "2025-12-31"] });
  });

  it("a cover letter that only links to a transcript does not count as one", async () => {
    const { deps } = rig({ ".pdf": () => pdf([["The transcript is on our website."]]) });
    const none = { found: [], missing: ["2026-09-30"] };
    expect((await ingestCompanies(JSW, deps, { quarters: 1 })).companies[0].transcripts).toEqual(none);
    // Nor on the next run, when it is already stored.
    expect((await ingestCompanies(JSW, deps, { quarters: 1 })).companies[0].transcripts).toEqual(none);
  });

  it("downloads each filing once", async () => {
    const { deps, fetched } = rig();
    await ingestCompanies(JSW, deps, { quarters: 4 });
    const first = fetched.filter((u) => /\.(pdf|xml)$/.test(u)).length;
    fetched.length = 0;
    const again = await ingestCompanies(JSW, deps, { quarters: 4 });
    expect(first).toBe(2);
    expect(fetched.filter((u) => /\.(pdf|xml)$/.test(u))).toEqual([]);
    expect(again.stored).toBe(0);
    expect(again.status).toBe("ok");
  });

  it("an HTML error page served as a PDF is an error, and nothing is stored", async () => {
    const { deps, store } = rig({ ".pdf": () => enc("<html>Access Denied</html>") });
    const r = await ingestCompanies(JSW, deps, { quarters: 4 });
    expect(r.status).toBe("partial");
    expect(r.companies[0].errors.join()).toMatch(/not a PDF/);
    expect([...store.filings.keys()].some((u) => u.endsWith(".pdf"))).toBe(false);
  });

  it("records when the summary percentages are not in the hashed document", async () => {
    const { deps, store } = rig({ ".xml": () => enc("<x><p>0.5</p></x>") });
    await ingestCompanies(JSW, deps, { quarters: 4 });
    const s = [...store.filings.values()].find((f) => f.kind === "shareholding");
    expect(s?.shareholding?.statedInDocument).toBe(false);
  });

  it("stops the whole run when the exchange refuses, and says so", async () => {
    const { deps, fetched } = rig({ "nseindia.com/api": () => { throw new SourceRefusedError(403, "https://www.nseindia.com/api/x"); } });
    const r = await ingestCompanies([...JSW, { symbol: "TCS", isin: "INE467B01029" }], deps, { quarters: 4 });
    expect(r.status).toBe("stopped");
    expect(r.stopReason).toMatch(/refused.*403/);
    expect(r.notAttempted).toEqual(["TCS"]);
    expect(fetched).toHaveLength(1);
  });

  it("stops after three companies in a row that cannot be reached", async () => {
    const { deps } = rig({ "nseindia": () => { throw new SourceUnreachableError("timed out"); } });
    const r = await ingestCompanies(["A", "B", "C", "D", "E"].map((symbol) => ({ symbol, isin: "" })), deps, { quarters: 4 });
    expect(r.status).toBe("stopped");
    expect(r.stopReason).toMatch(/no answer for 3 companies.*timed out/);
    expect(r.notAttempted).toEqual(["D", "E"]);
  });

  it("a one-company run that cannot reach the exchange does not pass", async () => {
    const { deps } = rig({ "nseindia": () => { throw new SourceUnreachableError("timed out"); } });
    expect((await ingestCompanies(JSW, deps, { quarters: 4 })).status).toBe("stopped");
  });

  it("a store failure is an error for that company, not a silent skip", async () => {
    const { deps } = rig();
    deps.store.saveFiling = async () => { throw new Error("insert failed"); };
    const r = await ingestCompanies(JSW, deps, { quarters: 4 });
    expect(r.status).toBe("partial");
    expect(r.companies[0].errors.join()).toContain("insert failed");
    expect(r.companies[0].transcripts.found).toEqual([]);
  });

  it("one company's bad payload does not stop the next", async () => {
    const { deps } = rig({ "corporate-announcements?index=equities&symbol=ABC": () => json({ data: "error" }) });
    const r = await ingestCompanies([{ symbol: "ABC", isin: "INE000A00000" }, ...JSW], deps, { quarters: 4 });
    expect(r.status).toBe("partial");
    expect(r.companies.map((c) => [c.symbol, c.errors.length > 0])).toEqual([["ABC", true], ["JSWSTEEL", false]]);
  });
});

it("the universe is 50 distinct companies with a source and a date", () => {
  expect(universe.companies).toHaveLength(50);
  expect(new Set(universe.companies.map((c) => c.isin)).size).toBe(50);
  expect(universe.retrievedOn).toBe("2026-12-23");
  expect(universe.source).toContain("niftyindices.com");
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildEvidenceRecord, observationStatus } from "@/lib/stockDetail/evidence";

// Task evidence-drawer-state (founder audit Pass 2, 2026-12-31) — the
// /stock/LUPIN Evidence Drawer had three contradictions, each pinned here:
//
//   1. STALE heading vs "delayed" Freshness field — `range.low_52w` /
//      `range.high_52w` carried a STALE badge while the record's own
//      freshness dimension still read "delayed". A STALE verdict IS a
//      cached observation past its expiry (that is how observationStatus
//      derives it), so the record must say "cached" — the badge and the
//      field it stands for cannot disagree.
//   2. Static `age at fetch` — the drawer measured observation age against
//      the bundle's fetch time, so a page left open for an hour showed an
//      age that had itself gone stale. The age is now measured against the
//      moment the drawer was OPENED (`openedAt`, stamped by the one
//      `openDrawer` opener), and the label says so.
//   3. Missing instrument_id — the Quote & 52-week drawer opened without
//      the identity record; it now carries `identity: identityView`.
//
// Fail-first evidence: docs/evidence/round-evidence-drawer-state/ (RED on
// the pre-fix source, GREEN with these edits).

const NOW = Date.UTC(2026, 11, 30, 5, 30); // Wed 2026-12-30 11:00 IST — inside the NSE session
const base = { symbol: "LUPIN", metric_id: "range.low_52w", value: 1_902.1, unit: "INR", nowMs: NOW };

const VIEW = "components/stockDetail/StockDetailWorkspaceView.tsx";
const SHELL = readFileSync(join(process.cwd(), VIEW), "utf8");

describe("evidence drawer — the record's freshness dimension agrees with its badge", () => {
  it("a STALE observation carries freshness \"cached\", never \"delayed\"", () => {
    // Yesterday's close, a minute before this session's open, and a week-old
    // observation — every one the registry resolves to STALE.
    const staleObservations = [
      Date.UTC(2026, 11, 29, 10, 0), // Tue 2026-12-29 15:30 IST close
      Date.UTC(2026, 11, 30, 3, 44, 59), // a minute before Wed 09:15 IST open
      Date.UTC(2026, 11, 23, 10, 0), // the previous Wednesday's close
    ];
    for (const observedAtMs of staleObservations) {
      expect(observationStatus(observedAtMs, NOW)).toBe("STALE");
      const record = buildEvidenceRecord({ ...base, observedAtMs });
      expect(record.status).toBe("STALE");
      expect(record.freshness).toBe("cached"); // the Pass-2 contradiction: was "delayed"
    }
  });

  it("inside the latest session the badge is DELAYED and the dimension stays \"delayed\"", () => {
    const observedAtMs = NOW - 300_000;
    const record = buildEvidenceRecord({ ...base, observedAtMs });
    expect(record.status).toBe("DELAYED");
    expect(record.freshness).toBe("delayed");
  });

  it("no observation time → UNAVAILABLE with the empty-string sentinel (unchanged contract)", () => {
    const record = buildEvidenceRecord({ ...base, observedAtMs: null });
    expect(record.status).toBe("UNAVAILABLE");
    expect(record.observationAge).toBe("");
    expect(record.freshness).toBe("delayed"); // the registry dimension is still a Yahoo delayed transport
  });
});

describe("evidence drawer — the age is measured at drawer OPEN, labelled honestly", () => {
  it("the drawer stamps and shows `age at open` (the static `age at fetch` wording is gone)", () => {
    expect(SHELL).toContain("age at open");
    expect(SHELL).not.toContain("age at fetch");
  });

  it("every drawer opens through the one `openDrawer` opener that stamps `openedAt`", () => {
    // The stamp lives in the wrapper, not scattered across call sites.
    expect(SHELL).toMatch(/const openDrawer = \(state: Omit<DrawerState, "openedAt">\) => setDrawer\(\{ \.\.\.state, openedAt: Date\.now\(\) \}\);/);
    // Exactly one object-literal setDrawer — the wrapper itself. Closes are setDrawer(null).
    const directOpens = SHELL.match(/setDrawer\(\{/g) ?? [];
    expect(directOpens.length).toBe(1);
    // The DrawerState carries the stamp.
    expect(SHELL).toMatch(/openedAt: number;/);
    // Enough call sites were converted that the wrapper is the real path.
    expect((SHELL.match(/openDrawer\(/g) ?? []).length).toBeGreaterThanOrEqual(6);
  });

  it("the record row computes the age against `drawer.openedAt`", () => {
    expect(SHELL).toMatch(/age at open \$\{fmtAgeBetween\(Date\.parse\(r\.observationAge\), drawer\.openedAt\)\}/);
  });
});

describe("evidence drawer — the Quote & 52-week drawer carries the identity record", () => {
  it("the quote/range drawer passes `identity: identityView` (instrument_id included)", () => {
    const quoteDrawer = SHELL.match(/openDrawer\(\{ title: "Quote & 52-week range evidence"[\s\S]*?\}\)/);
    expect(quoteDrawer).not.toBeNull();
    expect(quoteDrawer?.[0]).toContain("identity: identityView");
  });

  it("the identity view falls back to the bundle's instrument_id", () => {
    expect(SHELL).toMatch(/bundle\?\.instrument\.instrument_id/);
  });
});

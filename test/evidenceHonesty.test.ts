/**
 * Evidence honesty (owner order 2026-12-31, token `evidence-honesty`): the
 * state and value type of every page-level evidence row on /stock/[symbol]
 * come from the ACTUAL data quality and feed status — seed shows as seed, a
 * failed feed as unavailable — never from a word typed into the component.
 * Before this, ResearchEvidence hard-coded `state: "CACHED"` for fundamentals
 * and `"DELAYED"` for the quarterly/shareholding rows whatever the record or
 * the feed, and the peer table rendered seed P/E and ROE as plain numbers.
 *
 * Fail-first (C5): written before components/stock/detail/evidenceState.ts
 * existed (RED on the missing import). Covers the three cases the order names:
 * DIXON (seed record), RELIANCE (delayed record over a live overlay) and a
 * dead feed.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { resolveStockMetrics } from '@/lib/scoring';
import type { FullFundamentals, FundamentalsProvenance } from '@/lib/liveFundamentals';
import { fundamentalsLiveness } from '@/lib/liveFundamentals';
import {
  feedEvidence,
  fieldEvidence,
  metricFaceFromQuality,
  metricGroupEvidence,
  peerFace,
  fieldSummary,
  latestCapture,
  peerRatioProvenance,
  verdictEvidence,
  type FeedStatus,
} from '@/components/stock/detail/evidenceState';

const read = (p: string) => readFileSync(p, 'utf8');

function liveFundamentals(symbol: string, lastUpdated: string): FullFundamentals {
  return {
    symbol, pe: 22.5, eps: 100, marketCap: 1_600_000, roe: 18, roce: 21,
    bookValue: 990, dividendYield: 0.4, faceValue: 10, debtToEquity: 0.45,
    opm: 24, revCagr3y: 14, epsCagr: 16, promoterHolding: 50.3, fcf: 30000,
    roa: 10, lastUpdated, source: 'screener',
  };
}

describe('evidence honesty — DIXON (seed record)', () => {
  const resolved = resolveStockMetrics('DIXON');

  it('a seed field is SIMULATED / simulated with the seed record as provenance — never CACHED or DELAYED', () => {
    expect(resolved).not.toBeNull();
    for (const key of ['pe', 'roe', 'de']) {
      expect(resolved!.fields[key]?.source, `${key} is a seed field on DIXON`).toBe('seed');
      expect(fieldEvidence(resolved!.fields[key], resolved!)).toMatchObject({ state: 'SIMULATED', valueType: 'simulated', provenance: 'seed record (illustrative — not an observation)' });
    }
    // P/B is always "derived" in the engine; derived from the seed price / seed book value it is still seed
    expect(resolved!.fields.pb?.source).toBe('derived');
    expect(resolved!.pbPriceBasis).toBe('seed');
    expect(fieldEvidence(resolved!.fields.pb, resolved!)).toMatchObject({ state: 'SIMULATED', valueType: 'simulated', provenance: 'seed record (illustrative — not an observation)' });
    // a derived field without its operands claims nothing
    expect(fieldEvidence({ value: 2, source: 'derived', asOf: null })).toMatchObject({ state: 'UNAVAILABLE', valueType: 'unavailable' });
  });

  it('the fundamentals group reads as seed for a seed record', () => {
    expect(metricGroupEvidence(resolved!)).toMatchObject({ state: 'SIMULATED', valueType: 'simulated' });
    expect(metricGroupEvidence(resolved!).provenance).toMatch(/seed record/);
  });

  it('no verdict is produced for a seed record and the verdict evidence says so (seed inputs, not "derived")', () => {
    const v = verdictEvidence('seed', false);
    expect(v).toEqual({ state: 'UNAVAILABLE', valueType: 'simulated', provenance: 'seed record (illustrative — not an observation)', limitations: expect.stringContaining('seed') });
    expect(v.valueType).not.toBe('unavailable'); // the INPUTS are seed — that is the honest reason, stated as such
  });
});

describe('evidence honesty — RELIANCE (delayed record over a live overlay)', () => {
  const resolved = resolveStockMetrics('RELIANCE', { ...liveFundamentals('RELIANCE', '2026-09-30T10:00:00.000Z'), isLive: true });

  it('a live field with a capture time is DELAYED / observed and names the vendor, not the seed record', () => {
    expect(resolved).not.toBeNull();
    expect(resolved!.fields.pe?.source).toBe('live');
    expect(resolved!.fields.pe?.asOf).toBe('2026-09-30T10:00:00.000Z');
    expect(fieldEvidence(resolved!.fields.pe, resolved!)).toMatchObject({ state: 'DELAYED', valueType: 'observed' });
    expect(fieldEvidence(resolved!.fields.pe, resolved!).provenance).not.toMatch(/seed/);
  });

  it('a live field with no vendor timestamp (the real Screener shape) is DELAYED / observed — an undated observation is never live and never unavailable', () => {
    const undated = resolveStockMetrics('RELIANCE', { ...liveFundamentals('RELIANCE', '2026-09-30T10:00:00.000Z'), lastUpdated: null, isLive: true })!;
    expect(undated.fields.pe?.source).toBe('live');
    expect(undated.fields.pe?.asOf).toBeNull();
    expect(fieldEvidence(undated.fields.pe, undated)).toMatchObject({ state: 'DELAYED', valueType: 'observed' });
    expect(fieldEvidence(undated.fields.pe, undated).provenance).toMatch(/no publication timestamp/);
    expect(metricGroupEvidence(undated).state).toBe('DELAYED');
    expect(latestCapture(undated)).toBeNull(); // the Observation column shows — ; no time is invented
  });

  it('the group follows its fields: live when every field is live, seed when any field falls back to seed', () => {
    expect(metricGroupEvidence(resolved!).state).not.toBe('SIMULATED');
    // one seed field among live ones is disclosed, not averaged away
    expect(metricGroupEvidence({ ...resolved!, fields: { ...resolved!.fields, roe: { value: 1, source: 'seed', asOf: null } } }).state).toBe('SIMULATED');
    // on the live overlay P/B's price operand is still the seed registry price: named in the group's limitations, it does not demote the observed inputs
    expect(resolved!.fields.pb?.source).toBe('derived');
    expect(fieldEvidence(resolved!.fields.pb, resolved!).state).toBe('SIMULATED');
    expect(metricGroupEvidence(resolved!).limitations).toMatch(/P\/B on this page is derived from the seed registry price/);
    expect(fieldSummary(resolved!)).toBe('P/E observed · P/B seed-derived · ROE observed · D/E observed');
  });

  it('a verdict over a delayed record is reported with the record\'s quality, never as seed or unavailable', () => {
    expect(verdictEvidence('delayed', true)).toMatchObject({ state: 'DELAYED', valueType: 'observed' });
    expect(verdictEvidence('live', true).state).not.toBe('UNAVAILABLE');
  });
});

describe('evidence honesty — a dead feed', () => {
  it('an unavailable feed is UNAVAILABLE / unavailable with its reason — never DELAYED', () => {
    expect(feedEvidence('unavailable', 'live source unreachable')).toEqual({
      state: 'UNAVAILABLE', valueType: 'unavailable', provenance: '—', limitations: 'Feed unavailable: live source unreachable. Nothing is shown in its place.',
    });
  });

  it('a feed whose status is not yet known is unavailable too (nothing is claimed before the feed answers)', () => {
    expect(feedEvidence('unknown')).toMatchObject({ state: 'UNAVAILABLE', valueType: 'unavailable' });
  });

  it('a live feed is DELAYED / observed and names Screener.in', () => {
    expect(feedEvidence('live')).toEqual({ state: 'DELAYED', valueType: 'observed', provenance: 'Screener.in (live feed)', limitations: 'Periodic company filings as served by the live feed; delayed by publication.' });
  });

  it('the status itself comes from the shared liveness classifier, not from "source !== static"', () => {
    expect(fundamentalsLiveness(null)).toBe('no-payload');
    expect(fundamentalsLiveness({ source: 'static' })).toBe('seed');
    expect(fundamentalsLiveness({ source: 'screener' })).toBe('live');
    const statusFor = (f: FundamentalsProvenance | null | undefined): FeedStatus => (f ? (fundamentalsLiveness(f) === 'live' ? 'live' : 'unavailable') : 'unavailable');
    expect(statusFor({ ...liveFundamentals('X', '2026-09-30T10:00:00.000Z'), source: 'static', seedStatus: 'placeholder' })).toBe('unavailable');
  });
});

describe('evidence honesty — peer table P/E and ROE', () => {
  it('a ratio that falls back to the record is seed; a live bulk value wins; a seed-shaped bulk envelope is still seed', () => {
    expect(peerRatioProvenance(null, 28)).toBe('seed');
    expect(peerRatioProvenance(undefined, 28)).toBe('seed');
    expect(peerRatioProvenance({ ...liveFundamentals('X', '2026-09-30T10:00:00.000Z'), source: 'static' }, 28)).toBe('seed');
    expect(peerRatioProvenance({ ...liveFundamentals('X', '2026-09-30T10:00:00.000Z'), source: 'screener' }, 28)).toBe('live');
    // no record value and no live value: nothing to label
    expect(peerRatioProvenance(null, null)).toBe('missing');
  });

  it('PeerComparison labels every seed P/E and ROE cell and lets a live bulk value win for peers as it already did for the page\'s own row', () => {
    const c = read('components/stock/PeerComparison.tsx');
    expect(c).toMatch(/peerRatioProvenance\(/);
    expect(c).toMatch(/data-provenance=\{provenance\}/);
    expect(c).toMatch(/data-sd-seed-label/);
    expect(c).not.toMatch(/pe: bulkFund\[stock\.symbol\]\?\.pe \?\? \(stock\.pe/); // the unlabelled seed fallback is gone
  });
});

describe('evidence honesty — the page-level evidence rows are derived, not typed', () => {
  it('ResearchEvidence derives every row\'s state and value type from the record, the overlay fields and the feed status', () => {
    const r = read('components/stock/detail/ResearchEvidence.tsx');
    for (const fn of ['metricGroupEvidence(', 'verdictEvidence(', 'feedEvidence(']) expect(r, `ResearchEvidence does not use ${fn}`).toContain(fn);
    // no typed provenance words remain in the row definitions
    expect(r).not.toMatch(/state: "(CACHED|DELAYED|UNAVAILABLE|LIVE|SIMULATED)"/);
    expect(r).not.toMatch(/valueType: "(Derived|Observed|unavailable)"/);
  });

  it('the Evidence & Filings index states what the server knows and fetches what it does not (quarterly, shareholding) instead of hedging', () => {
    const index = read('components/stock/detail/EvidenceSection.tsx');
    expect(index).not.toContain('Live, or an explicit unavailable notice');
    expect(index).toContain('<FeedState');
    expect(index).toContain('metricFaceFromQuality(dataQuality)');
    expect(index).toContain('verdictEvidence(dataQuality, allowed)');
    // ONE owner of "what did the feed answer", classified by the shared liveness rule
    expect(read('components/stock/detail/feedStatus.ts')).toMatch(/fundamentalsLiveness\(/);
    expect(read('components/stock/detail/feedStatus.ts')).not.toMatch(/source\s*!==\s*["']static["']/);
    expect(read('components/stock/detail/FeedState.tsx')).toContain('fetchFeedStatus(');
  });

  it('the server-side fundamentals face follows the record quality: seed is seed, delayed is observed, unknown is unavailable', () => {
    expect(metricFaceFromQuality('seed')).toMatchObject({ state: 'SIMULATED', valueType: 'simulated' });
    expect(metricFaceFromQuality('delayed')).toMatchObject({ state: 'DELAYED', valueType: 'observed' });
    expect(metricFaceFromQuality('live').state).toBe('LIVE');
    expect(metricFaceFromQuality('missing')).toMatchObject({ state: 'UNAVAILABLE', valueType: 'unavailable' });
    expect(metricFaceFromQuality('something-else')).toMatchObject({ state: 'UNAVAILABLE', valueType: 'unavailable' });
  });

  it('the peers group is seed when any table cell fell back to the seed record, live otherwise, unavailable when nothing resolved', () => {
    expect(peerFace({ live: 4, seed: 2, missing: 0 })).toMatchObject({ state: 'SIMULATED', valueType: 'simulated' });
    expect(peerFace({ live: 4, seed: 2, missing: 0 }).provenance).toMatch(/seed record/);
    expect(peerFace({ live: 6, seed: 0, missing: 0 })).toMatchObject({ state: 'DELAYED', valueType: 'observed' });
    expect(peerFace({ live: 0, seed: 0, missing: 6 })).toMatchObject({ state: 'UNAVAILABLE', valueType: 'unavailable' });
    expect(peerFace({ live: 0, seed: 0, missing: 0 })).toMatchObject({ state: 'UNAVAILABLE', valueType: 'unavailable' });
  });

  it('the order\'s boundaries hold: the page and the chart workspace are untouched, and the Financials / Shareholding feeds stay', () => {
    const index = read('components/stock/detail/EvidenceSection.tsx');
    for (const id of ['financials', 'shareholding']) expect(index).toMatch(new RegExp(`evidence: "${id}"`));
    expect(read('components/stock/detail/stockDetailSections.ts')).toContain('title: "Financials"');
    expect(read('components/stock/detail/stockDetailSections.ts')).toContain('title: "Shareholding"');
    expect(read('components/stock/StockPageClient.tsx')).toContain('<QuarterlyChart symbol={stock.symbol} />');
    expect(read('components/stock/StockPageClient.tsx')).toContain('<ShareholdingChart symbol={stock.symbol} />');
  });
});

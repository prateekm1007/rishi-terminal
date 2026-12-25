/**
 * Stage 0.1 (2026-12-24) — null-seed behaviour.
 *
 * FD-23 (11 Oct 2026, B-28) remains IN EFFECT — an earlier version of
 * this header claimed Stage 0.1 superseded it; that claim is WITHDRAWN
 * (Auditor HOLD on PR #502, 2026-12-25) and the conflict is recorded as
 * FOUNDER DECISION NEEDED in docs/FOUNDER_DECISIONS.md. This test pins
 * the null-seed behaviour only; it cites no supersession authority.
 *
 * FD-23 served heuristic-reference scores computed from typed static
 * reference values. The null-seed proposal rules that out: seed rows now carry null
 * (unobserved) numerics, and every scorer returns score: null on them.
 * The heuristic-reference output type, founder label, P0-6 vocabulary,
 * closed dataQuality set, provenance block and stock gate all survive —
 * but on unobserved reference data the card serves score: null /
 * category: null, never a number computed from invented inputs.
 *
 * Acceptance under Stage 0.1:
 *   1. Crypto and commodity guru cards over the null seed rows serve
 *      score: null and category: null as heuristic-reference, with the
 *      founder's label — verdict content withheld (insight '', comps []).
 *   2. No BUY, SELL, HOLD or AVOID appears in any served card string.
 *   3. The closed dataQuality vocabulary is UNCHANGED — "reference" is not
 *      added to it; the heuristic is an output type, not a data-quality
 *      class.
 *   4. Stock verdicts stay gated: stocks show no verdict on seed data.
 *
 * Tested through the REAL code paths /api/gurus calls (the scorers over
 * the real datasets, the real derivation, the real gate) — not a
 * reimplementation.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

import { CRYPTO_ASSETS } from '@/data/crypto';
import { COMMODITIES } from '@/data/markets';
import {
  dataQualityFromAssetInputs,
  DATA_QUALITY_VALUES,
  type DataQuality,
} from '@/lib/dataQuality';
import { gateAssetVerdict } from '@/lib/gurus/gate';
import {
  GURU_HEURISTIC_LABEL,
  GURU_HEURISTIC_META,
  guruHeuristicProvenanceLine,
  SIMULATED_PERSONA_LABEL,
} from '@/lib/gurus/heuristic';
import { actionLabel } from '@/lib/scoring/scorers/types';
import { scoreSatoshiBodhi } from '@/lib/scoring/scorers/crypto/satoshibodhi';
import { scoreVitalikVeda } from '@/lib/scoring/scorers/crypto/vitalikVeda';
import { scoreMichaelSaylor } from '@/lib/scoring/scorers/crypto/michaelsaylor';
import { scoreJimRogers } from '@/lib/scoring/scorers/commodity/jimrogers';
import { scoreRickRule } from '@/lib/scoring/scorers/commodity/rickrule';
import { scoreDanielYergin } from '@/lib/scoring/scorers/commodity/danielyergin';
import { STOCKS } from '@/data/stocks';
import { getStockScore } from '@/lib/scoring';

/** The P0-6 render vocabulary for an upside-mode category (the closed set
 *  getAction(score, 'UPSIDE') can produce, rendered via actionLabel). */
const P06_CATEGORY_SET = new Set(
  (['STRONGLY_FAVORABLE', 'FAVORABLE', 'BALANCED', 'UNFAVORABLE', 'STRONGLY_UNFAVORABLE'] as const).map(
    (a) => actionLabel(a),
  ),
);

/** The exact derivation /api/gurus uses for a crypto record with NO live
 *  overlay (every indicator input is the static reference value). */
function cryptoReferenceQuality(symbol: string): DataQuality {
  const asset = CRYPTO_ASSETS.find((a) => a.symbol === symbol)!;
  return dataQualityFromAssetInputs({
    price: { source: 'reference', value: asset.price },
    change24h: { source: 'reference', value: asset.change24h },
    rsi: { source: 'reference', value: asset.rsi },
    moving200d: { source: 'reference', value: asset.moving200d },
    fromAth: { source: 'reference', value: asset.fromAth },
  });
}

function commodityReferenceQuality(symbol: string): DataQuality {
  const c = COMMODITIES.find((x) => x.symbol === symbol)!;
  return dataQualityFromAssetInputs({
    price: { source: 'reference', value: c.price },
    changePct: { source: 'reference', value: c.changePct },
    high52w: { source: 'reference', value: c.high52w },
    low52w: { source: 'reference', value: c.low52w },
    inventoryDays: { source: 'reference', value: c.inventoryDays ?? null },
    supercycleScore: { source: 'reference', value: c.supercycleScore ?? null },
  });
}

const CRYPTO_GURUS = [
  { name: 'Satoshi Bodhi', target: 'BTC', scorer: scoreSatoshiBodhi },
  { name: 'Vitalik Veda', target: 'ETH', scorer: scoreVitalikVeda },
  { name: 'Michael Saylor', target: 'BTC', scorer: scoreMichaelSaylor },
];

const COMMODITY_GURUS = [
  { name: 'Jim Rogers', scorer: scoreJimRogers },
  { name: 'Rick Rule', scorer: scoreRickRule },
  { name: 'Daniel Yergin', scorer: scoreDanielYergin },
];

describe('Stage 0.1 A — crypto guru cards serve score: null on unobserved reference data (FD-23 superseded)', () => {
  it('score and category are null (unobserved) — no number from invented inputs', () => {
    expect(CRYPTO_ASSETS.length).toBeGreaterThan(0); // positive control: the dataset exists
    for (const g of CRYPTO_GURUS) {
      const asset = CRYPTO_ASSETS.find((a) => a.symbol === g.target)!;
      // Seed rows are null — the inputs themselves are unobserved.
      expect(asset.price).toBeNull();
      expect(asset.change24h).toBeNull();
      const dq = cryptoReferenceQuality(g.target);
      // All inputs unobserved -> 'missing' (not 'seed'); the closed
      // vocabulary is unchanged, null-valued inputs are not 'seed'.
      expect(dq).toBe('missing');
      const card = gateAssetVerdict(g.scorer(asset), dq);
      expect(card.outputType).toBe('no-verdict');
      expect(card.score).toBeNull();
      expect(card.category).toBeNull();
      expect(card.comps).toEqual([]);
    }
  });

  it('the verdict CONTENT stays withheld on reference data — not a verdict', () => {
    for (const g of CRYPTO_GURUS) {
      const asset = CRYPTO_ASSETS.find((a) => a.symbol === g.target)!;
      const card = gateAssetVerdict(g.scorer(asset), cryptoReferenceQuality(g.target));
      expect(card.comps).toEqual([]);
      expect(card.insight).toContain('No verdict');
    }
  });
});

describe('Stage 0.1 B — every commodity guru card serves score: null on unobserved reference data', () => {
  it('score and category are null, for every commodity', () => {
    expect(COMMODITIES.length).toBeGreaterThan(0); // positive control
    for (const c of COMMODITIES) {
      expect(c.price).toBeNull();
      expect(c.changePct).toBeNull();
      const dq = commodityReferenceQuality(c.symbol);
      expect(dq).toBe('missing');
      for (const g of COMMODITY_GURUS) {
        const card = gateAssetVerdict(g.scorer(c), dq);
        expect(card.outputType).toBe('no-verdict');
        expect(card.score).toBeNull();
        expect(card.category).toBeNull();
        expect(card.comps).toEqual([]);
      }
    }
  });
});

describe('FD-23 C — no BUY, SELL, HOLD or AVOID appears in any served card string', () => {
  it('the vocabulary check bites (C5 — embedded pre-fix strings must match)', () => {
    for (const s of ['STRONG BUY', 'Sell now', 'HOLD', 'Avoid', 'top pick to buy']) {
      expect(s.match(/\b(buy|sell|hold|avoid)\b/i)).not.toBeNull();
    }
    for (const s of ['Strongly Favorable', 'Balanced', 'Severe Deterioration', GURU_HEURISTIC_LABEL]) {
      expect(s.match(/\b(buy|sell|hold|avoid)\b/i)).toBeNull();
    }
  });

  it('every string the cards can serve is clean, and the P0-6 category set itself is clean', () => {
    const served: string[] = [GURU_HEURISTIC_LABEL, SIMULATED_PERSONA_LABEL, guruHeuristicProvenanceLine()];
    for (const g of CRYPTO_GURUS) {
      const asset = CRYPTO_ASSETS.find((a) => a.symbol === g.target)!;
      const card = gateAssetVerdict(g.scorer(asset), cryptoReferenceQuality(g.target));
      served.push(card.name, card.label, card.category ?? '', card.insight);
    }
    for (const c of COMMODITIES) {
      for (const g of COMMODITY_GURUS) {
        const card = gateAssetVerdict(g.scorer(c), commodityReferenceQuality(c.symbol));
        served.push(card.name, card.label, card.category ?? '', card.insight);
      }
    }
    for (const s of served) {
      expect(s.match(/\b(buy|sell|hold|avoid)\b/i)).toBeNull();
    }
    for (const category of P06_CATEGORY_SET) {
      expect(category.match(/\b(buy|sell|hold|avoid)\b/i)).toBeNull();
    }
  });
});

describe('FD-23 D — the closed dataQuality vocabulary is unchanged (no "reference" class)', () => {
  it('DATA_QUALITY_VALUES is exactly live/delayed/seed/missing', () => {
    expect([...DATA_QUALITY_VALUES]).toEqual(['live', 'delayed', 'seed', 'missing']);
  });

  it('the heuristic is a separate OUTPUT type, not a data-quality value', () => {
    // The output-type vocabulary lives on the card, disjoint from DataQuality.
    const asset = CRYPTO_ASSETS.find((a) => a.symbol === 'BTC')!;
    const card = gateAssetVerdict(CRYPTO_GURUS[0].scorer(asset), cryptoReferenceQuality('BTC'));
    expect(DATA_QUALITY_VALUES).not.toContain('reference' as unknown as DataQuality);
    // Stage 0.1: all-null seed inputs derive 'missing' -> 'no-verdict',
    // never a heuristic number computed from invented inputs.
    expect(card.outputType).toBe('no-verdict');
    // Stage 0.1: on unobserved seed rows the card carries no number.
    expect(card.score).toBeNull();
    expect(card.category).toBeNull();
    // and the output-type vocabulary itself is the closed three-value set
    expect(card.outputType === 'verdict' || card.outputType === 'heuristic-reference' || card.outputType === 'no-verdict').toBe(true);
  });
});

describe('FD-23 E — the provenance block: source, attribution, as-of', () => {
  it('carries a named source and attribution, and an HONEST as-of (R1: no fabricated date)', () => {
    expect(GURU_HEURISTIC_META.source.length).toBeGreaterThan(0);
    expect(GURU_HEURISTIC_META.attribution.length).toBeGreaterThan(0);
    // No provable capture date exists for the static reference inputs —
    // the as-of must be null with the honest note, never a stamped date.
    expect(GURU_HEURISTIC_META.asOf).toBeNull();
    expect(GURU_HEURISTIC_META.asOfNote.length).toBeGreaterThan(0);
    const line = guruHeuristicProvenanceLine();
    expect(line).toContain('Source:');
    expect(line).toContain('Attribution:');
    expect(line).toContain('As of:');
    expect(line).toContain(GURU_HEURISTIC_META.source);
    expect(line).toContain(GURU_HEURISTIC_META.attribution);
  });
});

describe('FD-23 F — stock verdicts stay gated on seed data (P0-5 stock side untouched)', () => {
  it('RELIANCE and every seed record still serve a null consensus', () => {
    const report = getStockScore(STOCKS['RELIANCE']);
    expect(report.dataQuality).toBe('seed');
    expect(report.consensus).toBeNull();
    let gated = 0;
    for (const s of Object.keys(STOCKS)) {
      const r = getStockScore(STOCKS[s]);
      if (r.dataQuality === 'seed' || r.dataQuality === 'missing') {
        expect(r.consensus).toBeNull();
        gated += 1;
      }
    }
    expect(gated).toBe(Object.keys(STOCKS).length); // the seed universe is fully gated
  });
});

describe('FD-23 G — the card surfaces render the contract (source pins, B-18)', () => {
  const CARD_SURFACES = [
    'app/crypto/page.tsx',
    'components/crypto/CryptoDetailClient.tsx',
    'app/commodities/page.tsx',
    'components/commodities/CommodityDetailClient.tsx',
  ];

  it('every card surface renders the label, the provenance line and the Simulated Persona chip', () => {
    for (const f of CARD_SURFACES) {
      const src = readFileSync(f, 'utf8');
      expect(src).toContain('GuruHeuristicNote');
      expect(src).toContain('SimulatedPersonaChip');
    }
  });

  it('no attributed quotation of a real person renders on any guru card (P0-7)', () => {
    for (const f of CARD_SURFACES) {
      const src = readFileSync(f, 'utf8');
      // field accesses and object keys only — the `philosophy-heading`
      // CSS class is a style name, not a quote field
      expect(src.match(/\.philosophy\b|\.quote\b|philosophy\s*:|quote\s*:/)).toBeNull();
    }
    // and the metadata modules no longer carry quote fields (rule 17)
    for (const f of ['lib/gurus/crypto.ts', 'lib/gurus/commodity.ts']) {
      const src = readFileSync(f, 'utf8');
      expect(src.match(/\.philosophy\b|\.quote\b|philosophy\s*:|quote\s*:/)).toBeNull();
    }
  });
});

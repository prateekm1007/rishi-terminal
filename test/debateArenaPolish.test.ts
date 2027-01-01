/**
 * Debate-arena cards carry product copy, not repo internals (task
 * debate-arena-polish, 2026-12-31). Live defect: the card footer read
 * `docs/methodology/jhunjhunwala.md — Known failure modes / Sectors where it
 * does not apply` and the card body carried doc-internal rule annotations
 * (`null instead of scoring (T11)`).
 */
import { describe, expect, it } from 'vitest';

import { buildDebateCards, sectionText, stripRuleAnnotations } from '../lib/investors/debateCards';
import type { MdBlock } from '../lib/methodology/markdown';

const DOC_TITLE = 'Rakesh Jhunjhunwala Methodology (Rakesh Jhunjhunwala)';

describe('stripRuleAnnotations', () => {
  it('fail-first: the internal annotations the live page showed are gone; the sentence survives', () => {
    expect(stripRuleAnnotations('missing inputs but a real bank D/E would misread here. · null instead of scoring (T11).'))
      .toBe('missing inputs but a real bank D/E would misread here. · null instead of scoring.');
    expect(stripRuleAnnotations('The gate fails closed (C2) and the label holds (B-25).')).toBe('The gate fails closed and the label holds.');
    expect(stripRuleAnnotations('Per rule 16 the seed row is never shown live (rule 16).')).toBe('Per rule 16 the seed row is never shown live.');
  });

  it('bites: content parentheses are kept — only rule-reference tokens are stripped', () => {
    for (const keep of [
      'Banks (P/CF against operating cash flow is not how the business is read)',
      'the scorer nulls the pillar (not the whole verdict)',
      'since 2026 (two years of coverage)',
      'TCS (INE467B01029)',
      'Banks (D/E is structurally high and is the business — the scorer nulls off)',
    ]) {
      expect(stripRuleAnnotations(keep)).toBe(keep);
    }
    expect(stripRuleAnnotations('plain sentence with no parens')).toBe('plain sentence with no parens');
  });
});

describe('sectionText', () => {
  it('strips the annotations from doc blocks', () => {
    const blocks: MdBlock[] = [
      { type: 'h2', text: 'Known failure modes' },
      { type: 'ul', items: ['Missing inputs but a real bank D/E would misread here (T11).', 'Banks (P/CF against operating cash flow) is not how the business is read.'] },
    ];
    expect(sectionText(blocks, ['Known failure modes'])).toBe(
      'Missing inputs but a real bank D/E would misread here. · Banks (P/CF against operating cash flow) is not how the business is read.',
    );
  });
});

describe('buildDebateCards — the source citation', () => {
  it('the card cites the document title, never the repository file path', () => {
    const cards = buildDebateCards(
      [{ id: 'jhunjhunwala', name: 'Rakesh Jhunjhunwala', fullName: 'Rakesh Jhunjhunwala', philosophy: 'Buy the business, not the stock.' }],
      [{ slug: 'jhunjhunwala', title: DOC_TITLE, blocks: [{ type: 'h2', text: 'Known failure modes' }, { type: 'p', text: 'The band is calibrated to the seed regime (T11).' }] }],
    );
    const card = cards.jhunjhunwala;
    expect(card.blindSpot).toBe('The band is calibrated to the seed regime.');
    expect(card.blindSpotSource).toBe(`${DOC_TITLE} — Known failure modes / Sectors where it does not apply`);
    expect(card.blindSpotSource).not.toContain('docs/');
    expect(card.blindSpotSource).not.toContain('.md');
  });
});

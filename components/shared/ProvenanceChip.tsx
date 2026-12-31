/**
 * ProvenanceChip — the field-level data-state label (audit 2026-10-02 P1).
 *
 * Rule 3: LIVE / REFERENCE / UNAVAILABLE must be materially distinguishable
 * on every market surface. Pages mixing LIVE-where-labelled prices with static reference
 * analytics used one page-level "Live" badge (or none) — this chip labels
 * the actual state of the value it sits next to.
 *
 * Variants:
 *   live        — green, from a live upstream observation
 *   cached      — orange, a replayed earlier observation (status CACHED):
 *                 the value renders, but it is NOT a fresh quote and must
 *                 never be labelled LIVE (Auditor HOLD 2026-12-25, C35
 *                 presentation; lib/pricePresentation owns the states)
 *   reference   — amber, static/reference dataset (illustrative)
 *   unavailable — grey, no data (renders with the value's em dash)
 *   derived     — blue, computed here from the labelled inputs
 */
'use client';

import type { PresentationState } from '../../lib/pricePresentation';

export type ProvenanceState = 'live' | 'cached' | 'stale' | 'delayed' | 'research' | 'reference' | 'unavailable' | 'derived' | 'loading';

const STYLES: Record<ProvenanceState, { bg: string; border: string; color: string; label: string }> = {
  live: { bg: 'rgba(34,197,94,0.10)', border: 'rgba(34,197,94,0.35)', color: '#22C55E', label: 'LIVE' },
  cached: { bg: 'rgba(251,146,60,0.10)', border: 'rgba(251,146,60,0.35)', color: '#FB923C', label: 'CACHED' },
  // IN10YS (2027-01-01): a replay past the one-week cache window — warm
  // amber-gold, visually distinct from the cached orange.
  stale: { bg: 'rgba(240,182,91,0.10)', border: 'rgba(240,182,91,0.35)', color: '#F0B65B', label: 'STALE' },
  delayed: { bg: 'rgba(251,146,60,0.10)', border: 'rgba(251,146,60,0.35)', color: '#FB923C', label: 'DELAYED' },
  research: { bg: 'rgba(251,146,60,0.10)', border: 'rgba(251,146,60,0.35)', color: '#FB923C', label: 'RESEARCH' },
  reference: { bg: 'rgba(212,175,55,0.10)', border: 'rgba(212,175,55,0.35)', color: '#D4AF37', label: 'REFERENCE' },
  unavailable: { bg: 'rgba(100,116,139,0.10)', border: 'rgba(100,116,139,0.35)', color: '#94A3B8', label: 'UNAVAILABLE' },
  derived: { bg: 'rgba(96,165,250,0.10)', border: 'rgba(96,165,250,0.35)', color: '#60A5FA', label: 'DERIVED' },
  // The in-flight fetch state (the bonds-table flash fix): a muted claim of
  // nothing — never a REFERENCE/CACHED word over data not yet on the client.
  loading: { bg: 'rgba(100,116,139,0.10)', border: 'rgba(100,116,139,0.25)', color: '#94A3B8', label: 'LOADING…' },
};

/**
 * Map the shared presentation state (lib/pricePresentation — the ONE
 * owner of LIVE/CACHED/DERIVED/STATIC/UNAVAILABLE separation) onto a
 * chip state. STATIC renders as REFERENCE (the chip's long-standing
 * word for reference data); CACHED stays CACHED — collapsing it into
 * LIVE was the defect this mapper exists to prevent.
 */
export function chipStateForPresentation(state: PresentationState): ProvenanceState {
  switch (state) {
    case 'live': return 'live';
    case 'cached': return 'cached';
    case 'stale': return 'stale';
    case 'delayed': return 'delayed';
    case 'research': return 'research';
    case 'derived': return 'derived';
    case 'static': return 'reference';
    case 'loading': return 'loading';
    default: return 'unavailable';
  }
}

export function ProvenanceChip({ state, label, title }: {
  state: ProvenanceState;
  /** Optional override of the default label text. */
  label?: string;
  /** Optional tooltip explaining the state. */
  title?: string;
}) {
  const s = STYLES[state];
  return (
    <span
      title={title ?? `${s.label}: ${state === 'live'
        ? 'live upstream observation'
        : state === 'cached'
        ? 'cached replay of an earlier observation — not a fresh quote'
        : state === 'stale'
        ? 'an observation past the one-week cache window — old data, age disclosed'
        : state === 'loading'
        ? 'fetching — no claim yet'
        : state === 'reference'
        ? 'static reference dataset — illustrative, not current'
        : state === 'derived'
        ? 'computed here from the labelled inputs'
        : 'no data available'}`}
      style={{
        display: 'inline-block',
        fontSize: 8,
        fontWeight: 700,
        letterSpacing: 1,
        fontFamily: 'monospace',
        color: s.color,
        background: s.bg,
        border: `1px solid ${s.border}`,
        borderRadius: 4,
        padding: '1px 6px',
        marginLeft: 8,
        verticalAlign: 'middle',
        whiteSpace: 'nowrap',
      }}
    >
      {label ?? s.label}
    </span>
  );
}

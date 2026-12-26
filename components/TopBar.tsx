'use client';

import { LanguageSelector } from './LanguageSelector';

// PR-U1 (consultant deep-pass): the Light/Dark toggle is REMOVED. There is
// no light palette in this product — the two "themes" were a dark-blue
// gradient (`theme-blue`) and pure black (`theme-dark`), and the button
// literally labelled the dark-blue theme "Light". Shipping a real light
// mode means reworking every hardcoded dark inline style; until that
// exists the shell offers no theme claim at all. The stored preference is
// ignored/cleared by the layout boot script so nobody is stranded on the
// old black theme with no way back.
export default function TopBar() {
  return (
    <div
      className="shell-topbar"
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        height: 52,
        background: '#0d0d10',
        borderBottom: '1px solid rgba(255,255,255,0.07)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 10,
        padding: '0 20px',
        zIndex: 80,
        fontFamily: 'Inter, sans-serif',
      }}
    >
      {/* Audit 2026-10-02 (P1): the unconditional green "● Live" badge was
          REMOVED — it claimed live data on every page regardless of what the
          page actually renders (several surfaces are static reference data).
          Per-page data states are labelled by <ProvenanceChip>; the shell
          makes no data claim of its own. */}

      {/* Language selector — fixed width, no overflow clipping */}
      <div style={{ width: 168, flexShrink: 0 }}>
        <LanguageSelector />
      </div>

    </div>
  );
}

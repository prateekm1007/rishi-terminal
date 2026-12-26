'use client';

import { useEffect } from 'react';
import { LanguageSelector } from './LanguageSelector';

export default function TopBar() {
  // Bootstrap only (PR-U): apply the persisted theme choice — the toggle
  // itself is removed; this honours previously-saved preferences without
  // offering a 'Light' option that never had a real palette behind it.
  useEffect(() => {
    try {
      const saved = localStorage.getItem('rishi.theme');
      if (saved === 'dark') {
        document.documentElement.classList.add('theme-dark');
        document.body.classList.add('theme-dark');
      }
    } catch {}
  }, []);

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

      <div style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.08)' }} />

      {/* Theme toggle */}
      {/* PR-U (consultant item 1): the Light/Dark toggle is REMOVED —
          'Light' selected theme-blue, a dark navy gradient, so the
          control promised a light mode that does not exist. A real light
          palette is a design-system change; until it ships the UI is
          honestly dark-only (the persisted 'rishi.theme' key is honoured
          harmlessly by the existing body class bootstrap). */}

      <div style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.08)' }} />

      {/* Language selector — fixed width, no overflow clipping */}
      <div style={{ width: 168, flexShrink: 0 }}>
        <LanguageSelector />
      </div>

    </div>
  );
}
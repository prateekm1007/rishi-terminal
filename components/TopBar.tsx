'use client';

import { useState, useEffect } from 'react';
import { LanguageSelector } from './LanguageSelector';

type ThemeVariant = 'blue' | 'dark';

/** Apply a variant to BOTH html and body — the CSS rules key off the pair. */
function applyThemeClass(next: ThemeVariant) {
  const root = document.documentElement;
  const body = document.body;
  root.classList.remove('theme-blue', 'theme-dark');
  body.classList.remove('theme-blue', 'theme-dark');
  root.classList.add('theme-' + next);
  body.classList.add('theme-' + next);
}

export default function TopBar() {
  const [theme, setTheme] = useState<ThemeVariant>('blue');

  // W4.1: a saved preference used to be read into state but never applied
  // to the document, so the choice silently reset on every reload. Apply it.
  useEffect(() => {
    let next: ThemeVariant = 'blue';
    try {
      if (localStorage.getItem('rishi.theme') === 'dark') next = 'dark';
    } catch {}
    applyThemeClass(next);
    setTheme(next);
  }, []);

  const toggleTheme = () => {
    // W4.1 (master brief PR-W4): this control used to read "☀ Light" — but
    // there is no light theme. The two variants are the blue gradient and
    // pure black; choosing "Light" stripped the theme class and left a
    // transparent body with dark cards. It now names the two real variants
    // (Constitution C1: no UI text may claim a state the app does not have).
    const next: ThemeVariant = theme === 'dark' ? 'blue' : 'dark';
    applyThemeClass(next);
    try { localStorage.setItem('rishi.theme', next); } catch {}
    setTheme(next);
  };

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
      <button
        onClick={toggleTheme}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '5px 12px',
          borderRadius: 7,
          border: '1px solid rgba(255,255,255,0.09)',
          background: 'rgba(255,255,255,0.03)',
          color: '#e4e4e7',
          fontSize: 12,
          cursor: 'pointer',
          fontFamily: 'Inter, sans-serif',
          whiteSpace: 'nowrap',
        }}
        onMouseEnter={e => (e.currentTarget.style.borderColor = 'rgba(255,215,0,0.30)')}
        onMouseLeave={e => (e.currentTarget.style.borderColor = 'rgba(255,255,255,0.09)')}
      >
        <span>{theme === 'dark' ? '🔵' : '⚫'}</span>
        <span>{theme === 'dark' ? 'Blue' : 'Black'}</span>
      </button>

      <div style={{ width: 1, height: 18, background: 'rgba(255,255,255,0.08)' }} />

      {/* Language selector — fixed width, no overflow clipping */}
      <div style={{ width: 168, flexShrink: 0 }}>
        <LanguageSelector />
      </div>

    </div>
  );
}
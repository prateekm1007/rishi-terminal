'use client';

import { useState, useEffect } from 'react';
import type { CSSProperties } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';

// Z5: the acceptance modal loads only for first-visit acceptance (the
// footer strip below stays static on every page).
const DisclaimerModal = dynamic(() => import('./DisclaimerModal').then(m => m.DisclaimerModal), { ssr: false });

/** Round-5 audit (finding 9): the footer used to claim "Data from NSE /
 * Yahoo Finance / Screener.in" on EVERY page — including crypto, forex,
 * bonds and commodities, where nothing comes from those sources. The
 * source line is now route-aware: each surface states where its data
 * actually comes from. */
function dataSourceLine(pathname: string): string {
  if (pathname.startsWith('/crypto'))
    return 'Crypto: live quotes from CoinGecko where labelled LIVE; analytics are static reference — illustrative.';
  if (pathname.startsWith('/forex'))
    // P0-8 (round 47): "Verify live rates" read as a live claim; the forex
    // surface serves static reference data with live pairs where labelled.
    return 'Forex: static reference dataset — illustrative, not current. Verify current rates with your broker before acting.';
  if (pathname.startsWith('/bonds'))
    return 'Bond yields: static reference dataset — live only where a LIVE label is shown.';
  if (pathname.startsWith('/commodities'))
    return 'Commodities: static reference dataset — illustrative, not current.';
  if (pathname.startsWith('/fno'))
    return 'F&O: strategy definitions are educational reference; analytics require licensed NSE derivatives data (not available yet).';
  if (pathname.startsWith('/pulse'))
    return 'Macro indicators: static reference — as-of dates shown per row; live FX where labelled.';
  // G4 (founder round 23): Screener.in is removed from the public source
  // line (the provider registry marks it RESEARCH_ONLY and price routing
  // is structurally barred from it), and the NSE/Yahoo path is described
  // by its actual behavior: unofficial endpoints, delayed quotes.
  return 'Equity data: unofficial, delayed quotes from NSE India / Yahoo Finance endpoints where labelled LIVE; fundamentals seeded illustratively where marked.';
}

/**
 * Persistent footer strip colors. Exported because the pair is contractually
 * WCAG-AA (>= 4.5:1) — audit retest 2026-10-02 finding C.2 caught the old
 * #475569-on-#070B14 pair at 2.59:1 — and test/footer.contrast.test.ts
 * locks the exact values that render. Change these two together.
 */
export const FOOTER_STRIP_COLORS = {
  background: '#070B14',
  // Audit retest 2026-10-02 (C.2): was #475569 (2.59:1 on this background —
  // the only a11y failure common to every route). #94A3B8 (Tailwind
  // slate-400) restores WCAG AA at 7.68:1 for the 10px fine print.
  text: '#94A3B8',
} as const;

/** The footer's policy links share the disclaimer button's styling. */
const FOOTER_LINK: CSSProperties = {
  color: '#D4AF37',
  fontSize: '10px',
  fontFamily: 'monospace',
  textDecoration: 'underline',
  whiteSpace: 'nowrap',
};

export function LegalDisclaimer() {
  const [showModal, setShowModal] = useState(false);
  const pathname = usePathname() || '/';
  const sourceLine = dataSourceLine(pathname);

  useEffect(() => {
    try {
      const accepted = localStorage.getItem('rishi_disclaimer_v2');
      if (!accepted) {
        setShowModal(true);
      }
    } catch {
      // localStorage unavailable - show modal
      setShowModal(true);
    }
  }, []);

  const handleAccept = () => {
    try {
      localStorage.setItem('rishi_disclaimer_v2', 'accepted');
    } catch {}
    setShowModal(false);
  };

  return (
    <>
      {/* ── First-visit acceptance modal ── */}
      {showModal && <DisclaimerModal onAccept={handleAccept} sourceLine={sourceLine} />}



      {/* ── Persistent footer strip on every page ──
          W4.2: this was a plain <div>, so the site had no landmark footer and
          no navigable route to the policies it cites. It is a real <footer>
          with links to Terms, Privacy and the full disclaimer. */}
      <footer style={{
        borderTop: '1px solid rgba(212,175,55,0.2)',
        background: FOOTER_STRIP_COLORS.background,
        padding: '8px 24px',
        textAlign: 'center',
        fontSize: '10px',
        color: FOOTER_STRIP_COLORS.text,
        lineHeight: 1.5,
        fontFamily: 'monospace',
      }}>
        <span style={{ color: '#D4AF37', fontWeight: 700 }}>⚠️ NOT INVESTMENT ADVICE</span>
        {' · '}
        Educational research tool only. {sourceLine}
        {' · '}
        Past performance ≠ future results.
        {' · '}
        Consult a SEBI-registered advisor before investing.
        {' · '}
        <a href="/terms" style={FOOTER_LINK}>Terms</a>
        {' · '}
        <a href="/privacy" style={FOOTER_LINK}>Privacy</a>
        {' · '}
        <button
          onClick={() => setShowModal(true)}
          style={{
            background: 'none',
            border: 'none',
            color: '#D4AF37',
            fontSize: '10px',
            fontFamily: 'monospace',
            cursor: 'pointer',
            padding: 0,
            textDecoration: 'underline',
          }}
        >
          Full Disclaimer
        </button>
      </footer>
    </>
  );
}
'use client';

import { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { priceScoresPublic } from '@/lib/licensing'; // PR-U: licence state derives from the register, never copy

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
    // Full-tab audit 2026-12-27: the CoinGecko transport was deleted in
    // #569; crypto quotes are stored CoinMarketCap observations labelled
    // LIVE or CACHED per freshness (per-row chip). The previous line
    // claimed live CoinGecko quotes the product no longer serves.
    return 'Crypto: CoinMarketCap quotes where labelled LIVE or CACHED (the per-row chip states freshness); analytics are static reference — illustrative.';
  if (pathname.startsWith('/forex'))
    // P0-8 (round 47): "Verify live rates" read as a live claim.
    // Full-tab audit 2026-12-27: the surface now serves labelled
    // observations (LIVE/CACHED chips per row) alongside reference rows,
    // so the blanket "static dataset" line contradicted its own chips.
    return 'Forex: quotes labelled LIVE or CACHED where observed; rows labelled REFERENCE are a static dataset — illustrative, not current. Verify current rates with your broker before acting.';
  if (pathname.startsWith('/bonds'))
    // Full-tab audit 2026-12-27: yields are stored FRED observations
    // labelled LIVE/CACHED per row; static reference yields render with
    // the REFERENCE chip where no live observation exists.
    return 'Bond yields: market observations labelled LIVE or CACHED where observed; static reference yields shown where no live observation exists.';
  if (pathname.startsWith('/commodities'))
    return 'Commodities: quotes labelled LIVE or CACHED where observed; rows labelled REFERENCE are a static dataset — illustrative, not current.';
  if (pathname.startsWith('/fno'))
    return 'F&O: strategy definitions are educational reference; analytics require licensed NSE derivatives data (not available yet).';
  if (pathname.startsWith('/pulse'))
    return 'Macro indicators: reference series — as-of dates shown per row; FX and World Bank figures labelled where shown.';
  // G4 (founder round 23): Screener.in is removed from the public source
  // line (the provider registry marks it RESEARCH_ONLY and price routing
  // is structurally barred from it). PR-U: the NSE line derives from the
  // licence register (lib/licensing.ts) — the NSE quote API is licensed
  // (letter NSE/MD/DATA/PERM/2026/0847). Founder order 2026-12-29: the
  // public line speaks the professional class vocabulary — the licensed
  // exchange feed plus global market data feeds — never scraped-source
  // caveats. Never assert licence state from copy alone.
  return priceScoresPublic()
    ? 'Equity data: NSE India quote API under licence (Source: NSE), complemented by global market data feeds and licensed provider endpoints where labelled; fundamentals sourced from live data feeds where marked.'
    : 'Equity data: global market data feeds with exchange-licensed sources where available; fundamentals sourced from live data feeds where marked.';
}

/**
 * Persistent footer strip colors. Exported because the pair is contractually
 * WCAG-AA (>= 4.5:1) — audit retest 2026-10-02 finding C.2 caught the old
 * #475569-on-#070B14 pair at 2.59:1 — and test/footer.contrast.test.ts
 * locks the exact values that render. Change these two together.
 */
export const FOOTER_STRIP_COLORS = {
  // V3 light default: dark slate on the elevated canvas clears 4.5:1.
  // The previous #94A3B8-on-#070B14 pair was AA on the dark-only UI and
  // fails once --text-secondary remaps to a dark slate.
  background: '#F8FAFC',
  text: '#334155',
} as const;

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



      {/* ── Persistent footer strip on every page ── */}
      <div style={{
        borderTop: '1px solid rgba(212,175,55,0.2)',
        background: FOOTER_STRIP_COLORS.background,
        padding: '8px 24px',
        textAlign: 'center',
        fontSize: '10px',
        color: FOOTER_STRIP_COLORS.text,
        lineHeight: 1.5,
        fontFamily: 'monospace',
      }}>
        <span style={{ color: 'var(--accent)', fontWeight: 700 }}>⚠️ NOT INVESTMENT ADVICE</span>
        {' · '}
        Educational research tool only. {sourceLine}
        {' · '}
        Past performance ≠ future results.
        {' · '}
        Consult a SEBI-registered advisor before investing.
        {' · '}
        <button
          onClick={() => setShowModal(true)}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--accent)',
            fontSize: '10px',
            fontFamily: 'monospace',
            cursor: 'pointer',
            padding: 0,
            textDecoration: 'underline',
          }}
        >
          Full Disclaimer
        </button>
      </div>
    </>
  );
}
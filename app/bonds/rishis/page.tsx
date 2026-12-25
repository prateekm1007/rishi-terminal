import Link from 'next/link';
import { routeMetadata } from "@/lib/seo/routeMetadata";

export const metadata = routeMetadata({
  path: "/bonds/rishis",
  title: "Bond Rishis — unavailable — Rishi Terminal",
  description: "Bond analysis is unavailable until live-sourced bond inputs land.",
});

/**
 * AUDIT P0 (24 Dec 2026): this route previously rendered a copy of the
 * forex personas page under a bonds URL. Bond verdicts read duration,
 * credit and spread from the static registry, so they stay withheld —
 * this page says so instead of showing another asset class's page.
 */
export default function BondRishisPage() {
  return (
    <main style={{ minHeight: '100vh', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      <div style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-primary)', padding: '40px 24px' }}>
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>
          <p style={{ fontSize: 11, fontFamily: 'JetBrains Mono', color: 'var(--text-muted)', marginBottom: 16, letterSpacing: 2 }}>
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>RISHI TERMINAL</Link>
            <span style={{ margin: '0 8px' }}>›</span>
            <Link href="/bonds" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>BONDS</Link>
            <span style={{ margin: '0 8px' }}>›</span>
            <span>RISHIS</span>
          </p>
          <h1 style={{ fontFamily: 'Cinzel, serif', fontSize: 42, color: 'var(--text-primary)', letterSpacing: 2, marginBottom: 8 }}>
            Bond Rishis
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 480 }}>
            Unavailable — bond verdicts need live-sourced yield, duration and spread inputs, which are not wired yet.
          </p>
        </div>
      </div>
      <div style={{ maxWidth: 1400, margin: '0 auto', padding: '32px 24px' }}>
        <div style={{
          padding: 32,
          background: 'var(--bg-card)',
          border: '1px solid var(--border-primary)',
          borderRadius: 12,
          textAlign: 'center',
        }}>
          <h3 style={{ fontSize: 18, fontFamily: 'Cinzel, serif', color: 'var(--text-primary)', marginBottom: 8 }}>
            No verdict — inputs unavailable
          </h3>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 480, margin: '0 auto' }}>
            The static bond registry cannot support a verdict (AUDIT P0). Live bond
            yields, prices and durations return with a licensed feed; until then
            this surface stays unavailable rather than scoring stale reference data.
          </p>
        </div>
      </div>
    </main>
  );
}

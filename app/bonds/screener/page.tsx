import Link from 'next/link';
import { routeMetadata } from "@/lib/seo/routeMetadata";

export const metadata = routeMetadata({
  path: "/bonds/screener",
  title: "Bond Screener — unavailable — Rishi Terminal",
  description: "The bond screener is unavailable until live-sourced bond data lands.",
});

/**
 * AUDIT P0 (24 Dec 2026): this route previously rendered a copy of the
 * forex personas page under a bonds URL. Screening bonds on the static
 * registry's inconsistent coupon/yield/duration figures would rank
 * instruments on numbers that do not agree with each other — so the
 * screener is unavailable until live-sourced bond data lands.
 */
export default function BondScreenerPage() {
  return (
    <main style={{ minHeight: '100vh', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      <div style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-primary)', padding: '40px 24px' }}>
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>
          <p style={{ fontSize: 11, fontFamily: 'JetBrains Mono', color: 'var(--text-muted)', marginBottom: 16, letterSpacing: 2 }}>
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>RISHI TERMINAL</Link>
            <span style={{ margin: '0 8px' }}>›</span>
            <Link href="/bonds" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>BONDS</Link>
            <span style={{ margin: '0 8px' }}>›</span>
            <span>SCREENER</span>
          </p>
          <h1 style={{ fontFamily: 'Cinzel, serif', fontSize: 42, color: 'var(--text-primary)', letterSpacing: 2, marginBottom: 8 }}>
            Bond Screener
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 480 }}>
            Unavailable — screening needs live-sourced bond yields, prices and durations.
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
            Screener unavailable
          </h3>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 480, margin: '0 auto' }}>
            The static registry&apos;s coupon, yield, price and duration figures do not
            agree with each other (AUDIT P0), so ranking bonds on them would mislead.
            The screener returns when a licensed bond feed is wired.
          </p>
        </div>
      </div>
    </main>
  );
}

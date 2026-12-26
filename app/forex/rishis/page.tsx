import Link from 'next/link';
import { routeMetadata } from "@/lib/seo/routeMetadata";
import { MACRO_RISHIS } from "@/lib/forex/macroRishis"; // PR-U4: ONE canonical roster — the scorer roster, shared with USD/INR

export const metadata = routeMetadata({
  path: "/forex/rishis",
  title: "Forex Rishis — Rishi Terminal",
  description: "Currency trading wisdom from legendary macro investors",
});

// PR-U4: the canonical roster (lib/forex/macroRishis). The old local list
// named a fifth Rishi with no scorer and omitted Dalio, contradicting the
// USD/INR cards — both surfaces now read the one roster.
const FOREX_RISHIS = MACRO_RISHIS;

export default function ForexRishisPage() {
  return (
    <main style={{ minHeight: '100vh', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>

      {/* Header */}
      <div style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-primary)', padding: '40px 24px' }}>
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>
          
          <p style={{ fontSize: 11, fontFamily: 'JetBrains Mono', color: 'var(--text-muted)', marginBottom: 16, letterSpacing: 2 }}>
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>RISHI TERMINAL</Link>
            <span style={{ margin: '0 8px' }}>›</span>
            <Link href="/forex" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>FOREX</Link>
            <span style={{ margin: '0 8px' }}>›</span>
            <span>RISHIS</span>
          </p>

          <h1 style={{ fontFamily: 'Cinzel, serif', fontSize: 42, color: 'var(--text-primary)', letterSpacing: 2, marginBottom: 8 }}>
            🗿 Forex Rishis
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 480 }}>
            Currency wisdom from legendary macro investors
          </p>
        </div>
      </div>

      {/* Rishis Grid */}
      <div style={{ maxWidth: 1400, margin: '0 auto', padding: '32px 24px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 24 }}>
          {FOREX_RISHIS.map(rishi => (
            <div
              key={rishi.name}
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-primary)',
                borderRadius: 12,
                padding: 24,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
                <div style={{ 
                  fontSize: 48, 
                  width: 72, 
                  height: 72, 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'center',
                  background: `${rishi.color}20`,
                  borderRadius: 12,
                }}>
                  {rishi.icon}
                </div>
                <div>
                  <h3 style={{ fontSize: 20, fontFamily: 'Cinzel, serif', color: 'var(--text-primary)', marginBottom: 4 }}>
                    {rishi.name}
                  </h3>
                  <div style={{ fontSize: 11, color: rishi.color, fontFamily: 'JetBrains Mono', letterSpacing: 1 }}>
                    {rishi.title}
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 10, fontFamily: 'JetBrains Mono', color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>
                  PHILOSOPHY
                </div>
                <div style={{ fontSize: 14, color: 'var(--text-primary)', fontWeight: 600 }}>
                  {rishi.philosophyLabel}
                </div>
              </div>

              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 10, fontFamily: 'JetBrains Mono', color: 'var(--text-muted)', marginBottom: 6, letterSpacing: 1 }}>
                  EXPERTISE
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                  {rishi.expertise}
                </div>
              </div>

              <div style={{ marginTop: 16, display: 'flex', gap: 8 }}>
                <span style={{ 
                  fontSize: 10, 
                  padding: '4px 10px', 
                  background: `${rishi.color}20`, 
                  color: rishi.color, 
                  borderRadius: 6,
                  fontFamily: 'JetBrains Mono',
                  fontWeight: 600,
                }}>
                  {rishi.origin}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Coming Soon Notice */}
        <div style={{ 
          marginTop: 48, 
          padding: 32, 
          background: 'var(--bg-card)', 
          border: '1px solid var(--border-primary)', 
          borderRadius: 12,
          textAlign: 'center',
        }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🚧</div>
          <h3 style={{ fontSize: 18, fontFamily: 'Cinzel, serif', color: 'var(--text-primary)', marginBottom: 8 }}>
            Forex Rishi Scoring Engine
          </h3>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 480, margin: '0 auto' }}>
            Each perspective is applied on the pair pages (for example USD/INR) as a deterministic heuristic reference over carry, PPP deviation, volatility and momentum — not the canonical Rishi consensus engine, and not these investors&apos; views.
          </p>
        </div>
      </div>

    </main>
  );
}
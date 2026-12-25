import Link from 'next/link';
import { routeMetadata } from "@/lib/seo/routeMetadata";
import { FOREX_PAIRS } from "../../../data/forex";

export const metadata = routeMetadata({
  path: "/forex/pairs",
  title: "Forex Pairs — Rishi Terminal",
  description: "Tracked currency pairs. Rates render live on each pair page; unavailable when no live quote is observed.",
});

/**
 * AUDIT P0 (24 Dec 2026): this route previously rendered a copy of the
 * forex personas page. It now lists the tracked pairs; rates are NOT
 * rendered from the static registry — each pair page shows its live
 * observation or an honest unavailable state.
 */
export default function ForexPairsPage() {
  const pairs = Object.values(FOREX_PAIRS);
  return (
    <main style={{ minHeight: '100vh', background: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
      <div style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-primary)', padding: '40px 24px' }}>
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>
          <p style={{ fontSize: 11, fontFamily: 'JetBrains Mono', color: 'var(--text-muted)', marginBottom: 16, letterSpacing: 2 }}>
            <Link href="/" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>RISHI TERMINAL</Link>
            <span style={{ margin: '0 8px' }}>›</span>
            <Link href="/forex" style={{ color: 'var(--accent-gold)', textDecoration: 'none' }}>FOREX</Link>
            <span style={{ margin: '0 8px' }}>›</span>
            <span>PAIRS</span>
          </p>
          <h1 style={{ fontFamily: 'Cinzel, serif', fontSize: 42, color: 'var(--text-primary)', letterSpacing: 2, marginBottom: 8 }}>
            Forex Pairs
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 480 }}>
            Tracked pairs. Open a pair for its live rate — unavailable when no live quote is observed.
          </p>
        </div>
      </div>
      <div style={{ maxWidth: 1400, margin: '0 auto', padding: '32px 24px' }}>
        <div className="card-sacred" style={{ overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-primary)', background: 'var(--bg-secondary)' }}>
                  {['Pair', 'Name', 'Rate'].map((h, i) => (
                    <th key={h} style={{
                      textAlign: i === 0 ? 'left' : 'right',
                      padding: '14px 24px',
                      fontSize: 9,
                      fontFamily: 'monospace',
                      color: 'var(--text-muted)',
                      letterSpacing: 1,
                      fontWeight: 600,
                    }}>{h.toUpperCase()}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pairs.map(pair => (
                  <tr key={pair.symbol} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '16px 24px' }}>
                      <Link href={`/forex/${pair.symbol}`} style={{ color: 'var(--accent-gold)', textDecoration: 'none', fontWeight: 700 }}>
                        {pair.baseCurrency}/{pair.quoteCurrency}
                      </Link>
                    </td>
                    <td style={{ textAlign: 'right', padding: '16px 24px', color: 'var(--text-secondary)' }}>{pair.name}</td>
                    <td style={{ textAlign: 'right', padding: '16px 24px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>—</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </main>
  );
}

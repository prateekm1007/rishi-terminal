// W4.3 (master brief PR-W4): the product had no not-found page, so Next's
// default 404 rendered dark-on-dark (unreadable text, no way back). This is
// the site's one 404 surface: readable contrast, a way home, and — per
// Constitution C1 — it names what was not found instead of blaming the user.
import Link from 'next/link';

export const metadata = {
  title: 'Page not found | Rishi Terminal',
  description: 'That page does not exist.',
};

export default function NotFound() {
  return (
    <main
      className="page-bg"
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <div
        style={{
          maxWidth: 520,
          width: '100%',
          background: 'rgba(17,24,39,0.95)',
          border: '1px solid rgba(212,175,55,0.25)',
          borderRadius: 16,
          padding: '40px 32px',
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: 11, letterSpacing: 3, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
          404
        </div>
        <h1
          style={{
            fontFamily: 'Cinzel, serif',
            fontSize: 26,
            color: 'var(--accent-gold)',
            margin: '10px 0 12px',
          }}
        >
          Page not found
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7, marginBottom: 8 }}>
          This address does not exist on Rishi Terminal. It may have been renamed, or it was
          never published.
        </p>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.7, marginBottom: 24 }}>
          Methodology documents live at <code style={{ color: 'var(--accent-gold)' }}>/methodology</code>;
          the per-scorer pages are listed there.
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link
            href="/"
            style={{
              padding: '10px 18px',
              borderRadius: 8,
              background: 'rgba(212,175,55,0.15)',
              border: '1px solid rgba(212,175,55,0.4)',
              color: 'var(--accent-gold)',
              fontSize: 13,
              textDecoration: 'none',
              fontWeight: 700,
            }}
          >
            Back to the terminal
          </Link>
          <Link
            href="/methodology"
            style={{
              padding: '10px 18px',
              borderRadius: 8,
              background: 'transparent',
              border: '1px solid rgba(148,163,184,0.35)',
              color: 'var(--text-secondary)',
              fontSize: 13,
              textDecoration: 'none',
            }}
          >
            Methodology
          </Link>
        </div>
      </div>
    </main>
  );
}

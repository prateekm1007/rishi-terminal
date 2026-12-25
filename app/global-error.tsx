'use client';

/**
 * Global error boundary (review finding #5).
 *
 * Next.js renders this INSTEAD of the root layout when the layout itself
 * (or a provider above this segment boundary) throws — so nothing from
 * `app/layout.tsx` can be assumed present: no globals.css guarantee, no
 * AuthProvider/LanguageProvider, no Sidebar/TopBar. Per the Next.js
 * contract this file must therefore render its own <html> and <body>, and
 * it deliberately uses inline styles and zero internal imports.
 *
 * Recovery is a plain `<a href="/">` full navigation (the client router may
 * be part of what failed) plus `reset()` for the case where Next calls it
 * for a recoverable layout throw. Raw error/stack text is never rendered
 * (Rule 10); the `digest`, when present, is the support reference.
 *
 * Logging is CLIENT-SIDE: this is a client component, so the effect below
 * runs in the BROWSER and `console.error` writes to the browser console —
 * it is not server telemetry (no approved client-telemetry channel exists
 * in this repo today, and none is invented here). The payload is bounded
 * to {name, digest}; the raw error object is deliberately not sprayed.
 */
import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Client-side only (browser console) — see header contract.
    console.error('[app/global-error] root error:', { name: error.name, digest: error.digest });
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          background: '#070b14',
          color: '#e8e4d8',
          fontFamily:
            'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
          textAlign: 'center',
        }}
      >
        <main style={{ maxWidth: '28rem', width: '100%' }}>
          <div style={{ fontSize: '3.5rem', marginBottom: '1rem' }}>⚠️</div>
          <h1 style={{ fontSize: '1.5rem', margin: '0 0 1rem' }}>
            Rishi Terminal is temporarily unavailable
          </h1>
          <p
            style={{
              fontSize: '0.875rem',
              lineHeight: 1.6,
              color: '#b8b2a3',
              margin: '0 0 1.5rem',
            }}
          >
            The app shell itself hit an unexpected error. Reloading usually
            clears it; if it persists, quote the reference below when you
            report it.
          </p>
          {error.digest ? (
            <p style={{ fontSize: '0.75rem', color: '#8a8474', margin: '0 0 1.5rem' }}>
              Reference: {error.digest}
            </p>
          ) : null}
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <button
              onClick={reset}
              style={{
                width: '100%',
                padding: '0.75rem 1.5rem',
                background: '#d4af37',
                color: '#000',
                border: 'none',
                borderRadius: '0.5rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Try Again
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- global-error replaces the root layout; the client router may be the failure, so home must be a full-document navigation, not <Link> */}
            <a
              href="/"
              style={{
                display: 'block',
                width: '100%',
                padding: '0.75rem 1.5rem',
                boxSizing: 'border-box',
                background: 'transparent',
                color: '#e8e4d8',
                border: '1px solid #b8b2a3',
                borderRadius: '0.5rem',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              Return to Dashboard
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}

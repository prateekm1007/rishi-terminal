'use client';

/**
 * Root segment error boundary (review finding #5).
 *
 * Before this file, only `app/stock/[symbol]/error.tsx` existed: a throw in
 * any other route's server or client tree fell through to Next.js's bare
 * default error screen, discarding the app shell (sidebar/topbar/providers
 * stay mounted for THIS boundary, which sits inside the root layout).
 *
 * Contract:
 *   - `reset()` re-renders the segment without a full navigation.
 *   - The raw error message/stack is NEVER rendered (Rule 10 — generic
 *     outward). The Next.js-provided `digest` is shown: it is the support
 *     reference that correlates a user report to the server log line.
 *   - Logging is CLIENT-SIDE: this is a client component, so the effect
 *     below runs in the BROWSER and `console.error` writes to the browser
 *     console — it is not server telemetry (this repo has no approved
 *     client-telemetry channel today, and none is invented here: the
 *     digest, not this console line, is the server-log correlation key).
 *     The payload is bounded to {name, digest}; the raw error object
 *     (message/stack) is deliberately not sprayed.
 */
import { useEffect } from 'react';
import Link from 'next/link';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Client-side only (browser console) — see header contract.
    console.error('[app/error] segment error:', { name: error.name, digest: error.digest });
  }, [error]);

  return (
    <div className="flex items-center justify-center p-6">
      <div className="card-sacred p-8 max-w-md w-full text-center">
        <div className="text-6xl mb-4">⚠️</div>
        <h2 className="philosophy-heading text-2xl mb-4">
          Something went wrong
        </h2>
        <p className="text-sm text-secondary mb-6">
          This page hit an unexpected error. Try again, or return to the
          dashboard.
        </p>
        {error.digest ? (
          <p className="text-xs text-secondary mb-6">
            Reference: {error.digest}
          </p>
        ) : null}
        <div className="space-y-3">
          <button
            onClick={reset}
            className="w-full px-6 py-3 bg-accent-gold text-black rounded-lg font-bold hover:bg-accent-gold/90 transition-colors"
          >
            Try Again
          </button>
          <Link
            href="/"
            className="block w-full px-6 py-3 bg-secondary border border-primary rounded-lg hover:bg-card transition-colors"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

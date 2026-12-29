'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { safeNextPath } from '@/lib/auth/safeRedirect';
import { probeGoogleProvider } from '@/lib/auth/googleProvider'; // #619 P0-5: probe before offering
import { StatusBadge } from '@/components/StatusBadge';

/**
 * Sign-in via Supabase Auth (remediation T5).
 *
 * The previous page called next-auth's `signIn('credentials', { email })`,
 * which created a session for ANY email with no password — anyone could log
 * in as anyone. Now: email magic link via Supabase Auth, plus Google OAuth
 * when the provider is configured in the Supabase project.
 *
 * #619 P0-5: the Google button used to render unconditionally, and with the
 * provider disabled `signInWithOAuth` answers by REDIRECTING the browser to
 * Supabase's raw JSON error (`Unsupported provider: provider is not enabled`)
 * — `setError` never runs. The button now renders only after the live
 * /auth/v1/settings probe says the provider is enabled (lib/auth/googleProvider);
 * any probe failure fails closed (no button — the email path is the fallback).
 */
export default function SignInPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  // #619 P0-5: null = probe in flight; true = provider enabled; false = hidden.
  const [googleReady, setGoogleReady] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    probeGoogleProvider(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    ).then(enabled => {
      if (!cancelled) setGoogleReady(enabled);
    });
    return () => { cancelled = true; };
  }, []);
  // R7: `?next=` is validated here; only a safe same-origin relative path
  // is threaded into the auth redirect. Computed at call time (window is
  // always available inside the handlers) — no state, no effect.
  function callbackUrl(): string {
    const next = safeNextPath(new URLSearchParams(window.location.search).get('next'));
    return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
  }
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleEmailSignIn() {
    if (!email) return;
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: callbackUrl(),
        },
      });
      if (error) setError(error.message);
      else setSent(true);
    } catch {
      setError('Could not send the sign-in link. Is Supabase configured?');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: callbackUrl(),
        },
      });
      if (error) setError(error.message);
    } catch {
      setError('Google sign-in is not available.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{
      minHeight: '100vh', background: 'var(--bg-primary)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '24px',
    }}>
      <div style={{
        width: '100%', maxWidth: 400,
        background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)',
        borderRadius: 16, padding: 40, color: 'var(--text-primary)',
      }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>🧘</div>
          <h1 style={{ fontFamily: 'Cinzel, serif', fontSize: 24, color: 'var(--accent)', marginBottom: 8 }}>
            Rishi Terminal
          </h1>
          <div style={{ marginBottom: 8 }}>
            <StatusBadge axis="readiness" state={{ kind: "BLOCKED", gate: "Auth Required" }} />
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            The Portfolio Lab (holdings, watchlist, compare) works without an account.
            Sign in for alerts — tripwires evaluated server-side while your browser is closed.
          </p>
        </div>

        {sent ? (
          <div style={{
            padding: 20, borderRadius: 12, textAlign: 'center',
            background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.25)',
            fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7,
          }}>
            ✅ <strong style={{ color: '#22C55E' }}>Check your inbox</strong><br />
            We sent a sign-in link to <strong style={{ color: 'var(--text-primary)' }}>{email}</strong>.
            Open it on this device to finish signing in.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Google — offered only when the live probe says the provider is
                enabled (#619 P0-5). googleReady === false renders an honest
                note instead of the button that used to land on Supabase's
                raw JSON error; null (probe in flight) renders nothing yet. */}
            {googleReady === true && (
              <>
                <button
                  onClick={handleGoogleSignIn}
                  disabled={loading}
                  style={{
                    padding: '13px 20px', borderRadius: 10, fontWeight: 700, fontSize: 14,
                    cursor: loading ? 'not-allowed' : 'pointer',
                    background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                    transition: 'all 0.2s',
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                  Continue with Google
                </button>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ flex: 1, height: 1, background: 'rgba(51,65,85,0.5)' }} />
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>or</span>
                  <div style={{ flex: 1, height: 1, background: 'rgba(51,65,85,0.5)' }} />
                </div>
              </>
            )}
            {googleReady === false && (
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
                Google sign-in is not enabled on this project yet — use the email link below.
              </p>
            )}

            {/* Email magic link */}
            <input
              type="email"
              placeholder="your@email.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleEmailSignIn()}
              style={{
                padding: '13px 16px', borderRadius: 10,
                background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)', fontSize: 14,
              }}
            />
            <button
              onClick={handleEmailSignIn}
              disabled={loading || !email}
              style={{
                padding: '13px 20px', borderRadius: 10, fontWeight: 700, fontSize: 14,
                cursor: loading || !email ? 'not-allowed' : 'pointer',
                background: loading || !email ? 'rgba(51,65,85,0.5)' : 'linear-gradient(135deg,#A88B20,#D4AF37)',
                border: 'none', color: loading || !email ? '#64748B' : '#0A0F1C',
                transition: 'all 0.2s',
              }}
            >
              {loading ? 'Sending link...' : 'Continue with Email'}
            </button>

            {error && (
              <div style={{
                padding: '10px 14px', borderRadius: 8, fontSize: 12,
                background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)',
                color: '#FCA5A5',
              }}>
                {error}
              </div>
            )}
          </div>
        )}

        {/* Round-5 audit (finding 9): "Terms of Service" was plain text with
            no policy behind it, and "never sold" was an unverifiable
            privacy claim with no policy to define it. Both now link real
            pages that state exactly what the product does today. */}
        <p style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-ghost)', marginTop: 24, lineHeight: 1.6 }}>
          By signing in, you agree to our{' '}
          <a href="/terms" style={{ color: 'var(--accent-gold, #D4AF37)', textDecoration: 'underline' }}>Terms of Service</a>{' '}
          and{' '}
          <a href="/privacy" style={{ color: 'var(--accent-gold, #D4AF37)', textDecoration: 'underline', whiteSpace: 'nowrap' }}>Privacy Policy</a>{'\u00A0'}.
        </p>
        {/* W4.4: the equity disclaimer belongs on this surface too — the
            sign-in card is where a first-time user lands, and it previously
            carried no risk statement at all. */}
        <p style={{ textAlign: 'center', fontSize: 10, color: 'var(--text-ghost)', marginTop: 10, lineHeight: 1.6 }}>
          Equity research for education only — not investment advice.
          Consult a SEBI-registered advisor before investing.
        </p>
      </div>
    </main>
  );
}

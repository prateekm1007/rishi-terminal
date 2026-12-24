/**
 * ALERTS-UNSUB (auditor finding #9, 2026-12-24) — the one-click unsubscribe
 * must not mutate state on GET, and production must use its OWN secret.
 *
 * Two defects, both confirmed on `main @ 43053ff`:
 *
 *   1. `GET /api/alerts/unsubscribe?token=…` called `setOptedOut()`. Email
 *      scanners, corporate link rewriters and browser prefetchers fetch
 *      those URLs, so real users were opted out without ever clicking.
 *      The fix is the standard shape: GET renders a confirmation form and
 *      performs NO write; POST performs the write.
 *   2. `lib/alerts/unsubToken` fell back to HMAC(CRON_SECRET,
 *      'alerts-unsub-v1') when `ALERTS_UNSUB_SECRET` was absent, so
 *      rotating the cron secret silently invalidated every unsubscribe
 *      link already sitting in inboxes, and the user-facing link shared
 *      key material with an infrastructure credential. Production now
 *      requires the dedicated secret (fail closed, C2/rule 6); the
 *      derivation stays for local/dev and tests only.
 *
 * Fail-first (rule 21): on the pre-fix source the GET cases fail because
 * `setOptedOut` IS called, the POST cases fail because the export does not
 * exist, and the production cases fail because a missing dedicated secret
 * silently falls back. Raw outputs are in the PR's Proof section.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

const { setOptedOut } = vi.hoisted(() => ({
  // The mock mirrors the real setOptedOut(user_id) signature; the argument is
  // asserted through mock.calls, so the body only needs to acknowledge it
  // (no eslint-disable — rule 23).
  setOptedOut: vi.fn(async (userId: string) => {
    void userId;
  }),
}));
vi.mock('@/lib/alerts/store', () => ({ setOptedOut }));

import { GET, POST } from '@/app/api/alerts/unsubscribe/route';
import { buildUnsubscribeToken } from '@/lib/alerts/unsubToken';

const USER_ID = '11111111-2222-4333-8444-555555555555';
// Low-entropy on purpose: a realistic-looking literal trips the repo's
// Gitleaks gate (generic-api-key, entropy >= 3.7) and this is not a secret.
const SECRET = 'test-unsub-secret';

function req(pathname: string, init?: { method?: string; body?: string; headers?: Record<string, string> }) {
  const url = new URL(`https://x${pathname}`);
  return {
    nextUrl: url,
    headers: new Headers(init?.headers),
    method: init?.method ?? 'GET',
    text: () => Promise.resolve(init?.body ?? ''),
  } as unknown as NextRequest;
}

// @types/node marks NODE_ENV read-only on ProcessEnv; the test must flip it
// to exercise the production fail-closed branch. One mutable view, no casts
// sprinkled through the cases.
const mutableEnv = process.env as Record<string, string | undefined>;
const setNodeEnv = (value: string) => {
  mutableEnv.NODE_ENV = value;
};

const savedEnv: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of ['ALERTS_UNSUB_SECRET', 'CRON_SECRET', 'NODE_ENV']) savedEnv[k] = process.env[k];
  process.env.ALERTS_UNSUB_SECRET = SECRET;
  setOptedOut.mockClear();
});
afterEach(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe('ALERTS-UNSUB 1 — GET never writes', () => {
  it('a valid GET link renders a confirmation form and does NOT opt the user out', async () => {
    const token = buildUnsubscribeToken(USER_ID);
    const res = await GET(req(`/api/alerts/unsubscribe?token=${encodeURIComponent(token)}`));

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type') ?? '').toContain('text/html');
    expect(res.headers.get('cache-control') ?? '').toContain('no-store');

    const html = await res.text();
    // a real form, POSTing the token — the only write path
    expect(html).toMatch(/<form[^>]+method=["']post["']/i);
    expect(html).toContain(`value="${token}"`);
    expect(html).toContain('Unsubscribe');

    // THE DEFECT: the pre-fix GET mutated state here
    expect(setOptedOut).not.toHaveBeenCalled();
  });

  it('an invalid GET token is a 400 and writes nothing', async () => {
    const res = await GET(req('/api/alerts/unsubscribe?token=not-a-token'));
    expect(res.status).toBe(400);
    expect(setOptedOut).not.toHaveBeenCalled();
  });

  it('a token carrying HTML metacharacters is refused, never reflected', async () => {
    const res = await GET(
      req(`/api/alerts/unsubscribe?token=${encodeURIComponent('<script>alert(1)</script>')}`),
    );
    expect(res.status).toBe(400);
    const body = await res.text();
    expect(body).not.toContain('<script>');
    expect(setOptedOut).not.toHaveBeenCalled();
  });
});

describe('ALERTS-UNSUB 2 — POST performs the opt-out', () => {
  it('POST with the token opts the user out exactly once', async () => {
    const token = buildUnsubscribeToken(USER_ID);
    const res = await POST(
      req('/api/alerts/unsubscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `token=${encodeURIComponent(token)}`,
      }),
    );

    expect(res.status).toBe(200);
    expect(setOptedOut).toHaveBeenCalledTimes(1);
    expect(setOptedOut).toHaveBeenCalledWith(USER_ID);
  });

  it('POST with an invalid token is a 400 and writes nothing', async () => {
    const res = await POST(
      req('/api/alerts/unsubscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'token=forged',
      }),
    );
    expect(res.status).toBe(400);
    expect(setOptedOut).not.toHaveBeenCalled();
  });

  it('POST with no token is a 400', async () => {
    const res = await POST(
      req('/api/alerts/unsubscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: '',
      }),
    );
    expect(res.status).toBe(400);
    expect(setOptedOut).not.toHaveBeenCalled();
  });

  it('POST with an oversized body is refused before parsing (413)', async () => {
    const res = await POST(
      req('/api/alerts/unsubscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `token=${'a'.repeat(9000)}`,
      }),
    );
    expect(res.status).toBe(413);
    expect(setOptedOut).not.toHaveBeenCalled();
  });
});

describe('ALERTS-UNSUB 3 — production requires the dedicated secret (fail closed)', () => {
  it('without ALERTS_UNSUB_SECRET in production the link refuses (503) instead of deriving from CRON_SECRET', async () => {
    // Mint the link the way a development/CI deployment would, THEN move the
    // process into production without the dedicated secret — the exact state
    // a misconfigured production deploy is in.
    const token = buildUnsubscribeToken(USER_ID);
    setNodeEnv('production');
    delete process.env.ALERTS_UNSUB_SECRET;
    process.env.CRON_SECRET = 'test-cron-secret';

    const res = await GET(req(`/api/alerts/unsubscribe?token=${encodeURIComponent(token)}`));
    expect(res.status).toBe(503);
    expect(setOptedOut).not.toHaveBeenCalled();

    const post = await POST(
      req('/api/alerts/unsubscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `token=${encodeURIComponent(token)}`,
      }),
    );
    expect(post.status).toBe(503);
    expect(setOptedOut).not.toHaveBeenCalled();
  });

  it('in development the CRON_SECRET derivation still works (dev convenience, documented)', async () => {
    setNodeEnv('development');
    delete process.env.ALERTS_UNSUB_SECRET;
    process.env.CRON_SECRET = 'dev-cron-secret';

    const token = buildUnsubscribeToken(USER_ID);
    const res = await POST(
      req('/api/alerts/unsubscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `token=${encodeURIComponent(token)}`,
      }),
    );
    expect(res.status).toBe(200);
    expect(setOptedOut).toHaveBeenCalledWith(USER_ID);
  });

  it('with no secret at all, nothing is accepted (503)', async () => {
    setNodeEnv('production');
    delete process.env.ALERTS_UNSUB_SECRET;
    delete process.env.CRON_SECRET;

    // Syntactically valid (uuid + MAC shape) but unverifiable: this reaches
    // keyMaterial(), which is the fail-closed path under test.
    const shaped = `${Buffer.from(USER_ID).toString('base64url')}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
    const res = await GET(req(`/api/alerts/unsubscribe?token=${encodeURIComponent(shaped)}`));
    expect(res.status).toBe(503);
    expect(setOptedOut).not.toHaveBeenCalled();
  });
});

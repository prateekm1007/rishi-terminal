/**
 * SEC-IP (auditor review 2026-12-24, finding #4) — the client IP is read
 * from the TRUSTED end of `X-Forwarded-For`, on every route.
 *
 * The defect, confirmed on `main @ 43053ff`: two routes parsed
 * `split(',')[0]`, the caller-controlled FIRST entry, while the other
 * ten parsed the LAST entry and documented why first-entry is spoofable
 * (`app/api/chat/route.ts`). A caller rotating a fake prefix minted
 * unlimited rate-limit buckets — 60 req/min per bucket on
 * `/api/fundamentals` — i.e. an upstream scrape amplification and
 * ban-vector, not a cosmetic inconsistency.
 *
 * This file pins the contract three ways (Constitution C32 — attack the
 * gate before trusting it):
 *   1. the helper's semantics (last entry, x-real-ip fallback, honest
 *      'unknown');
 *   2. the two routes actually CONSUMING it: the rate-limit key each one
 *      builds carries the platform IP, not the spoofed prefix;
 *   3. a source pin that no route can re-introduce first-entry parsing
 *      next to an x-forwarded-for read (rule 14 mechanical enforcement).
 *
 * Fail-first (rule 21): on the pre-fix source, group 2 fails on both
 * routes (`data:ip:1.2.3.4` where `data:ip:10.9.8.7` is required) and
 * group 3 reports both files. Raw outputs are in the PR's Proof section.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type { NextRequest } from 'next/server';

import { clientIp, type HeadersRequest } from '@/lib/http/clientIp';

const PLATFORM_IP = '10.9.8.7'; // what the trusted proxy appended
const SPOOFED_IP = '1.2.3.4'; // what the caller prepended
const SPOOFED_CHAIN = `${SPOOFED_IP}, ${PLATFORM_IP}`;

function headersOf(map: Record<string, string>): HeadersRequest {
  const h = new Headers(map);
  return { headers: h };
}

describe('SEC-IP 1 — clientIp semantics (last entry wins)', () => {
  it('takes the LAST X-Forwarded-For entry, ignoring a spoofed prefix', () => {
    expect(clientIp(headersOf({ 'x-forwarded-for': SPOOFED_CHAIN }))).toBe(PLATFORM_IP);
  });

  it('takes the last entry across a deeper proxy chain', () => {
    expect(
      clientIp(headersOf({ 'x-forwarded-for': `9.9.9.9, ${SPOOFED_IP}, ${PLATFORM_IP}` })),
    ).toBe(PLATFORM_IP);
  });

  it('survives whitespace and empty entries', () => {
    expect(clientIp(headersOf({ 'x-forwarded-for': ` ${SPOOFED_IP} ,, ${PLATFORM_IP} , ` }))).toBe(
      PLATFORM_IP,
    );
  });

  it('falls back to x-real-ip when no forwarded chain exists', () => {
    expect(clientIp(headersOf({ 'x-real-ip': PLATFORM_IP }))).toBe(PLATFORM_IP);
  });

  it('returns the honest unknown sentinel (one shared bucket, no new identities)', () => {
    expect(clientIp(headersOf({}))).toBe('unknown');
    expect(clientIp(headersOf({ 'x-forwarded-for': '   ' }))).toBe('unknown');
  });

  it('prefers the forwarded chain over x-real-ip when both are present', () => {
    expect(
      clientIp(headersOf({ 'x-forwarded-for': SPOOFED_CHAIN, 'x-real-ip': '8.8.8.8' })),
    ).toBe(PLATFORM_IP);
  });
});

// ── group 2: the two routes that shipped the bypass ────────────────────
const rateLimitCalls: Array<{ key: string; limit: number; window: number }> = [];

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: async (key: string, limit: number, window: number) => {
    rateLimitCalls.push({ key, limit, window });
    return { allowed: true, count: 0 };
  },
}));

vi.mock('@/lib/liveFundamentals', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/liveFundamentals')>();
  return {
    ...real,
    fetchFullFundamentals: vi.fn(async () => null),
    fetchLiveQuarterly: vi.fn(async () => []),
    fetchLiveShareholding: vi.fn(async () => []),
  };
});

import { GET as getFundamentals } from '@/app/api/fundamentals/route';
import { POST as postCspReport } from '@/app/api/csp-report/route';

function routeReq(pathname: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) {
  const url = new URL(`https://x${pathname}`);
  return {
    nextUrl: url,
    headers: new Headers(init?.headers),
    json: () => Promise.resolve(init?.body ? JSON.parse(init.body) : undefined),
    method: init?.method ?? 'GET',
  } as unknown as NextRequest;
}

afterEach(() => {
  rateLimitCalls.length = 0;
  vi.clearAllMocks();
});

describe('SEC-IP 2 — the routes key their rate limit on the platform IP', () => {
  it('/api/fundamentals GET keys on the LAST forwarded entry', async () => {
    await getFundamentals(
      routeReq(`/api/fundamentals?symbol=RELIANCE&type=fundamentals`, {
        headers: { 'x-forwarded-for': SPOOFED_CHAIN },
      }),
    );
    const key = rateLimitCalls.map((c) => c.key).find((k) => k.startsWith('data:ip:'));
    expect(key).toBe(`data:ip:${PLATFORM_IP}`);
    expect(rateLimitCalls.map((c) => c.key)).not.toContain(`data:ip:${SPOOFED_IP}`);
  });

  it('/api/fundamentals POST keys on the LAST forwarded entry', async () => {
    await (
      await import('@/app/api/fundamentals/route')
    ).POST(
      routeReq('/api/fundamentals', {
        method: 'POST',
        headers: { 'x-forwarded-for': SPOOFED_CHAIN, 'content-type': 'application/json' },
        body: JSON.stringify({ symbols: ['RELIANCE'] }),
      }),
    );
    const key = rateLimitCalls.map((c) => c.key).find((k) => k.startsWith('data:ip:'));
    expect(key).toBe(`data:ip:${PLATFORM_IP}`);
  });

  it('/api/csp-report POST keys on the LAST forwarded entry', async () => {
    await postCspReport(
      routeReq('/api/csp-report', {
        method: 'POST',
        headers: {
          'x-forwarded-for': SPOOFED_CHAIN,
          'content-type': 'application/csp-report',
        },
        body: JSON.stringify({ 'csp-report': { 'blocked-uri': 'https://evil.test/x' } }),
      }),
    );
    const key = rateLimitCalls.map((c) => c.key).find((k) => k.startsWith('csp-report:ip:'));
    expect(key).toBe(`csp-report:ip:${PLATFORM_IP}`);
    expect(rateLimitCalls.map((c) => c.key)).not.toContain(`csp-report:ip:${SPOOFED_IP}`);
  });
});

// ── group 3: the mechanical pin (rule 14) ──────────────────────────────
const ROOT = path.resolve(__dirname, '..');

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

/** First-entry parsing, in the shapes the codebase actually used:
 *  `.split(',')[0]` / `.split(",")[0]` / `.split(',')[0]?.trim()`. */
const FIRST_ENTRY_RE = /split\(\s*['"]\s*,\s*['"]\s*\)\s*\[\s*0\s*\]/;

/** Every statement window that reads x-forwarded-for, joined with the two
 *  following lines (the `.split(...)` usually sits on the next line). */
export function firstEntryViolations(files: Array<{ file: string; text: string }>): string[] {
  const bad: string[] = [];
  for (const { file, text } of files) {
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (!/x-forwarded-for/i.test(lines[i])) continue;
      const window = lines.slice(i, i + 3).join('\n');
      if (FIRST_ENTRY_RE.test(window)) bad.push(file);
    }
  }
  return bad;
}

describe('SEC-IP 3 — source pin: no first-entry x-forwarded-for parsing', () => {
  it('the scan itself bites (attacked input, C32)', () => {
    const synthetic = {
      file: 'app/api/evil/route.ts',
      text: [
        "const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';",
      ].join('\n'),
    };
    expect(firstEntryViolations([synthetic])).toEqual(['app/api/evil/route.ts']);
    // the last-entry shape the helper uses is NOT flagged
    const good = {
      file: 'app/api/good/route.ts',
      text: [
        "const fwd = req.headers.get('x-forwarded-for');",
        "const parts = fwd.split(',').map(s => s.trim());",
        'return parts[parts.length - 1];',
      ].join('\n'),
    };
    expect(firstEntryViolations([good])).toEqual([]);
  });

  it('app/ and lib/ contain no first-entry x-forwarded-for parsing', () => {
    const files = [...walk(path.join(ROOT, 'app')), ...walk(path.join(ROOT, 'lib'))].map((f) => ({
      file: path.relative(ROOT, f),
      text: readFileSync(f, 'utf8'),
    }));
    expect(files.length).toBeGreaterThan(100); // positive control (C10/B-18)
    expect(firstEntryViolations(files)).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { CHAT_NOTICES, readChatReply, statusNotice } from '@/lib/chat/failureNotice';

/**
 * P0 (audit 2026-12-27): `/rishis` showed the raw string
 * `Unexpected end of JSON input` when the chat route answered with an empty
 * or non-JSON body. Fail-first evidence is in the PR: on the pre-fix page
 * `await res.json()` threw that SyntaxError and the catch block printed
 * `err.message` verbatim.
 *
 * These are the ugly paths: empty body, HTML error page, truncated JSON,
 * unreadable stream, and every status the route can return.
 */

/** The parser words that must never reach a human. */
const LEAKS = [
  'Unexpected end of JSON input',
  'Unexpected token',
  'SyntaxError',
  'JSON.parse',
  'is not valid JSON',
];

function res(status: number) {
  return { ok: status >= 200 && status < 300, status };
}

describe('readChatReply — a failed round trip never shows parser output', () => {
  it('gives the degraded notice for an EMPTY body (the reported P0)', async () => {
    const reply = await readChatReply(res(200), async () => '');
    expect(reply.ok).toBe(false);
    if (reply.ok) throw new Error('unreachable');
    expect(reply.notice).toBe(CHAT_NOTICES.emptyBody);
    expect(reply.notice).toMatch(/degraded state, not a reply/);
  });

  it('gives the degraded notice for an HTML error page served with 200', async () => {
    const reply = await readChatReply(res(200), async () => '<!DOCTYPE html><html><body>502</body></html>');
    expect(reply.ok).toBe(false);
    if (reply.ok) throw new Error('unreachable');
    expect(reply.notice).toBe(CHAT_NOTICES.unparseable);
  });

  it('gives the degraded notice for a TRUNCATED JSON body', async () => {
    const reply = await readChatReply(res(200), async () => '{"text":"The moat is');
    expect(reply.ok).toBe(false);
  });

  it('treats a body that cannot be read at all as a network failure', async () => {
    const reply = await readChatReply(res(200), async () => {
      throw new Error('terminated');
    });
    expect(reply.ok).toBe(false);
    if (reply.ok) throw new Error('unreachable');
    expect(reply.notice).toBe(CHAT_NOTICES.network);
  });

  it('maps 429 / 503 / 401 / 500 to distinct, actionable copy', async () => {
    const cases: Array<[number, string]> = [
      [429, CHAT_NOTICES.rateLimited],
      [503, CHAT_NOTICES.notConfigured],
      [401, CHAT_NOTICES.signedOut],
      [403, CHAT_NOTICES.signedOut],
      [500, CHAT_NOTICES.unavailable],
      [502, CHAT_NOTICES.unavailable],
      [400, CHAT_NOTICES.unavailable],
    ];
    for (const [status, notice] of cases) {
      const reply = await readChatReply(res(status), async () => '{"error":"internal"}');
      expect(reply.ok).toBe(false);
      if (reply.ok) throw new Error('unreachable');
      expect(reply.notice).toBe(notice);
    }
  });

  it('every notice keeps the draft and names no internals', () => {
    const notices = [...Object.values(CHAT_NOTICES), statusNotice(500), statusNotice(429)];
    for (const notice of notices) {
      expect(notice.length).toBeGreaterThan(20);
      for (const leak of LEAKS) expect(notice).not.toContain(leak);
      expect(notice).not.toMatch(/\bundefined\b|\bNaN\b|\{\s*\}/);
    }
    // Every failure tells the user their text is still there — except the
    // signed-out path, which asks for a sign-in instead.
    for (const notice of Object.values(CHAT_NOTICES)) {
      const actionable = /still in the box|Sign in/.test(notice);
      expect(actionable).toBe(true);
    }
  });

  it('passes a real reply through, provenance included', async () => {
    const body = JSON.stringify({
      text: 'A moat is a durable advantage.',
      provenance: { provider: 'gemini', model: 'flash', grounded: false, groundingMode: 'context-only' },
    });
    const reply = await readChatReply(res(200), async () => body);
    expect(reply.ok).toBe(true);
    if (!reply.ok) throw new Error('unreachable');
    expect(reply.text).toBe('A moat is a durable advantage.');
    expect(reply.provenance?.provider).toBe('gemini');
  });

  it('rejects a 200 that carries no reply text', async () => {
    for (const body of ['{}', '{"text":""}', '{"text":   }', 'null', '[]', '"a string"']) {
      const reply = await readChatReply(res(200), async () => body);
      expect(reply.ok).toBe(false);
    }
  });

  it('defaults to reading Response.text() when no reader is injected', async () => {
    const reply = await readChatReply({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ text: 'ok' }),
    });
    expect(reply.ok).toBe(true);
  });
});

describe('/rishis page — the parser is never called on the wire body again', () => {
  const source = readFileSync(resolve(process.cwd(), 'app/rishis/RishisClient.tsx'), 'utf8');

  it('has no bare `res.json()` on the chat response (positive control included)', () => {
    // Positive control: the page IS the chat page and still POSTs to /api/chat
    // — the absence check below would pass on a missing/renamed file.
    expect(source).toContain("fetch('/api/chat'");
    expect(source).toContain('const reply = await readChatReply(res);');
    expect(source).not.toMatch(/await\s+res\.json\(\)/);
  });

  it('never prints err.message into the notice', () => {
    expect(source).not.toMatch(/setError\(errorMessage\)/);
  });

  it('restores the draft when a send fails', () => {
    // Two failure paths (notice + fetch throw) both put the text back.
    const restores = source.match(/setInput\(trimmed\);/g) ?? [];
    expect(restores.length).toBeGreaterThanOrEqual(2);
  });
});

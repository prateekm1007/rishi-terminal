// lib/alerts/unsubToken.ts (X3-08) — stateless unsubscribe tokens.
//
// token = base64url(userId) + '.' + base64url(HMAC-SHA256(userId, key))
//
// Properties: stable per user (every email's link works forever, until
// the user opts back in and new emails carry the same link), unforgeable
// without the server secret, verifiable without a database read, and no
// token material is stored anywhere.
//
// Key material (ALERTS-UNSUB, auditor finding #9, 2026-12-24):
//   - PRODUCTION REQUIRES THE DEDICATED SECRET `ALERTS_UNSUB_SECRET`. A
//     missing dedicated secret REFUSES (MissingUnsubSecretError → the
//     route answers 503) instead of deriving one. The previous fallback —
//     HMAC(CRON_SECRET, 'alerts-unsub-v1') — coupled a user-facing link
//     to an infrastructure credential: rotating CRON_SECRET silently
//     invalidated every unsubscribe link already sitting in inboxes, and
//     a leaked cron secret forged unsubscribe tokens for any user id
//     (mass-opt-out). C2/rule 6: missing config refuses, it does not
//     borrow the neighbouring credential.
//   - NON-PRODUCTION keeps the derivation for local/dev and tests, so a
//     developer mailbox flow needs no extra env var. The derivation is
//     domain-separated: HMAC(CRON_SECRET, 'alerts-unsub-v1').
//   - Rotation: changing ALERTS_UNSUB_SECRET invalidates un-resent links
//     (re-sending an email mints working ones). Recorded in
//     docs/RELEASE.md.
//
// The routine is stateless and cheap; the WRITE it authorises lives in
// the route's POST only (a GET never mutates — see
// app/api/alerts/unsubscribe/route.ts).

import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

/** Thrown when no usable key material exists — the caller must refuse. */
export class MissingUnsubSecretError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MissingUnsubSecretError';
  }
}

function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

function keyMaterial(): Buffer {
  const dedicated = process.env.ALERTS_UNSUB_SECRET;
  if (dedicated) return Buffer.from(dedicated, 'utf8');

  if (isProduction()) {
    throw new MissingUnsubSecretError(
      'ALERTS_UNSUB_SECRET is not configured — production refuses to derive an unsubscribe key from CRON_SECRET',
    );
  }

  const cron = process.env.CRON_SECRET;
  if (!cron) {
    throw new MissingUnsubSecretError(
      'unsubscribe tokens require ALERTS_UNSUB_SECRET (production) or CRON_SECRET (development)',
    );
  }
  return createHmac('sha256', cron).update('alerts-unsub-v1').digest();
}

export function buildUnsubscribeToken(userId: string): string {
  const mac = createHmac('sha256', keyMaterial()).update(userId).digest('base64url');
  return `${Buffer.from(userId, 'utf8').toString('base64url')}.${mac}`;
}

/** Returns the userId for a valid token, else null (constant-time MAC).
 *  Throws MissingUnsubSecretError when no key material is configured —
 *  the caller answers 503 (never "invalid token": the honest state is
 *  "this deployment cannot verify links"). */
export function verifyUnsubscribeToken(token: string): string | null {
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const userId = Buffer.from(token.slice(0, dot), 'base64url').toString('utf8');
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const expected = createHmac('sha256', keyMaterial()).update(userId).digest('base64url');
  const given = token.slice(dot + 1);
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return userId;
}

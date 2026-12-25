import { NextRequest, NextResponse } from 'next/server';
import { MissingUnsubSecretError, verifyUnsubscribeToken } from '@/lib/alerts/unsubToken';
import { setOptedOut } from '@/lib/alerts/store';

/**
 * X3-08 (Round 16 C7): one-click unsubscribe — the acceptance requires
 * "unsubscribe link in every email; unsubscribe stops delivery".
 *
 * Stateless HMAC token (lib/alerts/unsubToken.ts): no auth, no database
 * read to verify, no user enumeration (a wrong token is just invalid).
 * On success the user's alerts_preferences.opted_out is set and every
 * future delivery is skipped (recorded 'skipped_unsubscribed' — the
 * in-app history stays honest).
 *
 * ALERTS-UNSUB (auditor finding #9, 2026-12-24): GET NO LONGER WRITES.
 *
 *   GET  /api/alerts/unsubscribe?token=…  → 200 HTML confirmation form
 *   POST /api/alerts/unsubscribe  (form: token=…)
 *                                        → 200 text/plain "unsubscribed"
 *
 * Why: mail-client link scanners, corporate link rewriters and browser
 * prefetchers fetch every URL in an email. A GET that opts the user out
 * let those fetchers unsubscribe real users who never clicked. The write
 * now happens only on an explicit POST of the confirmation form — the
 * shape RFC 8058 calls for. Both verbs refuse identically when the
 * deployment cannot verify tokens (503, fail closed).
 *
 * The token is validated BEFORE it is embedded in the page, and every
 * dynamic value is HTML-escaped on the way in.
 */
export const dynamic = 'force-dynamic';

/** A form post of one token is ~80 bytes; anything larger is not our UI. */
const MAX_FORM_BYTES = 2048;

const UNSUBSCRIBED_TEXT =
  'You are unsubscribed from Rishi Terminal alert emails. Your alerts remain visible in the app.';

function textResponse(body: string, status: number): NextResponse {
  return new NextResponse(body, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Verify the token or return the refusal to send. Three outcomes, each
 *  honest: 503 = this deployment cannot verify links (missing secret);
 *  400 = the token is not valid; { userId } = proceed. */
function resolveToken(token: string): { userId: string } | { refusal: NextResponse } {
  try {
    const userId = verifyUnsubscribeToken(token);
    if (!userId) return { refusal: textResponse('This unsubscribe link is not valid.', 400) };
    return { userId };
  } catch (err) {
    if (err instanceof MissingUnsubSecretError) {
      console.error('[alerts:unsubscribe]', err.message);
      return {
        refusal: textResponse('Unsubscribe is not configured.', 503),
      };
    }
    throw err;
  }
}

function confirmationPage(token: string): string {
  const safeToken = escapeHtml(token);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<title>Unsubscribe from Rishi Terminal alerts</title>
</head>
<body>
<main>
<h1>Unsubscribe from alert emails?</h1>
<p>Your alerts and their history stay visible in the app. Only email delivery stops.</p>
<form method="post" action="/api/alerts/unsubscribe">
<input type="hidden" name="token" value="${safeToken}">
<button type="submit">Unsubscribe</button>
</form>
</main>
</body>
</html>`;
}

/** GET is read-only: it renders the confirmation form and writes nothing. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token') ?? '';
  if (!token) return textResponse('This unsubscribe link is not valid.', 400);

  const resolved = resolveToken(token);
  if ('refusal' in resolved) return resolved.refusal;

  return new NextResponse(confirmationPage(token), {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // A confirmation page must never be cached or indexed.
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
    },
  });
}

/** POST performs the opt-out — the only write path. */
export async function POST(req: NextRequest) {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MAX_FORM_BYTES) {
    return textResponse('This unsubscribe request is too large.', 413);
  }

  let body = '';
  try {
    body = await req.text();
  } catch {
    return textResponse('This unsubscribe link is not valid.', 400);
  }
  if (body.length > MAX_FORM_BYTES) {
    return textResponse('This unsubscribe request is too large.', 413);
  }

  const token = new URLSearchParams(body).get('token') ?? '';
  if (!token) return textResponse('This unsubscribe link is not valid.', 400);

  const resolved = resolveToken(token);
  if ('refusal' in resolved) return resolved.refusal;

  try {
    await setOptedOut(resolved.userId);
    return textResponse(UNSUBSCRIBED_TEXT, 200);
  } catch (err) {
    console.error('[alerts:unsubscribe]', err);
    return textResponse(
      'Could not process the unsubscribe right now — please try again.',
      500,
    );
  }
}

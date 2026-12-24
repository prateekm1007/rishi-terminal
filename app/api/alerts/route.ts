import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getSessionUser } from '@/lib/auth/session';
import { resolveTickerSymbol } from '@/lib/registry/registryAudit';
import { ALERT_KINDS, KIND_OFF_REASON, isPriceKind } from '@/lib/alerts/kinds';
import { readLastCheck } from '@/lib/alerts/runLog';

/**
 * X3-08 (Round 16 C7), D3: alert triggers — list, create, pause, delete.
 *
 * All rows flow through the REQUEST'S user-scoped client; Postgres RLS
 * decides what exists for this caller (Constitution 7 + 13). The 25-trigger
 * cap is enforced by the 027 database trigger, not by this code.
 *
 *   GET    /api/alerts                 -> { ok, triggers, events, lastCheck }
 *   POST   /api/alerts {symbol,kind,threshold} -> 201 | 400 | 401
 *   PATCH  /api/alerts {id,active}     -> 200 | 400 | 401 | 404
 *   DELETE /api/alerts?id=<uuid>       -> 200 | 400 | 401
 */
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  symbol: z.string().trim().min(1).max(32),
  kind: z.enum(ALERT_KINDS),
  threshold: z.number().finite().min(0).max(1e9),
});

const patchSchema = z.object({ id: z.uuid(), active: z.boolean() });

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Sign in to use alerts.' }, { status: 401 });
  }
  const supabase = await createClient();
  const [triggers, events, lastCheck] = await Promise.all([
    supabase
      .from('alerts_triggers')
      .select('id, symbol, kind, threshold, active, created_at')
      .order('created_at', { ascending: false }),
    supabase
      .from('alerts_events')
      .select('id, trigger_id, event_key, observed_value, observed_at, observed_source, delivery_status, created_at')
      .order('created_at', { ascending: false })
      .limit(50),
    readLastCheck(),
  ]);
  if (triggers.error || events.error) {
    console.error('[alerts:list]', triggers.error?.message, events.error?.message);
    return NextResponse.json({ ok: false, error: 'Could not load alerts.' }, { status: 500 });
  }
  return NextResponse.json({
    ok: true,
    triggers: triggers.data ?? [],
    events: events.data ?? [],
    lastCheck,
  });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Sign in to use alerts.' }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Expected { symbol, kind, threshold }.', issues: parsed.error.issues.map((i) => i.message) },
      { status: 400 },
    );
  }
  // Refuse what the evaluator would never check, so nobody waits on an
  // alert that cannot fire.
  const offReason = KIND_OFF_REASON[parsed.data.kind];
  if (offReason) {
    return NextResponse.json({ ok: false, error: offReason }, { status: 400 });
  }
  if (isPriceKind(parsed.data.kind) && parsed.data.threshold <= 0) {
    return NextResponse.json({ ok: false, error: 'Enter a price above 0.' }, { status: 400 });
  }
  // Rule 9: registry-check the symbol at the trust boundary.
  const symbol = resolveTickerSymbol(parsed.data.symbol);
  if (!symbol) {
    return NextResponse.json(
      { ok: false, error: 'We could not find that NSE symbol. Check the spelling, for example TCS or RELIANCE.' },
      { status: 400 },
    );
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('alerts_triggers')
    .insert({ user_id: user.id, symbol, kind: parsed.data.kind, threshold: parsed.data.threshold })
    .select('id, symbol, kind, threshold, active, created_at')
    .maybeSingle();
  if (error) {
    // The 25-cap violation arrives as 23514 — surface it honestly.
    console.error('[alerts:create]', error.message);
    return NextResponse.json(
      { ok: false, error: error.code === '23514' ? 'You can have up to 25 alerts. Delete one to add another.' : 'Could not create the alert.' },
      { status: 400 },
    );
  }
  return NextResponse.json({ ok: true, trigger: data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Sign in to use alerts.' }, { status: 401 });
  }
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: 'Expected { id, active }.' }, { status: 400 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('alerts_triggers')
    .update({ active: parsed.data.active, updated_at: new Date().toISOString() })
    .eq('id', parsed.data.id)
    .select('id, symbol, kind, threshold, active, created_at');
  if (error) {
    console.error('[alerts:update]', error.message);
    return NextResponse.json({ ok: false, error: 'Could not update the alert.' }, { status: 500 });
  }
  // RLS hides other users' rows, so "not yours" and "not there" look the same.
  if (!data?.length) {
    return NextResponse.json({ ok: false, error: 'That alert no longer exists.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, trigger: data[0] });
}

export async function DELETE(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Sign in to use alerts.' }, { status: 401 });
  }
  const id = req.nextUrl.searchParams.get('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ ok: false, error: 'A trigger id is required.' }, { status: 400 });
  }
  const supabase = await createClient();
  const { error } = await supabase.from('alerts_triggers').delete().eq('id', id);
  if (error) {
    console.error('[alerts:delete]', error.message);
    return NextResponse.json({ ok: false, error: 'Could not delete the alert.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

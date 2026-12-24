// lib/alerts/runLog.ts (D3): the alert_runs table (migration 038).

import 'server-only';
import { getAdminSupabase } from '@/lib/services/supabaseAdmin';
import type { RunLog } from './run';

export function alertRunLog(): RunLog {
  const db = getAdminSupabase();
  return {
    async start(source, startedAt) {
      const { data, error } = await db
        .from('alert_runs')
        .insert({ source, started_at: startedAt })
        .select('id')
        .single();
      if (error) throw new Error(`alert run log: ${error.message}`);
      return String(data.id);
    },
    async finish(id, { status, finishedAt, summary, errorCode }) {
      const { data, error } = await db
        .from('alert_runs')
        .update({ status, finished_at: finishedAt, summary, error_code: errorCode })
        .eq('id', id)
        .select('id');
      if (error) throw new Error(`alert run log: ${error.message}`);
      if ((data ?? []).length !== 1) throw new Error(`alert run log: run ${id} not found`);
    },
  };
}

/** What the alerts page says about the most recent run. 'unknown' means the
 *  log could not be read; 'none' means it was read and is empty. */
export interface LastCheck {
  state: 'ok' | 'partial' | 'unfinished' | 'none' | 'unknown';
  at: string | null;
}

export async function readLastCheck(): Promise<LastCheck> {
  try {
    const { data, error } = await getAdminSupabase()
      .from('alert_runs')
      .select('status, started_at, finished_at')
      .order('started_at', { ascending: false })
      .limit(1);
    if (error) throw new Error(error.message);
    const row = data?.[0];
    if (!row) return { state: 'none', at: null };
    if (row.status === 'ok' || row.status === 'partial') return { state: row.status, at: row.finished_at };
    return { state: 'unfinished', at: row.started_at };
  } catch (err) {
    console.error('[alerts:last-check]', err instanceof Error ? err.message : err);
    return { state: 'unknown', at: null };
  }
}

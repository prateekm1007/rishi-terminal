// lib/alerts/legacyBrowserAlerts.ts (D3): alerts the old /alerts page saved
// in this browser only. They ran while that page was open and nowhere else.
// The page offers to move the price alerts to the account; the other old
// kinds (percent move, score) are not checked by the server.

import { isPriceKind, type TriggerKind } from './kinds';

export const LEGACY_ALERTS_KEY = 'rishi_alerts';

export interface MovableAlert {
  symbol: string;
  kind: TriggerKind;
  threshold: number;
}

export function splitLegacyAlerts(raw: string | null): { movable: MovableAlert[]; unsupported: number } {
  let saved: unknown;
  try {
    saved = JSON.parse(raw ?? '[]');
  } catch {
    return { movable: [], unsupported: 0 };
  }
  const movable: MovableAlert[] = [];
  let unsupported = 0;
  for (const item of Array.isArray(saved) ? saved : []) {
    if (typeof item !== 'object' || item === null) continue;
    const { symbol, type, targetValue } = item as Record<string, unknown>;
    if (
      typeof symbol === 'string' &&
      typeof targetValue === 'number' && targetValue > 0 &&
      isPriceKind(type as TriggerKind)
    ) {
      movable.push({ symbol, kind: type as TriggerKind, threshold: targetValue });
    } else {
      unsupported++;
    }
  }
  return { movable, unsupported };
}

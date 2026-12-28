/**
 * lib/macro/fredPolicy — the FRED policy-rate slice of the live macro
 * surface (pure).
 *
 * P1-9 (live audit 2026-12-28): /api/macro/live served fedFundsPct and
 * india10yPct null even with the licence-safe FRED lane green, because the
 * lane's 11-day fetch window is empty for MONTHLY series after the 12th of
 * each month (fixed in fetchFredYields — monthly series now carry a 95-day
 * window). This module maps FRED observation rows onto the two policy-rate
 * fields through the ONE row mapper (liveMacroFromRows) and defines the
 * fail-closed merge the route's bounded direct fallback uses: a stored
 * observation ALWAYS wins; only nulls are filled; a failed read changes
 * nothing.
 */

import { liveMacroFromRows, type LiveMacro, type LiveMacroRow, type LiveValue } from './liveMacro';

export interface FredPolicyRates {
  fedFundsPct: LiveValue | null;
  india10yPct: LiveValue | null;
}

/**
 * Pure: FRED observation rows → the two policy-rate fields, latest period
 * per series, through the same row mapper the stored surface uses (one
 * source of truth for "latest stored value" — rule 14).
 */
export function fredPolicyFromRows(rows: LiveMacroRow[]): FredPolicyRates {
  const macro = liveMacroFromRows(rows);
  return { fedFundsPct: macro.fedFundsPct, india10yPct: macro.india10yPct };
}

/**
 * Pure: fill ONLY the missing policy-rate fields of a live macro surface
 * from the fallback rates. Stored values win; unusable fallback input stays
 * null; every other field is untouched (the mergeWorldBankFallback
 * contract, applied to the FRED policy pair).
 */
export function mergeFredPolicyFallback(live: LiveMacro, fred: FredPolicyRates): LiveMacro {
  return {
    ...live,
    fedFundsPct: live.fedFundsPct ?? fred.fedFundsPct,
    india10yPct: live.india10yPct ?? fred.india10yPct,
  };
}

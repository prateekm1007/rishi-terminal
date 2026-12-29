// lib/today/heroHeadline.ts — P1-GLOBAL-COMMAND.
//
// The Today page's one-line narrative headline, built PURE from data the
// page has already loaded at ISR regeneration: the India index changes (the
// server price snapshot through the ONE sourced-rows builder, tickerRowFace),
// the USD/INR rate when the same snapshot carries it, and the freshest
// market/finance headline of the news store.
//
// Honesty contract (Rules 3/16, FD-15): every clause needs a SOURCED
// observation — a row without a source or without a disclosed change
// contributes nothing. No clause is ever invented; when no input is
// observed the neutral line renders. Index levels are POINTS: no currency
// symbol is ever attached to an index clause. Pure: no clock, no I/O.
import type { TickerRowFace } from "@/lib/markets/sourcedRow";

export interface HeroClauseInput {
  label: string;
  face: TickerRowFace | null | undefined;
}

export interface HeroHeadlineInput {
  /** India index rows; a clause renders only for an observed change. */
  indices?: HeroClauseInput[] | null;
  /** The USD/INR face (tickerRowFace with usd:false — the value is INR per USD). */
  usdInr?: TickerRowFace | null;
  /** The top live headline of the news store, when one exists. */
  headline?: { headline: string; source: string } | null;
}

export interface HeroClause {
  text: string;
  /** "Source name · IST stamp" — the observation each number comes from. */
  attribution: string;
}

export interface HeroHeadline {
  text: string;
  clauses: HeroClause[];
}

/** Rendered when nothing is observed — never a plausible guess. */
export const HERO_NEUTRAL_LINE =
  "No live market observations are available yet — nothing is estimated in the meantime.";

/** A face contributes a clause only with a sourced value AND a disclosed change. */
function hasChange(face: TickerRowFace | null | undefined): face is TickerRowFace {
  return !!face && face.value !== "—" && face.change !== "—";
}

/** P1: build the hero headline. Pure; each clause dropped when its input is unavailable. */
export function buildHeroHeadline(input: HeroHeadlineInput): HeroHeadline {
  const clauses: HeroClause[] = [];
  for (const row of input.indices ?? []) {
    if (!row || !hasChange(row.face)) continue;
    clauses.push({ text: `${row.label} ${row.face.change}`, attribution: row.face.attribution });
  }
  if (hasChange(input.usdInr)) {
    const f = input.usdInr;
    clauses.push({ text: `USD/INR ₹${f.value} ${f.change}`, attribution: f.attribution });
  }
  const top = input.headline?.headline?.trim() ?? "";
  if (top) {
    const source = (input.headline?.source ?? "").trim();
    clauses.push({
      text: `Top story: “${top}” — ${source || "source not disclosed"}`,
      attribution: source ? `${source} (news headline)` : "news headline · source not disclosed",
    });
  }
  if (clauses.length === 0) return { text: HERO_NEUTRAL_LINE, clauses: [] };
  return { text: clauses.map((c) => c.text).join(" · "), clauses };
}

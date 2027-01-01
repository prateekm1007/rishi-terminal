/**
 * Headline + deck for the Sectors and Global tabs (token:
 * pulse-remove-legacy-board). The locked design gives every tab a derived
 * headline and a deck; Overview already computes its own
 * (lib/pulse/overviewStory). These two are derived the same way — from
 * OBSERVED day changes only:
 *
 *   - the mockup's exemplar sentences are never typed in;
 *   - a missing observation withholds its clause ("… is not observed right
 *     now") instead of borrowing a number (C35/C36: null is a real value,
 *     never zero);
 *   - counts are stated with their universe ("7 of 8 world indices
 *     observed"), so a partial snapshot never reads as a full one.
 */
import { signedPct } from "./overviewStory";

/** One tracked row: a display name and its observed day change (null = not observed). */
export interface NamedChange {
  name: string;
  changePct: number | null;
}

export interface TabStory {
  headline: string;
  deck: string;
}

interface SignCounts {
  advancing: number;
  declining: number;
  flat: number;
  /** rows without a finite observed change */
  unobserved: number;
  /** every row handed in — the stated universe */
  total: number;
  observed: number;
  /** the largest observed change, null when nothing is observed */
  leader: NamedChange | null;
  /** the smallest observed change, null when nothing is observed */
  laggard: NamedChange | null;
}

function finite(v: number | null | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function signCounts(rows: readonly NamedChange[]): SignCounts {
  let advancing = 0;
  let declining = 0;
  let flat = 0;
  let unobserved = 0;
  let leader: NamedChange | null = null;
  let laggard: NamedChange | null = null;
  for (const row of rows) {
    const p = finite(row.changePct);
    if (p === null) {
      unobserved += 1;
      continue;
    }
    if (p > 0) advancing += 1;
    else if (p < 0) declining += 1;
    else flat += 1;
    const named: NamedChange = { name: row.name, changePct: p };
    if (leader === null || p > (leader.changePct as number)) leader = named;
    if (laggard === null || p < (laggard.changePct as number)) laggard = named;
  }
  return {
    advancing,
    declining,
    flat,
    unobserved,
    total: rows.length,
    observed: advancing + declining + flat,
    leader,
    laggard,
  };
}

function subject(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function agree(n: number, pluralVerb: string, singularVerb: string): string {
  return n === 1 ? singularVerb : pluralVerb;
}

function capitalize(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

/** "a and b" / "a, b and c". */
function joinAnd(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** The count sentence a deck opens with — the universe is named once, every
 *  gap is named ("5 world indices advance and 2 decline — 7 of 8 observed"). */
function countClause(c: SignCounts, one: string, many: string): string {
  // each clause is a count + verb; the FIRST clause named carries the universe
  const clauses: Array<{ n: number; verb: string }> = [];
  if (c.advancing > 0) clauses.push({ n: c.advancing, verb: agree(c.advancing, "advance", "advances") });
  if (c.declining > 0) clauses.push({ n: c.declining, verb: agree(c.declining, "decline", "declines") });
  if (c.flat > 0) clauses.push({ n: c.flat, verb: agree(c.flat, "are", "is") + " unchanged" });
  if (c.unobserved > 0) clauses.push({ n: c.unobserved, verb: agree(c.unobserved, "carry", "carries") + " no observed change" });
  const parts = clauses.map((cl, i) => (i === 0 ? `${cl.n} ${cl.n === 1 ? one : many} ${cl.verb}` : `${cl.n} ${cl.verb}`));
  return `${joinAnd(parts)} — ${c.observed} of ${c.total} observed`;
}

/**
 * The headline for one universe of rows. Callers handle the nothing-observed
 * case (its wording names what is missing).
 */
function headlineFor(c: SignCounts, one: string, many: string): string {
  if (c.advancing === 0 && c.declining === 0) {
    return `No ${one} moved on the observed snapshot`;
  }
  if (c.declining === 0) {
    return `${(c.leader as NamedChange).name} leads ${subject(c.advancing, one, many)} higher`;
  }
  if (c.advancing === 0) {
    return `${(c.laggard as NamedChange).name} leads ${subject(c.declining, one, many)} lower`;
  }
  return `${(c.leader as NamedChange).name} leads ${subject(c.advancing, one, many)} higher while ${
    (c.laggard as NamedChange).name
  } lags`;
}

const SECTOR_ONE = "NSE sector";
const SECTOR_MANY = "NSE sectors";
const WORLD_ONE = "world index";
const WORLD_MANY = "world indices";

/**
 * The Sectors tab's story. Hand in the SECTOR rows only — the NIFTY 50
 * benchmark is never a sector and is excluded by the caller (the tab already
 * filters it); the deck says so.
 */
export function sectorsStory(sectorRows: readonly NamedChange[]): TabStory {
  const c = signCounts(sectorRows);
  if (c.observed === 0) {
    return {
      headline: "No sector move is observed in the current payload",
      deck:
        "Nothing is estimated — the sector counts, the rotation map and the table render as observations land. " +
        "NIFTY 50 is the benchmark and is never counted as a sector.",
    };
  }
  const leader = c.leader as NamedChange;
  const laggard = c.laggard as NamedChange;
  const moves =
    leader.name === laggard.name
      ? `${leader.name} ${signedPct(leader.changePct)}`
      : `${leader.name} ${signedPct(leader.changePct)} · ${laggard.name} ${signedPct(laggard.changePct)}`;
  return {
    headline: headlineFor(c, SECTOR_ONE, SECTOR_MANY),
    deck: `${capitalize(countClause(c, "NSE sector index", "NSE sector indices"))}. ${moves}. NIFTY 50 is the benchmark, never counted as a sector; every figure is an observed value.`,
  };
}

export interface GlobalStoryInput {
  /** the world-index roster with each observed day change */
  world: readonly NamedChange[];
  /** the tracked crypto roster with each observed day change */
  crypto: readonly NamedChange[];
  /** the observed USD/INR quote — the one FX level the deck quotes */
  usdInr: { spot: number | null; changePct: number | null };
}

/** The Global tab's story — world indices lead; crypto and USD/INR follow as their own clauses. */
export function globalStory(input: GlobalStoryInput): TabStory {
  const w = signCounts(input.world);
  const c = signCounts(input.crypto);
  const fx = input.usdInr;
  const fxClause =
    finite(fx.spot) !== null
      ? `USD/INR ${(fx.spot as number).toFixed(4)}${
          finite(fx.changePct) !== null ? ` (${signedPct(fx.changePct)})` : ""
        }`
      : "USD/INR is not observed right now";
  const cryptoClause =
    c.observed === 0
      ? "No crypto day change is observed in the current snapshot"
      : `${c.advancing} of ${c.observed} crypto assets with an observed change ${agree(c.advancing, "move", "moves")} higher${
          c.unobserved > 0 ? ` (${c.unobserved} unobserved)` : ""
        }`;
  if (w.observed === 0) {
    return {
      headline: "World markets are not observed in the current snapshot",
      deck: `No world-index day change is observed right now — nothing is estimated. ${cryptoClause}. ${fxClause}.`,
    };
  }
  return {
    headline: headlineFor(w, WORLD_ONE, WORLD_MANY),
    deck: `${capitalize(countClause(w, WORLD_ONE, WORLD_MANY))}. ${cryptoClause}. ${fxClause}. Every figure carries its own observation stamp — nothing is estimated.`,
  };
}

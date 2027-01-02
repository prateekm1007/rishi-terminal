// lib/stocksUnified/v9.ts — the registry-bound half of the Stocks 900-stock
// blueprint (founder order 2027-01-02): persona grouping and the five-field
// Rishi Wisdom answer. SERVER routes and tests only — it reads the persona
// registry (large prompt text) and must never enter a client chunk. The pure,
// client-safe rules live in ./insights and ./savedScreens and are re-exported
// here so existing import paths keep working.
import { CANONICAL_PERSONAS } from "@/lib/chat/registry";
import { clampScore1dp, formatInr } from "./contract";
import { buildXray, peerQuadrant } from "./insights";
import type { SuDossierBundle, SuPersonaRow } from "./types";

export * from "./insights";
export type { SuPersonaRow };

type MaybeNum = number | null | undefined;
function isNum(v: MaybeNum): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
const UNAVAILABLE = "UNAVAILABLE";
/** One decimal place with a unit, or the explicit word — never NaN, 0 or a guess. */
function metric(v: MaybeNum, unit = "", digits = 1): string {
  return isNum(v) ? `${v.toFixed(digits)}${unit}` : UNAVAILABLE;
}
/** Up to two decimals, trailing zeros dropped (`0.30` → `0.3`). */
function ratio(v: MaybeNum, unit = "x"): string {
  return isNum(v) ? `${Number(v.toFixed(2))}${unit}` : UNAVAILABLE;
}
// Saved screens live in ./savedScreens (no registry import — safe for a client chunk).
export { parseSavedScreens, serializeSavedScreens, SAVED_SCREENS_KEY, SAVED_SCREENS_MAX, type SavedScreen } from "./savedScreens";

// ---------------------------------------------------------------------------
// Rishi Wisdom Council — the five-field answer (spec §5), assembled from the
// instrument's OWN bundle. Deterministic: nothing here calls a model, so a
// reply can only state what the bundle carries and marks the rest UNAVAILABLE.
// ---------------------------------------------------------------------------

export type PersonaGroup = "India" | "Global";
export type WisdomGroup = "All" | PersonaGroup;

/** The registry is the one owner of a persona's origin; "Bharat" is displayed as the spec's "India". */
export function personaGroup(id: string): PersonaGroup | null {
  const persona = CANONICAL_PERSONAS.find((p) => p.id === id);
  if (!persona || !persona.origin) return null;
  return persona.origin === "Bharat" ? "India" : "Global";
}

export const WISDOM_LIMITATIONS =
  "Educational analytical lens: a published equity framework applied to this stock's own data snapshot. Not investment advice, and not authored, reviewed or endorsed by any named individual. Values the feed does not carry are marked UNAVAILABLE.";

export interface WisdomCard {
  name: string;
  group: PersonaGroup;
  title: string;
  score: number | null;
  answer: string;
  framework: string;
  methodology: string;
  inputs_used: string;
  evidence_cited: string;
  clear_limitations: string;
}

export interface WisdomAnswer {
  mode: "single" | "council";
  instrument_id: string;
  symbol: string;
  speaker: string;
  answer: string;
  /** 1 · Framework */
  framework: string;
  /** 2 · Methodology */
  methodology: string;
  /** 3 · Inputs Used */
  inputs_used: string;
  /** 4 · Evidence Cited */
  evidence_cited: string;
  /** 5 · Clear Limitations */
  clear_limitations: string;
  council_cards: WisdomCard[] | null;
}

export interface WisdomRequest {
  mode: "single" | "council";
  personaId: string | null;
  group: WisdomGroup;
  question: string;
}

type WisdomBundle = Pick<SuDossierBundle, "instrument" | "quote" | "fundamentals" | "financials" | "peers" | "rishi">;

function inputsUsed(b: WisdomBundle): string {
  const f = b.fundamentals;
  const parts = [
    `${b.instrument.symbol} price ${isNum(b.quote.value) ? formatInr(b.quote.value) : UNAVAILABLE}`,
    `P/E ${metric(f.pe, "x")}`,
    `ROE ${metric(f.roe, "%")}`,
    `ROCE ${metric(f.roce, "%")}`,
    `D/E ${ratio(f.de)}`,
    `52W pos ${metric(b.quote.pos52, "%")}`,
  ];
  if (b.financials?.qoqProfit) parts.push(`QoQ net profit ${b.financials.qoqProfit}`);
  return `${parts.join(", ")}.`;
}

function evidenceCited(b: WisdomBundle): string {
  const q = b.quote;
  const f = b.fundamentals;
  return `${b.instrument.instrument_id} · Quote: ${q.provider ?? UNAVAILABLE} (${q.freshness} · ${q.value_type}, observed ${q.observed_at ?? UNAVAILABLE}) · Fundamentals: ${f.freshness} / ${f.value_type}.`;
}

function peerText(b: WisdomBundle): string {
  const q = peerQuadrant(b.peers);
  return q ? ` Peer median (of ${q.points.length} securities): P/E ${metric(q.medianPe, "x")}, ROE ${metric(q.medianRoe, "%")}.` : "";
}

function lensText(b: WisdomBundle, p: SuPersonaRow, question: string): string {
  const f = b.fundamentals;
  const q = b.quote;
  const x = f.value_type === "Observed" ? buildXray({ roe: f.roe, pe: f.pe, de: f.de, pos52: q.pos52 }) : null;
  const needle = question.toLowerCase();
  const score = p.score !== null ? `${p.score}/100` : UNAVAILABLE;
  const head = `Under the ${p.title} framework, ${b.instrument.symbol} reads ${score}`;
  if (/(risk|red flag|downside|watch|danger)/.test(needle)) {
    const watch = x ? x.cons.join(" ") : "Watchouts cannot be derived — fundamentals are not observed for this instrument.";
    return `${head}. ${watch}${b.financials?.qoqProfit ? ` Latest quarter net profit moved ${b.financials.qoqProfit} QoQ.` : ""}`;
  }
  if (/(peer|roe|efficien|compare|compet)/.test(needle)) {
    return `${head}: ROE ${metric(f.roe, "%")} and ROCE ${metric(f.roce, "%")} with D/E ${ratio(f.de)}.${peerText(b)}`;
  }
  if (/(52|low|high|entry|accumul|range)/.test(needle)) {
    return isNum(q.value) && isNum(q.low52) && isNum(q.high52)
      ? `${head}. At ${formatInr(q.value)}, ${b.instrument.symbol} sits at ${metric(q.pos52, "%")} of its 52-week range (${formatInr(q.low52)} – ${formatInr(q.high52)}).`
      : `${head}. The 52-week range is ${UNAVAILABLE} for this instrument.`;
  }
  return `${head}: ROE ${metric(f.roe, "%")} with P/E ${metric(f.pe, "x")} and D/E ${metric(f.de, "x", 2)}.${peerText(b)}${b.financials?.qoqProfit ? ` Latest quarter net profit moved ${b.financials.qoqProfit} QoQ.` : ""}`;
}

function card(b: WisdomBundle, p: SuPersonaRow, question: string): WisdomCard {
  return {
    name: p.name,
    group: p.group,
    title: p.title,
    score: clampScore1dp(p.score),
    answer: lensText(b, p, question),
    framework: `${p.name} · ${p.title}`,
    methodology: p.methodology,
    inputs_used: inputsUsed(b),
    evidence_cited: evidenceCited(b),
    clear_limitations: WISDOM_LIMITATIONS,
  };
}

/**
 * P0-1 instrument isolation: the answer is built ONLY from this bundle's own
 * evaluated persona rows. No evaluated rows, or none visible under the group
 * filter, returns null — the surface keeps its UNAVAILABLE state; it never
 * falls back to another instrument's stalwarts or to a nominal roster.
 */
export function buildWisdomAnswer(b: WisdomBundle, req: WisdomRequest): WisdomAnswer | null {
  const rows = (b.rishi.persona_rows ?? []).filter((p) => p.score !== null && personaGroup(p.id) !== null);
  const visible = req.group === "All" ? rows : rows.filter((p) => p.group === req.group);
  if (visible.length === 0) return null;

  if (req.mode === "single") {
    const persona = req.personaId ? visible.find((p) => p.id === req.personaId) ?? null : (visible[0] ?? null);
    if (!persona) return null;
    return {
      mode: "single",
      instrument_id: b.instrument.instrument_id,
      symbol: b.instrument.symbol,
      speaker: `${persona.name} (${persona.group} · ${persona.score !== null ? persona.score : UNAVAILABLE}/100)`,
      answer: lensText(b, persona, req.question),
      framework: `${persona.name} · ${persona.title}`,
      methodology: persona.methodology,
      inputs_used: inputsUsed(b),
      evidence_cited: evidenceCited(b),
      clear_limitations: WISDOM_LIMITATIONS,
      council_cards: null,
    };
  }

  const scored = visible.filter((p) => p.score !== null);
  const top = scored.reduce<WisdomBundle["rishi"]["persona_rows"][number] | null>((a, c) => (a === null || (c.score ?? -1) > (a.score ?? -1) ? c : a), null);
  const low = scored.reduce<WisdomBundle["rishi"]["persona_rows"][number] | null>((a, c) => (a === null || (c.score ?? 101) < (a.score ?? 101) ? c : a), null);
  const range = top && low && top.score !== null && low.score !== null
    ? ` ${top.name} reads highest (${top.score}/100); ${low.name} most cautious (${low.score}/100).`
    : "";
  return {
    mode: "council",
    instrument_id: b.instrument.instrument_id,
    symbol: b.instrument.symbol,
    speaker: `Full Council (${visible.length} evaluated)`,
    answer: `Full Council on ${b.instrument.symbol} — ${visible.length} evaluated frameworks, shown side by side so disagreement stays visible.${range} Scores are each framework's own and are not blended.`,
    framework: `Multi-framework council comparison (${req.group})`,
    methodology: `Each framework's published scoring formula applied to the same ${b.instrument.symbol} snapshot, side by side.`,
    inputs_used: inputsUsed(b),
    evidence_cited: evidenceCited(b),
    clear_limitations: WISDOM_LIMITATIONS,
    council_cards: visible.map((p) => card(b, p, req.question)),
  };
}

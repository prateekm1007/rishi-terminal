// lib/stocksUnified/types.ts — wire types for the stocks-unified-v2 API
// contracts (spec §3 A–F). Pure types: imported by the route handlers (server)
// and, type-only, by the dossier/snippet UI (client). Field names are
// snake_case to match the prototype's `renderDetail()` consumer exactly.

import type { SuFreshness, SuPeer, SuReplayRow, SuTimeframe, SuValueType } from "./contract";
import type { ScreenerMedians } from "./insights";
export type { ScreenerMedians };

export interface SuInstrument {
  instrument_id: string;
  symbol: string;
  name: string;
  exchange: string;
  isin: string | null;
  sector: string;
  identity_status: string;
  identity_source: string;
}

export interface SuQuote {
  value: number | null;
  prevClose: number | null;
  chg: number | null;
  chgPct: number | null;
  low52: number | null;
  high52: number | null;
  pos52: number | null;
  volume: number | null;
  provider: string | null;
  freshness: SuFreshness;
  value_type: SuValueType;
  observed_at: string | null;
  age: string | null;
  expiry: string | null;
}

// §3A — opening screener list
export interface SuScreenerRow {
  instrument_id: string;
  symbol: string;
  name: string;
  exchange: string;
  isin: string | null;
  sector: string;
  price: number | null;
  chgPct: number | null;
  pe: number | null;
  roe: number | null;
  pos52: number | null;
  mktCapCr: number | null;
  hasFullCharts: boolean;
  /** The fundamentals' data quality for THIS row (seed rows are never screened as observed — C29). */
  data_quality: "live" | "delayed" | "seed" | "missing";
  freshness: SuFreshness;
  value_type: SuValueType;
  observed_at: string | null;
}

export interface SuScreenerResponse {
  total: number;
  page: number;
  limit: number;
  sectors: { key: string; count: number }[];
  rows: SuScreenerRow[];
  /** v9 §3.4 — medians over the FILTERED set, each with its own coverage. */
  filtered_medians: ScreenerMedians;
  generated_at: string;
}

// §3B — quick snippet drawer
export interface SuSnippet {
  instrument: SuInstrument;
  deck: string;
  quote: SuQuote;
  metrics: {
    pe: number | null;
    roe: number | null;
    roce: number | null;
    mktCapCr: number | null;
    state: "live" | "seed" | "unavailable";
  };
  capabilities: {
    hasChart: boolean;
    /** Declared, not yet verified against bars — the bundle reports the verified list. */
    timeframes: SuTimeframe[];
    timeframesVerified: false;
    hasReplay: boolean;
    /** null = not probed (the only source is a slow scrape; the snippet path never triggers one). */
    hasFinancials: boolean | null;
    hasPeers: boolean;
    peerCount: number;
    chatEnabled: boolean;
  };
  generated_at: string;
}

// §3C — full dossier bundle
/** One evaluated framework (v9 §4 tab 6 / §5 council). `score` is the engine's own clamped value or null when not scored. */
export interface SuPersonaRow {
  id: string;
  group: "India" | "Global";
  name: string;
  initials: string;
  title: string;
  score: number | null;
  /** The registry's published scoring formula — never invented prose. */
  methodology: string;
  lens: string;
}

export interface SuTimeframeTechnicals {
  rsi: number | null;
  adx: number | null;
  macd: number | null;
  vwap: number | null;
  gap: string;
  cadence: string;
  status: SuFreshness;
  bars: number;
}

export interface SuBar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
  sma20: number | null;
  vwap: number | null;
}

export interface SuEvidenceRow {
  section: string;
  metric: string;
  value: string;
  provider: string | null;
  freshness: SuFreshness;
  value_type: SuValueType;
  observed_at: string | null;
  note: string;
}

export interface SuDossierBundle {
  instrument: SuInstrument;
  deck: string;
  quote: SuQuote;
  sma20: number | null;
  chart: {
    status: SuFreshness;
    unavailable_reason: string | null;
    by_timeframe: Partial<Record<SuTimeframe, SuTimeframeTechnicals>>;
    default_timeframe: SuTimeframe | null;
    anchoredBars: SuBar[];
    replayBars: null;
  };
  fundamentals: {
    pe: number | null;
    pb: number | null;
    roe: number | null;
    roce: number | null;
    de: number | null;
    opm: number | null;
    fcfYield: number | null;
    mktCapCr: number | null;
    freshness: SuFreshness;
    value_type: SuValueType;
  };
  financials: { note: string; quarters: [string, number][]; opmLatest: number | null; qoqProfit: string | null; status: SuFreshness } | null;
  shareholding: { asOf: string; promoter: number; dii: number; fii: number; public: number; trend: [string, number][]; status: SuFreshness } | null;
  peers: SuPeer[];
  peers_comparable: boolean;
  rishi: {
    wisdom: { scores: [string, number][] };
    /** v9: the frameworks actually EVALUATED on this instrument's observed data — the count shown is this list's length (FD-36). Empty on seed data. */
    persona_rows: SuPersonaRow[];
    status: SuFreshness;
    note: string;
  };
  evidence: SuEvidenceRow[];
  capabilities: { timeframes: SuTimeframe[]; hasReplay: boolean; chatEnabled: boolean };
  generated_at: string;
}

// §3D — per-timeframe OHLCV bars
export interface SuBarsResponse {
  instrument_id: string;
  tf: SuTimeframe;
  status: SuFreshness;
  source: "yahoo" | null;
  observed_at: number | null;
  bars: SuBar[];
  unavailable_reason: string | null;
}

// §3E — intraday replay
export interface SuReplayResponse {
  instrument_id: string;
  interval: "10m";
  source: "delayed" | "unavailable";
  rows: SuReplayRow[];
  unavailable_reason: string | null;
}

export type SuChatGateResponse = { allowed: true; symbol: string } | { error: "INSUFFICIENT_HISTORY"; message: string };

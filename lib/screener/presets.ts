export interface ScreenerPreset {
  id: string;
  name: string;
  emoji: string;
  description: string;
  rishi: string;
  filters: ScreenerFilters;
}

export interface ScreenerFilters {
  minPE?: number;
  maxPE?: number;
  minROE?: number;
  maxROE?: number;
  minMarketCap?: number;
  maxMarketCap?: number;
  minDE?: number;
  maxDE?: number;
  minRevCAGR?: number;
  sectors?: string[];
  excludeSectors?: string[];
}

export const SCREENER_PRESETS: ScreenerPreset[] = [
  {
    id: "jhunjhunwala",
    name: "Jhunjhunwala Mode",
    emoji: "🦁",
    description: "High conviction multibaggers — strong ROE, reasonable valuation, India growth story",
    rishi: "Rakesh Jhunjhunwala",
    filters: { minROE: 18, minRevCAGR: 12, maxPE: 35, maxDE: 1.5, minMarketCap: 5000 },
  },
  {
    id: "damani",
    name: "Damani Mode",
    emoji: "🧘",
    description: "Conservative compounders — fortress balance sheet, predictable cash flows",
    rishi: "Radhakishan Damani",
    filters: { minROE: 20, maxDE: 0.5, maxPE: 30, minMarketCap: 10000 },
  },
  {
    id: "buffett",
    name: "Buffett Mode",
    emoji: "🎩",
    description: "Wonderful businesses at fair prices — wide moat, owner earnings",
    rishi: "Warren Buffett",
    filters: { minROE: 15, maxPE: 25, maxDE: 0.8, minRevCAGR: 8, minMarketCap: 20000 },
  },
  {
    id: "graham",
    name: "Graham Mode",
    emoji: "📘",
    description: "Deep value — low PE, low PB, margin of safety",
    rishi: "Benjamin Graham",
    filters: { maxPE: 15, minROE: 10, maxDE: 1.0 },
  },
  {
    id: "lynch",
    name: "Lynch Mode",
    emoji: "🚀",
    description: "Growth at reasonable price — tenbagger potential, PEG < 1",
    rishi: "Peter Lynch",
    filters: { minRevCAGR: 20, maxPE: 30, minROE: 15, minMarketCap: 1000, maxMarketCap: 50000 },
  },
  {
    id: "pharma_short",
    name: "Pharma Deterioration Mode",
    emoji: "💊",
    description: "Pharma deterioration screen — USFDA warnings, overvaluation, patent cliffs",
    rishi: "Jim Chanos",
    filters: { minPE: 35, maxROE: 12, sectors: ["Pharma"] },
  },
  {
    id: "growth_trap",
    name: "Growth Trap Mode",
    emoji: "⚠️",
    description: "Overvalued growth stories — high PE, negative FCF, narrative over reality",
    rishi: "Jim Chanos",
    filters: { minPE: 50, maxROE: 10 },
  },
  {
    id: "smallcap_gem",
    name: "Smallcap Gem Mode",
    emoji: "💎",
    description: "Undiscovered compounders — high ROE, strong growth, sub 10K Cr",
    rishi: "Ashish Kacholia",
    filters: { maxMarketCap: 10000, minROE: 20, minRevCAGR: 18, maxDE: 1.0 },
  },
];

/**
 * W1.6 (master brief PR-W1): a stated bound EXCLUDES rows whose bounded
 * field is unknown. The pre-fix comparisons used raw JS coercion —
 * `null > maxPE` is false, so a null-PE row silently PASSED every max
 * bound (and a null D/E passed maxDE): "unknown" was read as "satisfies
 * the screen". Constitution C34/C20: an unobserved field must never
 * satisfy a predicate over that field; non-finite values (NaN/Infinity)
 * fail bounds the same way. Rows are excluded only on fields the preset
 * actually bounds — unbounded fields (incl. null) pass as before.
 */
function failsBound(value: unknown, bound: number | undefined, kind: "min" | "max"): boolean {
  if (bound === undefined) return false;
  if (typeof value !== "number" || !Number.isFinite(value)) return true;
  return kind === "min" ? value < bound : value > bound;
}

export function applyFilters(stocks: any[], filters: ScreenerFilters): any[] {
  return stocks.filter(s => {
    if (failsBound(s.pe, filters.minPE, "min")) return false;
    if (failsBound(s.pe, filters.maxPE, "max")) return false;
    if (failsBound(s.roe, filters.minROE, "min")) return false;
    if (failsBound(s.roe, filters.maxROE, "max")) return false;
    if (failsBound(s.mktcap, filters.minMarketCap, "min")) return false;
    if (failsBound(s.mktcap, filters.maxMarketCap, "max")) return false;
    if (failsBound(s.de, filters.minDE, "min")) return false;
    if (failsBound(s.de, filters.maxDE, "max")) return false;
    if (failsBound(s.revcagr, filters.minRevCAGR, "min")) return false;
    if (filters.sectors && !filters.sectors.includes(s.sector)) return false;
    if (filters.excludeSectors && filters.excludeSectors.includes(s.sector)) return false;
    return true;
  });
}
// S0G-1: static seed rows carry NO feed. Price-like fields are null
// (unavailable), never invented levels. COMMODITIES below follows the
// same rule (S0G-2): FD-23 was superseded by Stage 0.1 (2026-12-24), so
// commodity seed rows carry null numerics and scorers return score: null
// until a feed observes them.
export interface IndexData {
  symbol: string;
  name: string;
  flag: string;
  value: number | null;
  change: number | null;
  changePct: number | null;
  high52w: number | null;
  low52w: number | null;
  pe?: number | null;
  country?: string;
}

export interface CommodityData {
  symbol: string;
  name: string;
  emoji: string;
  category: string;
  price: number | null;
  unit: string;
  change: number | null;
  changePct: number | null;
  high52w: number | null;
  low52w: number | null;
  
  // ── Commodity-Specific Metrics ──
  contango?: number | null;           // % (positive = contango, negative = backwardation)
  supercyclePhase?: 'early' | 'mid' | 'late' | 'decline';
  supercycleScore?: number | null;    // 0-100 (Jim Rogers lens)
  inventoryDays?: number | null;      // Days of supply
  inventoryVs5YAvg?: number | null;   // % vs 5-year average (-20 = 20% below avg)
  productionCost?: number | null;     // Breakeven price in same unit
  costMargin?: number | null;         // % above production cost
  seasonalityIndex?: number | null;   // 0-100 (100 = peak season strength)
  usdCorrelation?: number | null;     // -1 to 1 (negative = inverse to DXY)
}

export const INDIAN_INDEXES: IndexData[] = [
  { symbol: 'NIFTY50', name: 'NIFTY 50', flag: '🇮🇳', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'SENSEX', name: 'SENSEX', flag: '🇮🇳', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'NIFTYBANK', name: 'NIFTY Bank', flag: '🇮🇳', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'NIFTYIT', name: 'NIFTY IT', flag: '🇮🇳', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'NIFTYFMCG', name: 'NIFTY FMCG', flag: '🇮🇳', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'NIFTYPHARMA', name: 'NIFTY Pharma', flag: '🇮🇳', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'NIFTYAUTO', name: 'NIFTY Auto', flag: '🇮🇳', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'NIFTYMETAL', name: 'NIFTY Metal', flag: '🇮🇳', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'NIFTYREALTY', name: 'NIFTY Realty', flag: '🇮🇳', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'INDIAVIX', name: 'India VIX', flag: '🇮🇳', value: null, change: null, changePct: null, high52w: null, low52w: null },
];

export const FOREIGN_INDEXES: IndexData[] = [
  { symbol: 'SPX', name: 'S&P 500', flag: '🇺🇸', country: 'USA', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'DJI', name: 'Dow Jones', flag: '🇺🇸', country: 'USA', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'IXIC', name: 'NASDAQ', flag: '🇺🇸', country: 'USA', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'FTSE', name: 'FTSE 100', flag: '🇬🇧', country: 'UK', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'DAX', name: 'DAX', flag: '🇩🇪', country: 'Germany', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'CAC', name: 'CAC 40', flag: '🇫🇷', country: 'France', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'N225', name: 'Nikkei 225', flag: '🇯🇵', country: 'Japan', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'HSI', name: 'Hang Seng', flag: '🇭🇰', country: 'Hong Kong', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'SSEC', name: 'Shanghai Composite', flag: '🇨🇳', country: 'China', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'KOSPI', name: 'KOSPI', flag: '🇰🇷', country: 'South Korea', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'ASX', name: 'ASX 200', flag: '🇦🇺', country: 'Australia', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'TSX', name: 'TSX Composite', flag: '🇨🇦', country: 'Canada', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'BOVESPA', name: 'BOVESPA', flag: '🇧🇷', country: 'Brazil', value: null, change: null, changePct: null, high52w: null, low52w: null, pe: null },
  { symbol: 'VIX', name: 'VIX (Fear Index)', flag: '🇺🇸', country: 'USA', value: null, change: null, changePct: null, high52w: null, low52w: null },
];

export const COMMODITIES: CommodityData[] = [
  {
    symbol: 'GOLD',
    name: 'Gold',
    emoji: '🥇',
    category: 'Precious Metals',
    price: null,
    unit: '$/oz',
    change: null,
    changePct: null,
    high52w: null,
    low52w: null,
    contango: null,              // Slight backwardation (safe-haven demand)
    supercyclePhase: 'mid',
    supercycleScore: null,         // Jim Rogers: Mid-cycle strength
    inventoryDays: null,           // COMEX warehouse stocks
    inventoryVs5YAvg: null,       // 12% below 5Y average
    productionCost: null,        // Global all-in sustaining cost
    costMargin: null,            // 43% above production cost
    seasonalityIndex: null,        // Moderate seasonal strength
    usdCorrelation: null        // Strong inverse correlation to USD
  },
  { symbol: 'SILVER', name: 'Silver', emoji: '🥈', category: 'Precious Metals', price: null, unit: '$/oz', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'mid', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  { symbol: 'PLATINUM', name: 'Platinum', emoji: '⚪', category: 'Precious Metals', price: null, unit: '$/oz', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'decline', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  { symbol: 'PALLADIUM', name: 'Palladium', emoji: '⚫', category: 'Precious Metals', price: null, unit: '$/oz', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'decline', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  {
    symbol: 'WTI',
    name: 'Crude Oil WTI',
    emoji: '🛢️',
    category: 'Energy',
    price: null,
    unit: '$/bbl',
    change: null,
    changePct: null,
    high52w: null,
    low52w: null,
    contango: null,               // Contango (oversupply signal)
    supercyclePhase: 'decline',
    supercycleScore: null,         // Jim Rogers: Late cycle weakness
    inventoryDays: null,           // US commercial crude stocks
    inventoryVs5YAvg: null,         // 8% above 5Y average
    productionCost: null,          // US shale breakeven
    costMargin: null,            // 32% above breakeven
    seasonalityIndex: null,        // Moderate demand season
    usdCorrelation: null        // Inverse correlation to USD
  },
  { symbol: 'BRENT', name: 'Brent Crude', emoji: '🛢️', category: 'Energy', price: null, unit: '$/bbl', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'decline', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  { symbol: 'NATGAS', name: 'Natural Gas', emoji: '🔥', category: 'Energy', price: null, unit: '$/MMBtu', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'early', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  { symbol: 'COPPER', name: 'Copper', emoji: '🔶', category: 'Base Metals', price: null, unit: '$/ton', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'mid', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  { symbol: 'ALUMINUM', name: 'Aluminum', emoji: '🟡', category: 'Base Metals', price: null, unit: '$/ton', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'mid', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  { symbol: 'ZINC', name: 'Zinc', emoji: '⬛', category: 'Base Metals', price: null, unit: '$/ton', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'mid', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  {
    symbol: 'WHEAT',
    name: 'Wheat',
    emoji: '🌾',
    category: 'Agriculture',
    price: null,
    unit: '$/bu',
    change: null,
    changePct: null,
    high52w: null,
    low52w: null,
    contango: null,               // Contango (harvest pressure)
    supercyclePhase: 'early',
    supercycleScore: null,         // Jim Rogers: Early cycle potential
    inventoryDays: null,           // Global ending stocks
    inventoryVs5YAvg: null,        // 5% below 5Y average
    productionCost: null,         // US Great Plains production cost
    costMargin: null,            // 25% above production cost
    seasonalityIndex: null,        // Strong seasonal demand (planting season)
    usdCorrelation: null        // Moderate inverse USD correlation
  },
  { symbol: 'CORN', name: 'Corn', emoji: '🌽', category: 'Agriculture', price: null, unit: '$/bu', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'early', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  { symbol: 'SOYBEAN', name: 'Soybeans', emoji: '🫘', category: 'Agriculture', price: null, unit: '$/bu', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'early', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  { symbol: 'COTTON', name: 'Cotton', emoji: '☁️', category: 'Agriculture', price: null, unit: '$/lb', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'early', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  { symbol: 'GOLDMCX', name: 'Gold MCX', emoji: '🥇', category: 'MCX India', price: null, unit: '/10g', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'mid', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  { symbol: 'SILVERMCX', name: 'Silver MCX', emoji: '🥈', category: 'MCX India', price: null, unit: '/kg', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'mid', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
  { symbol: 'CRUDEOILMCX', name: 'Crude Oil MCX', emoji: '🛢️', category: 'MCX India', price: null, unit: '/bbl', change: null, changePct: null, high52w: null, low52w: null, contango: null, supercyclePhase: 'decline', supercycleScore: null, inventoryDays: null, inventoryVs5YAvg: null, productionCost: null, costMargin: null, seasonalityIndex: null, usdCorrelation: null },
];

export function getMarketSummary() {
  // S0G audit (2026-12-25, C1): an unobserved universe must not present a
  // MEASURED ZERO. When no row in a group carries an observation, that
  // group's up/down counts are null (unavailable) — 0 is reserved for "all
  // observed rows moved down", a real measurement.
  const counted = <T extends { changePct: number | null }>(rows: T[], up: boolean) => {
    const observed = rows.filter(r => r.changePct !== null);
    if (observed.length === 0) return null;
    return observed.filter(r => (up ? r.changePct! > 0 : r.changePct! < 0)).length;
  };
  const indianUp = counted(INDIAN_INDEXES, true);
  const indianDown = counted(INDIAN_INDEXES, false);
  const foreignUp = counted(FOREIGN_INDEXES, true);
  const foreignDown = counted(FOREIGN_INDEXES, false);
  const commUp = counted(COMMODITIES, true);
  const commDown = counted(COMMODITIES, false);
  
  const nifty = INDIAN_INDEXES.find(i => i.symbol === 'NIFTY50');
  const sp500 = FOREIGN_INDEXES.find(i => i.symbol === 'SPX');
  const gold = COMMODITIES.find(c => c.symbol === 'GOLD');
  const crude = COMMODITIES.find(c => c.symbol === 'WTI');
  
  return { indianUp, indianDown, foreignUp, foreignDown, commUp, commDown, nifty, sp500, gold, crude };
}

// S0G-2: static seed rows carry NO feed. Numeric fields are null
// (unavailable), never invented prices.
export interface CryptoAsset {
  symbol: string;
  name: string;
  emoji: string;
  price: number | null;
  marketCap: number | null;
  volume24h: number | null;
  change24h: number | null;
  change7d: number | null;
  rsi: number | null;
  macd: string;
  moving200d: number | null;
  fromAth: number | null;
  sector: string;
}

export const CRYPTO_ASSETS: CryptoAsset[] = [
  { symbol: 'BTC', name: 'Bitcoin', emoji: '₿', price: null, marketCap: null, volume24h: null, change24h: null, change7d: null, rsi: null, macd: 'UNAVAILABLE', moving200d: null, fromAth: null, sector: 'Store of Value' },
  { symbol: 'ETH', name: 'Ethereum', emoji: '⟠', price: null, marketCap: null, volume24h: null, change24h: null, change7d: null, rsi: null, macd: 'UNAVAILABLE', moving200d: null, fromAth: null, sector: 'Smart Contract Platform' },
  { symbol: 'BNB', name: 'Binance Coin', emoji: '🔶', price: null, marketCap: null, volume24h: null, change24h: null, change7d: null, rsi: null, macd: 'UNAVAILABLE', moving200d: null, fromAth: null, sector: 'Exchange Token' },
  { symbol: 'SOL', name: 'Solana', emoji: '◎', price: null, marketCap: null, volume24h: null, change24h: null, change7d: null, rsi: null, macd: 'UNAVAILABLE', moving200d: null, fromAth: null, sector: 'Smart Contract Platform' },
  { symbol: 'ADA', name: 'Cardano', emoji: '₳', price: null, marketCap: null, volume24h: null, change24h: null, change7d: null, rsi: null, macd: 'UNAVAILABLE', moving200d: null, fromAth: null, sector: 'Smart Contract Platform' },
  { symbol: 'AVAX', name: 'Avalanche', emoji: '🔺', price: null, marketCap: null, volume24h: null, change24h: null, change7d: null, rsi: null, macd: 'UNAVAILABLE', moving200d: null, fromAth: null, sector: 'Smart Contract Platform' },
  { symbol: 'DOT', name: 'Polkadot', emoji: '⬤', price: null, marketCap: null, volume24h: null, change24h: null, change7d: null, rsi: null, macd: 'UNAVAILABLE', moving200d: null, fromAth: null, sector: 'Interoperability' },
  // Round-5 audit (finding 15): MATIC rebranded to POL (Sep 2024);
  // MKR rebranded to SKY (Sky, formerly MakerDAO). Live layer uses the
  // current CoinGecko ids (polygon-ecosystem-token, sky) — verified.
  { symbol: 'POL', name: 'Polygon', emoji: '⬡', price: null, marketCap: null, volume24h: null, change24h: null, change7d: null, rsi: null, macd: 'UNAVAILABLE', moving200d: null, fromAth: null, sector: 'Layer 2' },
  { symbol: 'LINK', name: 'Chainlink', emoji: '🔗', price: null, marketCap: null, volume24h: null, change24h: null, change7d: null, rsi: null, macd: 'UNAVAILABLE', moving200d: null, fromAth: null, sector: 'Oracle' },
  { symbol: 'UNI', name: 'Uniswap', emoji: '🦄', price: null, marketCap: null, volume24h: null, change24h: null, change7d: null, rsi: null, macd: 'UNAVAILABLE', moving200d: null, fromAth: null, sector: 'DeFi' },
  { symbol: 'AAVE', name: 'Aave', emoji: '👻', price: null, marketCap: null, volume24h: null, change24h: null, change7d: null, rsi: null, macd: 'UNAVAILABLE', moving200d: null, fromAth: null, sector: 'DeFi' },
  { symbol: 'SKY', name: 'Sky (formerly Maker)', emoji: '🏦', price: null, marketCap: null, volume24h: null, change24h: null, change7d: null, rsi: null, macd: 'UNAVAILABLE', moving200d: null, fromAth: null, sector: 'DeFi' },
];

// ── Market dominance — DERIVED from the caps, never typed ─────────────────
// CRYPTO-DOM (founder direction 5a, 2026-10-10): the typed 58.2
// contradicted the dataset's own caps ($1.95T BTC / $2.74865T total =
// 70.96% at 1 dp; the founder's 70.9 used the rounded $2.75T total).
// One source of truth (C4): the caps. The derivation is pinned by
// test/crypto.dominance.test.ts, whose source scan fails on any
// numeric dominance literal in this file.
const TOTAL_MARKET_CAP = CRYPTO_ASSETS.reduce((sum, c) => sum + (c.marketCap ?? 0), 0);

const capOf = (symbol: string) =>
  CRYPTO_ASSETS.find((c) => c.symbol === symbol)?.marketCap ?? 0;

/** An asset's share of the dataset's total market cap, in % at 1 dp.
 *  S0G-2: null when no caps are observed — a 0/0 share is unavailable,
 *  never a fabricated 0.0%. */
export function assetDominance(symbol: string): number | null {
  if (TOTAL_MARKET_CAP === 0) return null;
  return Math.round((capOf(symbol) / TOTAL_MARKET_CAP) * 1000) / 10;
}

export const MARKET_DOMINANCE = {
  btc: assetDominance('BTC'),
  eth: assetDominance('ETH'),
  bnb: assetDominance('BNB'),
  others: TOTAL_MARKET_CAP === 0 ? null : Math.round(
    ((TOTAL_MARKET_CAP - capOf('BTC') - capOf('ETH') - capOf('BNB')) /
      TOTAL_MARKET_CAP) *
      1000,
  ) / 10,
};

export function getCryptoMetrics() {
  // S0G-2: aggregate only observed values; unobserved fields report
  // null / 'UNAVAILABLE' instead of a fabricated zero-based average.
  const observed = (v: number | null): v is number => v !== null;
  const caps = CRYPTO_ASSETS.map(c => c.marketCap).filter(observed);
  const vols = CRYPTO_ASSETS.map(c => c.volume24h).filter(observed);
  const changes = CRYPTO_ASSETS.map(c => c.change24h).filter(observed);
  const rsis = CRYPTO_ASSETS.map(c => c.rsi).filter(observed);
  const totalMarketCap = caps.length > 0 ? caps.reduce((sum, v) => sum + v, 0) : null;
  const totalVolume = vols.length > 0 ? vols.reduce((sum, v) => sum + v, 0) : null;
  const avgChange24h = changes.length > 0 ? changes.reduce((sum, v) => sum + v, 0) / changes.length : null;
  const avgRSI = rsis.length > 0 ? Math.round(rsis.reduce((sum, v) => sum + v, 0) / rsis.length) : null;
  // S0G audit sweep (C1/C20): with no observed changes the mover counts
  // are null (unavailable), never a measured 0 gainers / 0 losers.
  const gainers = changes.length > 0 ? changes.filter(v => v > 0).length : null;
  const losers = changes.length > 0 ? changes.filter(v => v < 0).length : null;
  const sentiment: 'BULLISH' | 'NEUTRAL' | 'BEARISH' | 'UNAVAILABLE' =
    avgRSI === null ? 'UNAVAILABLE' : avgRSI >= 60 ? 'BULLISH' : avgRSI >= 40 ? 'NEUTRAL' : 'BEARISH';

  return { totalMarketCap, totalVolume, avgChange24h, avgRSI, gainers, losers, sentiment };
}

// ── Crypto-Native On-Chain Metrics ──────────────────────────────────────────
export interface CryptoOnChain {
  dominance?: number | null; // % of total crypto market cap (null = caps unobserved)
  // S0G audit (2026-12-25): the remaining on-chain fields carried hand-typed
  // static numerics with NO source identity, observation timestamp or
  // reference status — exactly the class of ungrounded metric the live QA
  // rejected. They are now null (unavailable) until a sourced feed lands;
  // the renderer states unavailability instead of the old "static reference"
  // hand-wave.
  fundingRate?: number | null;      // 8h perpetual funding rate (%)
  openInterest?: number | null;     // futures open interest ($B)
  exchangeNetflow?: number | null;  // 7d net exchange flow (K coins; negative = outflow = bullish)
  mvrv?: number | null;             // Market Value / Realized Value ratio
  tvl?: number | null;              // DeFi Total Value Locked ($B)
  activeAddresses?: number | null;  // daily active addresses (thousands)
}

// On-chain dominance is DERIVED from the caps (CRYPTO-DOM) — the same
// single source of truth as MARKET_DOMINANCE (null while caps are
// unobserved). Every other field above is null until a sourced feed
// lands; no row renders a metric without a sourced observation.
export const CRYPTO_ONCHAIN: Record<string, CryptoOnChain> = {
  BTC:   { dominance: assetDominance('BTC'), fundingRate: null, openInterest: null, exchangeNetflow: null, mvrv: null, activeAddresses: null },
  ETH:   { dominance: assetDominance('ETH'), fundingRate: null, openInterest: null, exchangeNetflow: null, mvrv: null, tvl: null, activeAddresses: null },
  BNB:   { dominance: assetDominance('BNB'), fundingRate: null, openInterest: null,  exchangeNetflow: null,  mvrv: null, tvl: null,  activeAddresses: null },
  SOL:   { dominance: assetDominance('SOL'), fundingRate: null, openInterest: null,  exchangeNetflow: null, mvrv: null, tvl: null,  activeAddresses: null },
  ADA:   { dominance: assetDominance('ADA'), fundingRate: null, openInterest: null,  exchangeNetflow: null,  mvrv: null, tvl: null,  activeAddresses: null },
  AVAX:  { dominance: assetDominance('AVAX'), fundingRate: null, openInterest: null,  exchangeNetflow: null, mvrv: null, tvl: null,  activeAddresses: null },
  DOT:   { dominance: assetDominance('DOT'), fundingRate: null, openInterest: null,  exchangeNetflow: null,  mvrv: null, tvl: null,  activeAddresses: null },
  POL:   { dominance: assetDominance('POL'), fundingRate: null, openInterest: null,  exchangeNetflow: null, mvrv: null, tvl: null,  activeAddresses: null },
  LINK:  { dominance: assetDominance('LINK'), fundingRate: null, openInterest: null,  exchangeNetflow: null, mvrv: null, tvl: null,  activeAddresses: null },
  UNI:   { dominance: assetDominance('UNI'), fundingRate: null, openInterest: null,  exchangeNetflow: null,   mvrv: null, tvl: null,  activeAddresses: null },
  AAVE:  { dominance: assetDominance('AAVE'), fundingRate: null, openInterest: null, exchangeNetflow: null,  mvrv: null, tvl: null, activeAddresses: null },
  SKY:   { dominance: assetDominance('SKY'), fundingRate: null, openInterest: null,  exchangeNetflow: null,  mvrv: null, tvl: null,  activeAddresses: null },
};

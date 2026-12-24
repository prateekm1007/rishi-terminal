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

export const FEAR_GREED_INDEX = {
  value: 68,
  label: 'Greed',
  previousDay: 65,
  previousWeek: 58,
  previousMonth: 52,
};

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
  const gainers = changes.filter(v => v > 0).length;
  const losers = changes.filter(v => v < 0).length;
  const sentiment: 'BULLISH' | 'NEUTRAL' | 'BEARISH' | 'UNAVAILABLE' =
    avgRSI === null ? 'UNAVAILABLE' : avgRSI >= 60 ? 'BULLISH' : avgRSI >= 40 ? 'NEUTRAL' : 'BEARISH';

  return { totalMarketCap, totalVolume, avgChange24h, avgRSI, gainers, losers, sentiment };
}

// ── Crypto-Native On-Chain Metrics ──────────────────────────────────────────
export interface CryptoOnChain {
  dominance?: number | null; // % of total crypto market cap (null = caps unobserved)
  fundingRate?: number;      // 8h perpetual funding rate (%)
  openInterest?: number;     // futures open interest ($B)
  exchangeNetflow?: number;  // 7d net exchange flow (K coins; negative = outflow = bullish)
  mvrv?: number;             // Market Value / Realized Value ratio
  tvl?: number;              // DeFi Total Value Locked ($B)
  activeAddresses?: number;  // daily active addresses (thousands)
}

// On-chain dominance is DERIVED from the caps (CRYPTO-DOM) — the same
// single source of truth as MARKET_DOMINANCE; every other field here is
// the static reference dataset it always was (honestly labeled at the
// rendering sites).
export const CRYPTO_ONCHAIN: Record<string, CryptoOnChain> = {
  BTC:   { dominance: assetDominance('BTC'), fundingRate: 0.012, openInterest: 32.5, exchangeNetflow: -42.0, mvrv: 2.1, activeAddresses: 950 },
  ETH:   { dominance: assetDominance('ETH'), fundingRate: 0.009, openInterest: 14.2, exchangeNetflow: -180.0, mvrv: 1.6, tvl: 58.0, activeAddresses: 480 },
  BNB:   { dominance: assetDominance('BNB'), fundingRate: 0.005, openInterest: 0.9,  exchangeNetflow: 12.0,  mvrv: 1.4, tvl: 5.2,  activeAddresses: 210 },
  SOL:   { dominance: assetDominance('SOL'), fundingRate: 0.021, openInterest: 3.8,  exchangeNetflow: -310.0, mvrv: 2.8, tvl: 9.5,  activeAddresses: 1250 },
  ADA:   { dominance: assetDominance('ADA'), fundingRate: 0.004, openInterest: 0.5,  exchangeNetflow: 45.0,  mvrv: 1.1, tvl: 0.4,  activeAddresses: 65 },
  AVAX:  { dominance: assetDominance('AVAX'), fundingRate: 0.015, openInterest: 0.6,  exchangeNetflow: -22.0, mvrv: 1.3, tvl: 1.3,  activeAddresses: 48 },
  DOT:   { dominance: assetDominance('DOT'), fundingRate: 0.002, openInterest: 0.3,  exchangeNetflow: 18.0,  mvrv: 0.9, tvl: 0.2,  activeAddresses: 32 },
  POL:   { dominance: assetDominance('POL'), fundingRate: 0.011, openInterest: 0.4,  exchangeNetflow: -65.0, mvrv: 1.2, tvl: 0.9,  activeAddresses: 410 },
  LINK:  { dominance: assetDominance('LINK'), fundingRate: 0.008, openInterest: 0.7,  exchangeNetflow: -15.0, mvrv: 1.5, tvl: 0.6,  activeAddresses: 38 },
  UNI:   { dominance: assetDominance('UNI'), fundingRate: 0.006, openInterest: 0.3,  exchangeNetflow: 8.0,   mvrv: 1.2, tvl: 4.8,  activeAddresses: 22 },
  AAVE:  { dominance: assetDominance('AAVE'), fundingRate: 0.014, openInterest: 0.25, exchangeNetflow: -4.5,  mvrv: 1.7, tvl: 11.2, activeAddresses: 9 },
  SKY:   { dominance: assetDominance('SKY'), fundingRate: 0.007, openInterest: 0.1,  exchangeNetflow: -1.2,  mvrv: 1.4, tvl: 5.4,  activeAddresses: 4 },
};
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

/** Coverage of one numeric field over a universe: how many rows actually
 *  observed it, out of how many rows exist. Auditor HOLD (2026-12-25,
 *  C1/C37): a whole-universe aggregate may only be computed over a
 *  COMPLETE universe — a missing constituent is unavailability, never a
 *  zero (the old `?? 0` summed an observed subset and presented it as
 *  the total). Partial coverage is exposed via this shape, never silent. */
export interface FieldCoverage { observed: number; total: number }

function fieldCoverage<T>(rows: readonly T[], pick: (r: T) => number | null): FieldCoverage {
  return { observed: rows.filter((r) => pick(r) !== null).length, total: rows.length };
}

function coverageComplete(cov: FieldCoverage): boolean {
  return cov.total > 0 && cov.observed === cov.total;
}

/** An asset's share of the dataset's total market cap, in % at 1 dp.
 *  S0G-2 + Auditor HOLD (2026-12-25): null unless EVERY cap in the
 *  universe is observed AND the asset's own cap is observed — a share
 *  of a partial total, or a missing cap read as zero, fabricates a
 *  dominance figure. The optional `assets` parameter is the pure path
 *  the mixed-null tests exercise; production callers use the seed. */
export function assetDominance(symbol: string, assets: readonly CryptoAsset[] = CRYPTO_ASSETS): number | null {
  if (!assets.every((c) => c.marketCap !== null)) return null;
  const cap = assets.find((c) => c.symbol === symbol)?.marketCap;
  if (cap === undefined || cap === null) return null;
  const total = assets.reduce((sum, c) => sum + (c.marketCap as number), 0);
  if (total === 0) return null;
  return Math.round((cap / total) * 1000) / 10;
}

const SEED_CAPS_COMPLETE = CRYPTO_ASSETS.every((c) => c.marketCap !== null);

export const MARKET_DOMINANCE = {
  btc: assetDominance('BTC'),
  eth: assetDominance('ETH'),
  bnb: assetDominance('BNB'),
  // Complete-universe complement only: with any constituent cap
  // unobserved, `others` would silently fold the missing cap into the
  // residual — unavailable, never a number.
  others: SEED_CAPS_COMPLETE && TOTAL_MARKET_CAP > 0 ? Math.round(
    ((TOTAL_MARKET_CAP - capOf('BTC') - capOf('ETH') - capOf('BNB')) /
      TOTAL_MARKET_CAP) *
      1000,
  ) / 10 : null,
};

export function getCryptoMetrics(assets: readonly CryptoAsset[] = CRYPTO_ASSETS) {
  // Auditor HOLD (2026-12-25, C1/C37): whole-universe figures require
  // COMPLETE coverage of their field. The previous implementation
  // summed/averaged whatever subset was observed and presented it as
  // the universe total. Incomplete coverage now yields null for the
  // figure AND exposes the numerator/denominator in `coverage`, so a
  // consumer can state partial coverage honestly. The optional
  // parameter is the pure path the mixed-null tests exercise.
  const capsCov = fieldCoverage(assets, (c) => c.marketCap);
  const volsCov = fieldCoverage(assets, (c) => c.volume24h);
  const changesCov = fieldCoverage(assets, (c) => c.change24h);
  const rsisCov = fieldCoverage(assets, (c) => c.rsi);
  const sumField = (pick: (c: CryptoAsset) => number | null) =>
    assets.reduce((sum, c) => sum + (pick(c) as number), 0);
  const totalMarketCap = coverageComplete(capsCov) ? sumField((c) => c.marketCap) : null;
  const totalVolume = coverageComplete(volsCov) ? sumField((c) => c.volume24h) : null;
  const avgChange24h = coverageComplete(changesCov) ? sumField((c) => c.change24h) / assets.length : null;
  const avgRSI = coverageComplete(rsisCov) ? Math.round(sumField((c) => c.rsi) / assets.length) : null;
  // Mover counts likewise: complete coverage or unavailable — never a
  // subset count posed as the universe's gainers/losers (C1/C20).
  const gainers = coverageComplete(changesCov) ? assets.filter((c) => (c.change24h as number) > 0).length : null;
  const losers = coverageComplete(changesCov) ? assets.filter((c) => (c.change24h as number) < 0).length : null;
  const sentiment: 'BULLISH' | 'NEUTRAL' | 'BEARISH' | 'UNAVAILABLE' =
    avgRSI === null ? 'UNAVAILABLE' : avgRSI >= 60 ? 'BULLISH' : avgRSI >= 40 ? 'NEUTRAL' : 'BEARISH';

  return {
    totalMarketCap, totalVolume, avgChange24h, avgRSI, gainers, losers, sentiment,
    coverage: { marketCaps: capsCov, volumes: volsCov, changes: changesCov, rsis: rsisCov },
  };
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

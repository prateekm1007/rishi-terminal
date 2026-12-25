import type { CryptoAsset } from '../../../../data/crypto';

/** S0G-2: a crypto scorer may only run on observed price/market data.
 *  Seed rows carry null numeric fields and macd 'UNAVAILABLE'
 *  (data/crypto.ts); scoring them would fabricate a verdict. */
export function cryptoPriceData(
  c: CryptoAsset,
): c is CryptoAsset & { price: number; marketCap: number; volume24h: number; change24h: number; change7d: number; rsi: number; moving200d: number; fromAth: number } {
  return (
    typeof c.price === 'number' &&
    typeof c.marketCap === 'number' &&
    typeof c.volume24h === 'number' &&
    typeof c.change24h === 'number' &&
    typeof c.change7d === 'number' &&
    typeof c.rsi === 'number' &&
    typeof c.moving200d === 'number' &&
    typeof c.fromAth === 'number' &&
    c.macd !== 'UNAVAILABLE'
  );
}

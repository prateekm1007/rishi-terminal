export interface Bond {
  symbol:      string;
  name:        string;
  issuer:      string;
  type:        'G-Sec' | 'SDL' | 'Corporate' | 'T-Bill' | 'US-Treasury';
  country:     string;
  // S0G-2: static seed rows carry NO feed. Market numerics are null
  // (unavailable), never invented yields/prices. maturityYears is
  // structural tenor metadata (definitional from maturityDate), not a
  // market observation, so it stays a number.
  maturityYears: number;
  maturityDate:  string;
  coupon:      number | null;
  couponRate:  number | null;
  ytm:         number | null;
  price:       number | null;
  duration:    number | null;
  riskRating:  string;
  rating:      string;
  spread:      number | null;
  /** P1 (2026-12-25): live-observed 24h PERCENT change (null when the
   *  upstream disclosed none — the old adapters fabricated 0). */
  change24h?: number | null;
  /** P1: live-observed yield delta in PERCENTAGE POINTS (FRED/ETF-proxy
   *  absolute) — a different unit from change24h; never aliased. */
  yieldChangePp?: number | null;
}

export const BONDS: Bond[] = [
  // Round-5 audit (finding 5): 'SOV' marks a sovereign obligation —
  // sovereigns are not CRA-rated, and invented AAA/AA ratings read as
  // verified data. Corporate rows keep illustrative ratings under the
  // page's REFERENCE labelling.
  { symbol: 'IN6YS',           name: 'India 6Y G-Sec',                  issuer: 'Govt of India',     type: 'G-Sec',        country: 'India', maturityYears: 6,    maturityDate: '2032-01-15', coupon: null, couponRate: null, ytm: null, price: null,  duration: null,  riskRating: 'SOV', rating: 'SOV', spread: null   },
  { symbol: 'IN10YS',          name: 'India 10Y G-Sec',                 issuer: 'Govt of India',     type: 'G-Sec',        country: 'India', maturityYears: 10,   maturityDate: '2036-04-15', coupon: null, couponRate: null, ytm: null, price: null, duration: null,  riskRating: 'SOV', rating: 'SOV', spread: null   },
  { symbol: 'IN15YS',          name: 'India 15Y G-Sec',                 issuer: 'Govt of India',     type: 'G-Sec',        country: 'India', maturityYears: 15,   maturityDate: '2041-06-15', coupon: null, couponRate: null, ytm: null, price: null, duration: null, riskRating: 'SOV', rating: 'SOV', spread: null   },
  { symbol: 'IN2YS',           name: 'India 2Y G-Sec',                  issuer: 'Govt of India',     type: 'G-Sec',        country: 'India', maturityYears: 2,    maturityDate: '2028-01-15', coupon: null, couponRate: null, ytm: null, price: null,  duration: null,  riskRating: 'SOV', rating: 'SOV', spread: null   },
  { symbol: 'MAHARASHTRA_SDL', name: 'Maharashtra SDL 10Y',             issuer: 'Govt of Maharashtra', type: 'SDL',        country: 'India', maturityYears: 10,   maturityDate: '2036-03-20', coupon: null, couponRate: null, ytm: null, price: null,  duration: null,  riskRating: 'SOV', rating: 'SOV', spread: null  },
  { symbol: 'KARNATAKA_SDL',   name: 'Karnataka SDL 10Y',               issuer: 'Govt of Karnataka', type: 'SDL',        country: 'India', maturityYears: 10,   maturityDate: '2036-04-15', coupon: null, couponRate: null, ytm: null, price: null,  duration: null,  riskRating: 'SOV',  rating: 'SOV',  spread: null  },
  { symbol: 'TAMIL_NADU_SDL',  name: 'Tamil Nadu SDL 10Y',              issuer: 'Govt of Tamil Nadu', type: 'SDL',        country: 'India', maturityYears: 10,   maturityDate: '2036-05-10', coupon: null, couponRate: null, ytm: null, price: null,  duration: null,  riskRating: 'SOV', rating: 'SOV', spread: null  },
  { symbol: 'RELIANCE_CORP',   name: 'Reliance Corporate Bond 10Y',     issuer: 'Reliance Industries', type: 'Corporate', country: 'India', maturityYears: 10,   maturityDate: '2036-02-28', coupon: null, couponRate: null, ytm: null, price: null,  duration: null,  riskRating: 'AA',  rating: 'AA',  spread: null },
  { symbol: 'HDFC_CORP',       name: 'HDFC Bank Corporate Bond 10Y',    issuer: 'HDFC Bank',         type: 'Corporate',  country: 'India', maturityYears: 10,   maturityDate: '2036-03-15', coupon: null, couponRate: null, ytm: null, price: null,  duration: null,  riskRating: 'AA+', rating: 'AA+', spread: null  },
  { symbol: 'TATACAP_CORP',   name: 'Tata Capital NCD 7Y',             issuer: 'Tata Capital Financial Services',       type: 'Corporate',  country: 'India', maturityYears: 7,    maturityDate: '2033-01-20', coupon: null, couponRate: null, ytm: null, price: null,  duration: null,  riskRating: 'AA+', rating: 'AA+', spread: null  },
  { symbol: 'US2Y',            name: 'US Treasury 2Y',                  issuer: 'US Treasury',       type: 'US-Treasury', country: 'USA', maturityYears: 2,    maturityDate: '2028-01-15', coupon: null, couponRate: null, ytm: null, price: null, duration: null, riskRating: 'SOV', rating: 'SOV', spread: null   },
  { symbol: 'US5Y',            name: 'US Treasury 5Y',                  issuer: 'US Treasury',       type: 'US-Treasury', country: 'USA', maturityYears: 5,    maturityDate: '2031-01-15', coupon: null, couponRate: null, ytm: null, price: null, duration: null, riskRating: 'SOV', rating: 'SOV', spread: null   },
  { symbol: 'US10Y',           name: 'US Treasury 10Y',                 issuer: 'US Treasury',       type: 'US-Treasury', country: 'USA', maturityYears: 10,   maturityDate: '2036-01-15', coupon: null, couponRate: null, ytm: null, price: null, duration: null, riskRating: 'SOV', rating: 'SOV', spread: null   },
  { symbol: 'US30Y',           name: 'US Treasury 30Y',                 issuer: 'US Treasury',       type: 'US-Treasury', country: 'USA', maturityYears: 30,   maturityDate: '2056-01-15', coupon: null, couponRate: null, ytm: null, price: null, duration: null, riskRating: 'SOV', rating: 'SOV', spread: null  },
  // round5: IN91DTB removed — matured 2026-08-15
  { symbol: 'IN182DTB',        name: 'India T-Bill 182D',               issuer: 'Govt of India',     type: 'T-Bill',     country: 'India', maturityYears: 0.5,  maturityDate: '2026-11-15', coupon: null,    couponRate: null,    ytm: null, price: null,  duration: null,  riskRating: 'SOV', rating: 'SOV', spread: null   },
  // round5: US3MTB removed — matured 2026-08-15
];


export function getBondBySymbol(symbol: string): Bond | undefined {
  return BONDS.find(b => b?.symbol && symbol && b.symbol.toUpperCase() === symbol.toUpperCase());
}
export interface ForexPair {
  symbol:         string;
  name:           string;
  pair:           string;
  base:           string;
  quote:          string;
  baseCurrency:   string;
  quoteCurrency:  string;
  rate:           number | null;
  spotRate:       number | null;
  bid:            number | null;
  ask:            number | null;
  spread:         number | null;
  change:         number | null;
  changePct:      number | null;
  change24h:      number | null;
  high52w:        number | null;
  low52w:         number | null;
  volatility:     number | null;
  volume24h:      number | null;
  forward1M:      number | null;
  forward3M:      number | null;
  forward6M:      number | null;
  forward1Y:      number | null;
  forward12M:     number | null;
  pppRate:        number | null;
  pppValue:       number | null;
  liquidity:      string;
  interestDiff: {
    base:  number | null;
    quote: number | null;
    diff:  number | null;
  };
}

// S0G-2: static seed rows carry NO feed. Every numeric input is null
// (unavailable); derivations only run on non-null inputs.
function makePair(
  symbol: string, name: string, pair: string,
  base: string, quote: string,
  rate: number | null, change: number | null, changePct: number | null,
  high52w: number | null, low52w: number | null, volatility: number | null,
  volume24h: number | null, spread: number | null,
  forward1M: number | null, forward3M: number | null, forward6M: number | null, forward1Y: number | null,
  pppRate: number | null,
  baseRate: number | null, quoteRate: number | null
): ForexPair {
  return {
    symbol, name, pair, base, quote,
    baseCurrency: base,
    quoteCurrency: quote,
    rate,
    spotRate: rate,
    bid: rate !== null && spread !== null ? rate - spread / 2 : null,
    ask: rate !== null && spread !== null ? rate + spread / 2 : null,
    spread,
    change, changePct,
    change24h: changePct,
    high52w, low52w, volatility,
    volume24h,
    forward1M, forward3M, forward6M, forward1Y,
    forward12M: forward1Y,
    pppRate, pppValue: pppRate,
    liquidity: volume24h === null ? 'UNAVAILABLE' : volume24h > 5e9 ? 'HIGH' : volume24h > 2e9 ? 'MEDIUM' : 'LOW',
    interestDiff: {
      base:  baseRate,
      quote: quoteRate,
      diff:  baseRate !== null && quoteRate !== null ? baseRate - quoteRate : null,
    },
  };
}

export const FOREX_PAIRS: ForexPair[] = [
  makePair('EURUSD',  'Euro / US Dollar',                'EUR/USD', 'EUR', 'USD', null,  null, null,  null, null, null, null,  null, null, null, null, null, null,   null, null,),
  makePair('GBPUSD',  'British Pound / US Dollar',       'GBP/USD', 'GBP', 'USD', null,  null, null,  null, null, null, null,  null, null, null, null, null, null,   null, null,),
  // Round-5 audit (finding 14): quoted per market convention (USD/JPY,
  // not JPY/USD); the old 0.0067 rate rendered as "0.01" after 2-dp
  // rounding. Forwards follow covered interest parity: JPY (0.10%)
  // appreciates forward against USD (5.50%).
  makePair('USDJPY',  'US Dollar / Japanese Yen',        'USD/JPY', 'USD', 'JPY', null,  null,   null,  null, null, null, null,  null,   null, null, null, null, null, null, null,),
  makePair('USDINR',  'US Dollar / Indian Rupee',        'USD/INR', 'USD', 'INR', null,  null,  null,  null,  null,  null, null,  null,   null,  null,  null,  null,  null,  null, null,),
  makePair('EURINR',  'Euro / Indian Rupee',             'EUR/INR', 'EUR', 'INR', null,   null,   null,  null,  null,  null, null,  null,   null,  null,  null,  null,  null,  null, null,),
  makePair('GBPINR',  'British Pound / Indian Rupee',    'GBP/INR', 'GBP', 'INR', null,  null,   null,  null, null, null, null,  null,  null, null, null, null, null,  null, null,),
  makePair('JPYINR',  'Japanese Yen / Indian Rupee',     'JPY/INR', 'JPY', 'INR', null,  null, null,  null, null, null,  null,  null,  null, null, null, null, null,   null, null,),
  makePair('AUDUSD',  'Australian Dollar / US Dollar',   'AUD/USD', 'AUD', 'USD', null,  null, null,  null, null, null, null,  null, null, null, null, null, null,   null, null,),
  makePair('NZDUSD',  'New Zealand Dollar / US Dollar',  'NZD/USD', 'NZD', 'USD', null,  null, null,  null, null, null, null,  null, null, null, null, null, null,   null, null,),
  // Round-5 audit (finding 14): USD/CHF per market convention.
  makePair('USDCHF',  'US Dollar / Swiss Franc',         'USD/CHF', 'USD', 'CHF', null,  null, null,  null, null, null, null,  null, null, null, null, null, null, null, null,),
];

export const FOREX_MAJORS   = FOREX_PAIRS.filter(f => ['EURUSD','GBPUSD','USDJPY'].includes(f.symbol));
export const FOREX_EMERGING = FOREX_PAIRS.filter(f => ['USDINR','EURINR','GBPINR','JPYINR'].includes(f.symbol));
export const FOREX_CROSSES  = FOREX_PAIRS.filter(f => !['EURUSD','GBPUSD','USDJPY','USDINR','EURINR','GBPINR','JPYINR'].includes(f.symbol));

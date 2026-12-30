# Asset-Class Workspace Contracts — v8.8.4

These templates preserve the chart-first, instrument-native workspace architecture. The current HTML contains sample fixture values only; unavailable history and provider metrics must remain explicitly unavailable.

| Asset class | Chart intervals | Chart modes / research modules | Important missing-data rule |
|---|---|---|---|
| Equities | 1D, 1W, 1M, 3M, 6M, 1Y, 5Y, MAX (selected instrument series only) | Price/volume, technical indicators, fundamentals, financials, shareholding, peers, Rishi, filings, evidence | No cross-symbol sample borrowing; chat disabled without valid selected-security history/provider |
| Bonds | 1D, 1W, 1M, 3M, 6M, 1Y, 2Y, 5Y, MAX | Price, yield, yield curve; duration, convexity, DV01, credit quality and rate shocks | No synthetic price/yield history; shock estimates require duration and convexity |
| Forex | 1H, 4H, 1D, 1W, 1M, 3M, 6M, 1Y, MAX | Spot, forward, volatility; bid/ask, spread, carry and macro drivers | Spread is derived only from supplied bid, ask and declared pip convention |
| Crypto | 1H, 4H, 1D, 7D, 30D, 90D, 180D, 1Y, MAX | Price, market cap, volume; token supply and network activity / market structure | Keep 24/7 market convention; do not invent on-chain metrics or historical prices |
| Commodities | 1D, 1W, 1M, 3M, 6M, 1Y, 2Y, 5Y, MAX | Spot, front month, futures curve; contract month, expiry, roll and inventory context | No futures curve, expiry or roll-yield assertion without dated contract-level observations |

## Common workspace requirements

Every workspace identifies one canonical instrument; uses a shared summary/detail snapshot; exposes metric-level evidence; carries observation age/provider/expiry; shows explicit Unavailable states; and supports pointer, keyboard and browser Back/Forward navigation. Cross-asset Research Chat remains provider-gated in this static design candidate.

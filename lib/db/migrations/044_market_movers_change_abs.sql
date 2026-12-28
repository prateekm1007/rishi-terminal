-- 044_market_movers_change_abs.sql — P0 fix (live audit 2026-12-28,
-- "NSE Δ₹ rupee changes are back-calculated from rounded %"):
-- persist the upstream NATIVE absolute move beside the percent, so the
-- Top Winners / Top Losers panels render the feed's own rupee change
-- instead of `ltp - ltp/(1+pct/100)` (which implies non-tick previous
-- closes like ₹2,130.43 and disagrees with Yahoo's real previousClose —
-- verified live, 10/10 NSE rows matched the back-calculation to ₹0.00).
-- Mirrors 043 (quote_cache.change_abs). ADDITIVE ONLY.
--
-- The write/read paths degrade gracefully when the column is absent
-- (lib/movers/store.ts retries without change_abs on the column error),
-- so this migration MAY land before or after the code deploy.

alter table market_movers
  add column if not exists change_abs numeric;

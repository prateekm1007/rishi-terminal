-- 043_quote_cache_change_abs.sql — persist the upstream native absolute
-- move (NSE priceInfo.change, Yahoo regularMarketChange) beside the
-- existing percent `change` column. Display prefers this rupee/absolute
-- figure; percent stays on `change` (C36). ADDITIVE ONLY.

alter table quote_cache
  add column if not exists change_abs numeric;

# AUDIT-13 inventory — generation method

The machine-readable inventory (inventory.json) was generated at main @
cb393e1 in a clean checkout by importing each data module through the
repo's own vitest alias environment (a temporary dump test using the
same `@/` path aliases the suite uses; the dump test was removed after
generation and never committed to a lane):

- `equities`: `Object.values(STOCKS)` from `@/data/stocks` — the Record
  keyed by symbol; count = 896; 24 fields enumerated from the first row.
- `crypto`: `CRYPTO_ASSETS` from `@/data/crypto` (12).
- `forex`: `FOREX_PAIRS` from `@/data/forex` (10).
- `commodities`: `COMMODITIES` from `@/data/markets` (17 — the rows
  array in this artifact holds every row's symbol/unit/price/52W).
- `bonds`: `BONDS` from `@/data/bonds` (15).
- `indexes`: INDIAN_INDEXES + FOREIGN_INDEXES (both in data/markets.ts;
  the JSON records their export names; #489 nulls their numerics).
- `scorers`: directory enumeration of lib/scoring/scorers (29 flat
  stock scorer files + crypto/ 12 + commodity/ 9 + bond/forex dirs).

Production observations (production.observations.*) were captured with
plain `curl` against https://rishi-terminal.vercel.app at the timestamps
embedded in each response (observedAt/lastUpdated preserved verbatim):
- `/api/prices?symbols=...` for commodities (17 probed), crypto (5),
  bonds (4), forex (4) — status/source/price per instrument.
- `/api/version` for the deployed SHA (cb393e1 at capture time).
- `/api/health` for freshness/coverage telemetry.

Recalculated counts (from THIS committed artifact, 2026-12-25):
equities 896 · crypto 12 · forex 10 · commodities 17 (rows array: 17) ·
bonds 15 · prod observation sets: bonds 4, commodities 17, crypto 5,
forex 4 instruments.

Denominator honesty (auditor's rule): the audit's step-4 sweeps covered
all 896 seed records (two whole-dataset vitest sweeps, code preserved
inline in handoff.md §F/§L), not samples. The 809/828 PE-incoherence
and mktcap-ratio 0.002–5 figures are whole-population counts.

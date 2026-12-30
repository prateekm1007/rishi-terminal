# Builder Handoff — v8.8.4 Correction Baseline

## Visual baseline

Retain the approved V3 Bento Grid + Emerald shell, light/dark themes, existing navigation and chart-first stock detail composition. Do not redesign the product or revert to modal-only asset previews.

## Required data contract

The equity renderer is keyed by `instrument_id`. Every provider record should carry:

- `instrument.instrument_id` (stable primary key), `symbol`, `exchange`, `isin`, `currency`, `sector`, `industry`.
- `quote` with value, previous close, 52-week range, provider, freshness, value type, cadence, observation timestamp/age and expiry.
- `fundamentals` with metric-level values and provenance.
- `financials` including quarterly revenue history, when available.
- `shareholding.rows` or equivalent instrument-specific shareholding structure.
- `peers` containing distinct canonical security identities.
- `rishi.persona_rows` only when the provider has instrument-specific evaluations.
- `chart.by_timeframe` or another supported history field containing verified instrument-specific OHLCV.
- `filings` and metric-specific evidence metadata.

Do not key or join production records by ticker alone. Reject duplicate canonical identities. If a field is missing, render Unavailable; do not borrow from a fixture or another security.

## Demo fixture boundary

The named `DEMO:NSE:LUPIN` data bundle exists only as an explicit design fixture in local demo mode. It is not a production data fallback. An injected LUPIN record must remain untouched. No TCS, RELIANCE or other injected equity may inherit its sample history, shareholding, metrics or Rishi personas.

## Evidence contract

Keep these freshness states distinct: Live, Observed, Cached, Stale, Expired, Simulated and Unavailable. Value type is a separate dimension. Every metric owns independent provenance, freshness, value type, cadence, derivation, observation timestamp, observation age and expiry. A fresh quote must not refresh any other metric.

## Cross-asset contract

Use the existing `ASSET_FIXTURES` map and class-native templates as prototype references only. Production tables, summary values, detail headers, metrics and evidence must consume the same canonical instrument snapshot. Do not show historical bars, futures curves, yield curves or on-chain series when their providers do not supply them.

## Provider and registry connection

The full supported equity registry was not present in the supplied ZIP. Locate the existing approved registry and market/provider configuration in the repository and approved secret storage. Connect through the bundle interface without introducing manual credential transfer, embedding secrets in the HTML, or expanding the demo fixture list as a substitute for the registry.

## Tests to preserve and extend

Run `qa/qa_v884_playwright.py` and keep all 18 current acceptance checks green. Extend coverage to the actual full registry and provider-backed payloads, including stale/expired observations, malformed/duplicate identifiers, missing chart intervals, shareholding formats, ISIN changes, and partial-provider failures. Store Playwright source, raw output and screenshots with each correction release.

## Explicitly not certified

Full supported-equity universe, live provider connectivity, historical cross-asset series, backend persistence, authentication, authenticated Research Chat, production observability, SLO/recovery and deployment certification remain separate gates. The Rishi persona count decision remains open (20 vs 21).

# Rishi Terminal v8.8.4 — Independent Audit Response

**Decision:** Retain the v8.8.3 visual direction. The v8.8.4 prototype correction round passes the included 18-check browser suite. This is conditional design/prototype acceptance only; it does not establish full-universe coverage or production readiness.

## P0 corrections

### 1. Canonical equity identity

Equity selection now resolves by `instrument_id`, not ticker. The normalized identity retains symbol, exchange, ISIN, currency, sector and industry. If the registry supplies duplicate `instrument_id` values, all rows sharing the ambiguous identity are rejected from the selectable set and the registry status exposes the rejected identities.

### 2. Complete selected-instrument bundle consumption

`openStockDetail()` resolves the chosen row by `instrument_id` and reads the selected bundle for quote, previous close, 52-week range, fundamentals, quarterly revenue, shareholding, peers, Rishi rows, chart history and evidence. The old ticker-specific LUPIN renderer path has been removed.

LUPIN's rich visual example remains only as a named local demo fixture (`DEMO:NSE:LUPIN`) when demo fallback mode is active. An injected LUPIN record is not modified or replaced by that local fixture. Missing fields remain unavailable.

### 3. Rishi instrument isolation

Rishi filtering now consumes `sdState.currentRishiRows`, populated from the selected bundle's `rishi.persona_rows`. When the selected instrument has no persona records, every filter continues to show an unavailable state. The global static Rishi sample array is used only to populate the explicit named LUPIN demo fixture.

### 4. Filter-safe asset table interactions

Bonds, FX, Crypto and Commodities use delegated click and keyboard handlers attached to persistent table bodies. Rows are decorated after filtered re-renders, so `innerHTML` replacement does not remove their launch behaviour. Keyboard Enter and Space and pointer entry were exercised.

### 5. Correct per-metric evidence classification

Evidence classification is derived from the actual metric value and its own metadata. Null or explicitly unavailable values remain `Unavailable / Unavailable`; an available fixture value remains `Simulated / Simulated`. Quote evidence does not infer unavailability solely because a generic table row has no separate raw numeric field.

The evidence record includes instrument identity, metric/value, provenance, freshness state, value type, cadence, derivation, observation timestamp, observation age and expiry. `Live` freshness and `Observed` value type remain distinct when the supplied record says so.

### 6. Research Chat missing-history gate

The equity demo chat is disabled unless the selected instrument has a usable instrument-specific chart series. `sdSendChat()` rechecks the series and indicator inputs before producing a response. Missing history or invalid indicators produce an unavailable result, not a synthetic MACD narrative or `NaN` output. The named LUPIN fixture may show its explicitly labelled simulated demo preview; this does not extend to injected or other securities.

## P1 refinements

- India 10Y rate shocks are calculated from the same duration and convexity inputs using `ΔP/P ≈ −Dmod·Δy + ½C·(Δy)²`. For Dmod 7.42 and convexity 68.5, the −100 bps approximation is +7.7625%.
- A peer comparison is unavailable when the selected set has fewer than two distinct securities; a self-only RELIANCE set is not presented as a peer group.
- Cross-asset chart controls are asset-native: bonds provide price/yield/yield-curve modes; forex provides intraday intervals and spot/forward/volatility modes; crypto uses a 24/7 interval convention and market-structure modes; commodities include contract-month and roll-context modules plus spot/front-month/futures-curve modes.
- Repeated Crypto and Commodities research notes were consolidated into distinct modules.
- Asset and equity workspaces participate in browser history so Back/Forward can restore the selected workspace.
- 16 fresh cross-asset screenshots cover Bonds, Forex, Crypto and Commodities in desktop/mobile and light/dark combinations; one additional LUPIN equity desktop-light reference was captured by the acceptance suite.

## Reproducible verification

| Check | Result |
|---|---:|
| Browser acceptance tests | 18/18 PASS |
| Inline JavaScript syntax blocks | 3/3 PASS |
| Static HTML IDs | 256 unique / 256 total |
| Duplicate static IDs | 0 |
| Fresh cross-asset screenshots | 16 |
| LUPIN equity reference screenshot | 1 |
| Total screenshot images | 17 |
| Unique screenshot hashes | 17 |
| Mobile screenshot overflow checks | 8/8 PASS |
| Uncaught page exceptions in tested scenarios | 0 |

The test source and raw browser output are included under `qa/`. Screenshot byte counts and SHA-256 hashes are recorded in `qa/SCREENSHOT_MANIFEST_v8_8_4.json`.

## Acceptance boundary and blockers

This uploaded design package does not include the complete approved supported-equity registry, live quote/history adapters, authenticated application backend or production secret-store configuration. The injection adapter is tested, but the full registry has not been connected. The candidate therefore retains 17 local demo equity fixtures when no registry is injected.

Production provider integrations, provider-backed freshness/expiry, backend persistence, authentication, authenticated Research Chat, recovery behaviour, production SLOs and the separate C38–C41/deployment gates remain blocked or unverified. The 20-versus-21 Rishi persona decision remains open. No production-readiness claim is made.

No credential transfer or new owner dashboard work is required by this prototype review. The Builder should locate the existing approved registry, provider configuration and secrets in the repository and approved secret storage, then connect them through the canonical bundle contract.

# UNIVERSAL TERMINAL REFACTOR TODO

## HIGH PRIORITY

### AssetTerminal.tsx
- [x] Replace Stock interface — DONE (audit 2026-12, Commit 4):
  components/terminal/AssetTerminal.tsx now exists with the canonical
  `asset: UniversalAsset` prop; a TEMPORARY back-compat `stock` overload
  routes through lib/adapters/stockAdapter. All six lib/adapters/* are
  wired into live surfaces (see docs/dead-code-triage-2026-12.md).
- [ ] Replace stock prop with asset prop — legacy equity stock pages still
  pass `stock` to the class-specific clients; migrate them to `asset`
  then delete the back-compat overload.
- [x] Move stock assumptions into metadata — adaptStock() preserves all
  24 Stock fields in UniversalAsset.metadata.

### AssetWisdomSidebar.tsx
- Generalize historical parallels
- Add crypto cycles
- Add bond crises
- Add forex carry trades
- Add commodity supercycles

### AssetKnowledgeGraph.tsx
- Remove equity-only assumptions
- Add macro ontology
- Add inflation graphing
- Add monetary cycle graphing

## MEDIUM PRIORITY

### AssetTechnicalIndicators.tsx
- Add asset-aware indicators
- Bond yield analysis
- Forex carry analysis
- Crypto momentum analysis

### AssetPriceChart.tsx
- Add real historical data
- Add candlesticks
- Add macro overlays

## LONG TERM

- Multi-agent debates
- Real-time macro graph
- AI consensus engine
- Voice interface
- Macro simulation engine

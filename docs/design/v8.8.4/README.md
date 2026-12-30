# Rishi Terminal v8.8.4 — Design Candidate

This is a focused correction release built on the approved v8.8.3 V3 Bento Grid + Emerald visual direction. It is not a production release.

## Primary files

- `rishi_terminal_customer_blueprint_v8_8_4.html` — self-contained interactive design prototype.
- `AUDIT_RESPONSE_v8_8_4.md` — response to the independent v8.8.3 audit.
- `BUILDER_HANDOFF_v8_8_4.md` — implementation handoff and unresolved integration blockers.
- `ASSET_CLASS_WORKSPACE_TEMPLATES_v8_8_4.md` — class-specific workspace and chart contracts.
- `qa/QA_RESULTS_v8_8_4.json` and `qa/RAW_TEST_OUTPUT_v8_8_4.txt` — reproducible browser test results.
- `qa/qa_v884_playwright.py` — Playwright test source.
- `qa/SCREENSHOT_MANIFEST_v8_8_4.json` — SHA-256 manifest for the fresh screenshots.
- `screenshots/` — 17 fresh images: 16 cross-asset captures (four asset classes × desktop/mobile × light/dark) plus one LUPIN equity desktop-light reference.

## Test summary

- 18/18 browser acceptance checks passed.
- 3/3 inline JavaScript blocks passed `node --check`.
- 256 static HTML IDs; zero duplicate IDs.
- 17 screenshot images with 17 unique SHA-256 hashes (16 cross-asset captures plus one LUPIN equity reference).
- All eight mobile screenshots were checked for document-level horizontal overflow.

The automated tests use Chromium and Playwright. External network resources are not fetched in the test harness; the design uses its declared font fallback stack during isolated captures.

## Known limits

The uploaded v8.8.3 package did not include the complete supported-equity registry or production provider configuration. This candidate demonstrates registry injection and strict instrument identity, but it retains 17 local demo equity fixtures when no registry is injected. Cross-asset values are sample/demo fixtures. Historical chart providers, backend persistence, authentication, authenticated Research Chat, production observability and SLO/recovery certification remain unconnected or unverified.

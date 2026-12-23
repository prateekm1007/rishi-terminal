# D4B filing manifest

`manifest.json` lists the filings the scheduled worker
(`.github/workflows/d4b-filings.yml` → `scripts/filings/fetchFilingsWorker.mjs`)
fetches and SHA-256-hashes. It starts empty: the worker reports
`0 fetched` until entries are added.

Add only real NSE/BSE announcement URLs (concall transcripts,
shareholding filings) — never invented URLs:

```json
[
  {
    "symbol": "TCS",
    "kind": "concall_transcript",
    "url": "https://www.nseindia.com/...",
    "publishedAt": "2026-12-01"
  }
]
```

`kind` must be `concall_transcript` or `shareholding`; `url` must be
https; `publishedAt` an ISO date. The worker writes a report artifact
only — no database rows. Page extraction and quote verification
happen downstream in `lib/filings` (fail-closed).

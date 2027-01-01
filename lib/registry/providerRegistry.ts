/**
 * Central provider registry — Phase 5 T43.
 *
 * Single source of truth for every data/AI provider the application knows
 * about, its approval status, and its terms. No page may hard-code provider
 * selection; routing consults this registry (directly or via lib/ai and the
 * canonical data service).
 *
 * Decisions and evidence: docs/FREE_OPEN_DATA_RESEARCH.md +
 * docs/DATA_PROVIDER_MATRIX.md (T35/T64). A provider may enter production
 * routing only with status APPROVED (T55); RESEARCH_ONLY entries are listed
 * so future work starts from evidence, not marketing pages.
 */

export interface ProviderDefinition {
  id: string;
  datasets: string[];
  assetClasses: string[];
  auth: "none" | "api-key" | "oauth";
  status: "APPROVED" | "RESEARCH_ONLY" | "REJECTED";
  maxRequestsPerMinute?: number;
  maxRequestsPerDay?: number;
  termsUrl: string;
  docsUrl: string;
}

export const PROVIDER_IDS = {
  NSE: "nse",
  BSE: "bse",
  YAHOO: "yahoo",
  SCREENER: "screener",
  COINGECKO: "coingecko",
  EXCHANGERATE_API: "exchangerate-api",
  FRED_CSV: "fred-csv",
  FRED_API: "fred-api",
  ECB_FX: "ecb-fx",
  WORLD_BANK: "world-bank",
  GLEIF: "gleif",
  COINMARKETCAP: "coinmarketcap",
  RBI_DBIE: "rbi-dbie",
  RSS_NEWS: "rss-news",
  FMP: "fmp",
  FINNHUB: "finnhub",
  ALPHAVANTAGE: "alphavantage",
  TWELVEDATA: "twelvedata",
  CHAT_API: "chat-api",
  GEMINI: "gemini",
  HUGGINGFACE: "huggingface",
} as const;

export const PROVIDER_REGISTRY: Record<string, ProviderDefinition> = {
  [PROVIDER_IDS.NSE]: {
    id: PROVIDER_IDS.NSE,
    datasets: ["equity-quotes", "indices", "breadth", "block-deals", "mcx-derivatives"],
    assetClasses: ["equity-in", "index-in", "commodity-in"],
    auth: "none",
    status: "APPROVED",
    termsUrl: "https://www.nseindia.com/",
    docsUrl: "https://www.nseindia.com/",
  },
  [PROVIDER_IDS.BSE]: {
    id: PROVIDER_IDS.BSE,
    // INDEXSTRIP (FD-32): the realtime index endpoint (SENSEX) is a NEW
    // dataset class on this APPROVED host, authorized by the founder's
    // option (b) order — the registry row extends in the same PR.
    datasets: ["scrip-header", "index-quotes"],
    assetClasses: ["equity-in", "index-in"],
    auth: "none",
    status: "APPROVED",
    termsUrl: "https://www.bseindia.com/",
    docsUrl: "https://api.bseindia.com/",
  },
  [PROVIDER_IDS.YAHOO]: {
    id: PROVIDER_IDS.YAHOO,
    datasets: ["quotes", "daily-change", "ohlcv-history", "fx-pairs"],
    assetClasses: ["equity-in", "equity-us", "index", "fx", "commodity"],
    auth: "none",
    status: "APPROVED",
    termsUrl: "https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html",
    docsUrl: "https://query1.finance.yahoo.com/",
  },
  [PROVIDER_IDS.SCREENER]: {
    id: PROVIDER_IDS.SCREENER,
    datasets: ["fundamentals-in"],
    assetClasses: ["equity-in"],
    auth: "none",
    status: "RESEARCH_ONLY",
    termsUrl: "https://www.screener.in/terms/",
    docsUrl: "https://www.screener.in/",
  },
  [PROVIDER_IDS.COINGECKO]: {
    id: PROVIDER_IDS.COINGECKO,
    datasets: ["crypto-prices", "crypto-24h-change"],
    assetClasses: ["crypto"],
    auth: "none",
    status: "APPROVED",
    maxRequestsPerMinute: 30,
    termsUrl: "https://www.coingecko.com/en/api_terms",
    docsUrl: "https://docs.coingecko.com/",
  },
  [PROVIDER_IDS.EXCHANGERATE_API]: {
    id: PROVIDER_IDS.EXCHANGERATE_API,
    datasets: ["fx-reference-rates"],
    assetClasses: ["fx"],
    auth: "none",
    status: "APPROVED",
    maxRequestsPerDay: 1500,
    termsUrl: "https://www.exchangerate-api.com/terms",
    docsUrl: "https://www.exchangerate-api.com/docs/free",
  },
  [PROVIDER_IDS.FRED_CSV]: {
    id: PROVIDER_IDS.FRED_CSV,
    datasets: ["us-treasury-yields", "macro-series"],
    assetClasses: ["bond", "macro"],
    auth: "none",
    status: "APPROVED",
    termsUrl: "https://fred.stlouisfed.org/terms-of-use",
    docsUrl: "https://fred.stlouisfed.org/graph/fredgraph.csv",
  },
  [PROVIDER_IDS.FRED_API]: {
    id: PROVIDER_IDS.FRED_API,
    datasets: ["macro-series"],
    assetClasses: ["macro"],
    auth: "api-key",
    status: "RESEARCH_ONLY",
    termsUrl: "https://fred.stlouisfed.org/terms-of-use",
    docsUrl: "https://fred.stlouisfed.org/docs/api/fred/",
  },
  [PROVIDER_IDS.ECB_FX]: {
    id: PROVIDER_IDS.ECB_FX,
    datasets: ["eur-fx-reference-rates"],
    assetClasses: ["fx"],
    auth: "none",
    status: "APPROVED",
    termsUrl: "https://www.ecb.europa.eu/terms/html/index.en.html",
    docsUrl: "https://www.ecb.europa.eu/stats/eurofxref/",
  },
  // c3aa9bc6 (2026-12-25): licence-safe lane providers. Rights detail
  // lives in lib/licensing.ts FEED_LICENCE_REGISTER (the mechanical
  // gate); these rows keep the registry the single inventory.
  [PROVIDER_IDS.WORLD_BANK]: {
    id: PROVIDER_IDS.WORLD_BANK,
    datasets: ["macro-indicators"],
    assetClasses: ["macro"],
    auth: "none",
    status: "APPROVED",
    termsUrl: "https://www.worldbank.org/en/about/legal/terms-of-use",
    docsUrl: "https://datahelpdesk.worldbank.org/knowledgebase/articles/889392",
  },
  [PROVIDER_IDS.GLEIF]: {
    id: PROVIDER_IDS.GLEIF,
    datasets: ["legal-entity-identifiers"],
    assetClasses: ["legal-entity"],
    auth: "none",
    status: "APPROVED",
    termsUrl: "https://www.gleif.org/en/about/terms-and-conditions",
    docsUrl: "https://www.gleif.org/en/lei-data/global-lei-system",
  },
  [PROVIDER_IDS.COINMARKETCAP]: {
    id: PROVIDER_IDS.COINMARKETCAP,
    datasets: ["crypto-prices", "crypto-24h-change"],
    assetClasses: ["crypto"],
    auth: "api-key",
    // Rights are clear on CMC Basic (commercial use); RESEARCH_ONLY
    // only because no founder-issued key exists yet. The register
    // gate (CMC_API_KEY present) is what mechanically admits it.
    status: "RESEARCH_ONLY",
    maxRequestsPerMinute: 30,
    termsUrl: "https://coinmarketcap.com/api/terms/",
    docsUrl: "https://coinmarketcap.com/api/documentation/v1/",
  },
  [PROVIDER_IDS.RBI_DBIE]: {
    id: PROVIDER_IDS.RBI_DBIE,
    datasets: ["india-macro"],
    assetClasses: ["macro"],
    auth: "none",
    // Reuse terms unverified; direct fetches blocked for non-browser
    // clients (matrix probes). Fail closed until terms are recorded.
    status: "RESEARCH_ONLY",
    termsUrl: "https://www.rbi.org.in/",
    docsUrl: "https://dbie.rbi.org.in/",
  },
  [PROVIDER_IDS.RSS_NEWS]: {
    id: PROVIDER_IDS.RSS_NEWS,
    datasets: ["news-headlines"],
    assetClasses: ["news"],
    auth: "none",
    status: "APPROVED",
    termsUrl: "https://policies.google.com/terms",
    docsUrl: "https://support.google.com/news/answer/4597390",
  },
  [PROVIDER_IDS.FMP]: {
    id: PROVIDER_IDS.FMP,
    datasets: ["fundamentals-us"],
    assetClasses: ["equity-us"],
    auth: "api-key",
    status: "RESEARCH_ONLY",
    termsUrl: "https://site.financialmodelingprep.com/terms",
    docsUrl: "https://site.financialmodelingprep.com/developer/docs",
  },
  [PROVIDER_IDS.FINNHUB]: {
    id: PROVIDER_IDS.FINNHUB,
    datasets: ["quotes"],
    assetClasses: ["equity-us", "equity-in"],
    auth: "api-key",
    status: "REJECTED",
    maxRequestsPerMinute: 60,
    termsUrl: "https://finnhub.io/terms-of-service",
    docsUrl: "https://finnhub.io/docs/api",
  },
  [PROVIDER_IDS.ALPHAVANTAGE]: {
    id: PROVIDER_IDS.ALPHAVANTAGE,
    // AUDIT 2026-12-27 (C1/H9): promoted to an APPROVED India-equity quote
    // lane — the founder issued an API key and authorized the GLOBAL_QUOTE
    // BSE transport (verified live against TCS.BSE dated observations).
    // The 25 req/day free budget is enforced by the caller-side daily
    // counter in lib/livePrice (getAlphaVantageBSEPrice); the lane sits at
    // the TAIL of the stock chain (after NSE/BSE/Yahoo), so it only fires
    // on misses and its budget covers the residual.
    datasets: ["equities", "equity-quotes-in", "fx", "macro"],
    assetClasses: ["equity-us", "equity-in", "fx", "macro"],
    auth: "api-key",
    status: "APPROVED",
    maxRequestsPerDay: 25,
    termsUrl: "https://www.alphavantage.co/terms/",
    docsUrl: "https://www.alphavantage.co/documentation/",
  },
  [PROVIDER_IDS.TWELVEDATA]: {
    id: PROVIDER_IDS.TWELVEDATA,
    // AUDIT 2026-12-27 (M5): promoted for the FX-quote lane — the founder
    // issued a key; the /quote forex transport was verified live for the
    // served pairs (USD/INR, EUR/USD …). Indian equities remain OUT of
    // scope (upstream paywall), enforced by symbol validation upstream.
    datasets: ["quotes", "ohlcv", "fx", "crypto", "fx-quotes-in"],
    assetClasses: ["equity-us", "fx", "crypto"],
    auth: "api-key",
    status: "APPROVED",
    maxRequestsPerMinute: 8,
    maxRequestsPerDay: 800,
    termsUrl: "https://twelvedata.com/terms-of-service",
    docsUrl: "https://twelvedata.com/docs",
  },
  [PROVIDER_IDS.CHAT_API]: {
    id: PROVIDER_IDS.CHAT_API,
    datasets: ["llm-chat"],
    assetClasses: ["ai"],
    auth: "api-key",
    status: "APPROVED",
    // Commit M7 (model-identity audit): the production endpoint is
    // apihub.agnes-ai.com (an OpenAI-COMPATIBLE aggregator), NOT OpenAI
    // itself — the previous openai.com URLs misdescribed the provider.
    // Verified live 2026-10-02: /models lists agnes-* models and
    // completions echo the configured model (evidence:
    // docs/evidence/commit-m/model-identity-audit.json). FD-8 (vendor
    // terms review) remains OPEN.
    termsUrl: "https://agnes-ai.com/",
    docsUrl: "https://apihub.agnes-ai.com/",
  },
  [PROVIDER_IDS.GEMINI]: {
    id: PROVIDER_IDS.GEMINI,
    datasets: ["llm-chat-fallback"],
    assetClasses: ["ai"],
    auth: "api-key",
    status: "APPROVED",
    termsUrl: "https://ai.google.dev/terms",
    docsUrl: "https://ai.google.dev/gemini-api/docs",
  },
  [PROVIDER_IDS.HUGGINGFACE]: {
    id: PROVIDER_IDS.HUGGINGFACE,
    datasets: ["open-weight-models", "embeddings", "ner", "rerankers"],
    assetClasses: ["ai"],
    auth: "api-key",
    status: "RESEARCH_ONLY",
    termsUrl: "https://huggingface.co/terms-of-service",
    docsUrl: "https://huggingface.co/docs/inference-providers",
  },
};

export function getProviderDefinition(id: string): ProviderDefinition | undefined {
  return PROVIDER_REGISTRY[id];
}

/** T43/T55: only APPROVED providers may serve production routing. */
export function isProviderApproved(id: string): boolean {
  return PROVIDER_REGISTRY[id]?.status === "APPROVED";
}

export function approvedProviders(): ProviderDefinition[] {
  return Object.values(PROVIDER_REGISTRY).filter(p => p.status === "APPROVED");
}

/**
 * Commit M reconciliation (founder §25) — model identity ATTESTATION.
 *
 * A model id may be used as the IMPLICIT default (and surfaced as
 * authoritative provenance metadata) only when it is attested HERE, in the
 * approved provider registry. Attestation basis for each entry:
 *
 *  - chat-api / "agnes-3.0-flash": the operator's OpenAI-compatible endpoint
 *    (CHAT_API_BASE_URL, documented in .env.example) serves this model id.
 *    Re-attested 2027-01-01 after the provider RETIRED the previous default
 *    "agnes-2.5-flash": that id vanished from the provider's /models list and
 *    every completion returned HTTP 500 get_channel_failed, which took the
 *    live chat to HTTP 502. Raw evidence (the /models list, the failing
 *    agnes-2.5-flash completion, the agnes-3.0-flash completion echoing
 *    `model: "agnes-3.0-flash"`, and the live 502) is archived in
 *    docs/evidence/round-agnes-chat-model-attestation/, and
 *    scripts/auditModelIdentity.ts re-verifies the id against the provider's
 *    own /models + completion echo. Not a guess: archived + re-runnable
 *    evidence. The retired id is deliberately NOT attested.
 *  - gemini / "models/gemini-2.5-flash": the Google-approved model family
 *    per the Gemini API docs (provider docsUrl), the runtime fallback
 *    since Phase 5.
 *
 * An operator-configured CHAT_MODEL is an explicit attestation and is
 * accepted as-is. What fails closed here is the UNATTESTED implicit case:
 * with no env model and no registry entry, no candidate is created (the
 * request surfaces 503) — never an invented model id. `isWellFormedModelId`
 * keeps control characters/whitespace out of provider metadata (rule 9).
 */
export const ATTESTED_PROVIDER_MODELS: Record<string, ReadonlySet<string>> = {
  [PROVIDER_IDS.CHAT_API]: new Set(["agnes-3.0-flash"]),
  [PROVIDER_IDS.GEMINI]: new Set(["models/gemini-2.5-flash"]),
};

/** The attested implicit default model for a provider, or undefined. */
export function attestedDefaultModel(providerId: string): string | undefined {
  const set = ATTESTED_PROVIDER_MODELS[providerId];
  return set ? [...set][0] : undefined;
}

/** A model id is a boundary input (rule 9): shape-check before use. */
export function isWellFormedModelId(model: string): boolean {
  return /^[A-Za-z0-9._:\/-]{1,80}$/.test(model);
}

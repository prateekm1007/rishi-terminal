-- ============================================================
-- 040_filings.sql — D4B (Auditor Update, 2026-12-23): exchange filings,
-- each with its address, SHA-256, publication time and page text.
--
-- Insert-only (C22): a stored filing or pledge reading is never edited,
-- deleted or truncated by any role. If a permission ends and copies must
-- go, that is a reviewed migration, not a job.
--
-- No user_id and no user data. Clients never read these tables directly.
-- Written by scripts/ingest/filings.ts. NOT WIRED (C21): no page or route
-- reads them yet.
-- (037 is #467, 038 is D3, 039 is reserved for #443.)
-- ============================================================

CREATE TABLE filings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('concall_transcript', 'shareholding')),
  symbol TEXT NOT NULL CHECK (symbol ~ '^[A-Z0-9&.-]{1,20}$'),
  isin TEXT NOT NULL CHECK (isin ~ '^IN[A-Z0-9]{9}[0-9]$'),
  exchange TEXT NOT NULL DEFAULT 'NSE' CHECK (exchange IN ('NSE', 'BSE')),
  exchange_ref TEXT NOT NULL CHECK (length(exchange_ref) BETWEEN 1 AND 64),
  source_url TEXT NOT NULL UNIQUE CHECK (source_url LIKE 'https://%' AND length(source_url) <= 500),
  -- Of the bytes received from source_url.
  sha256 TEXT NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  byte_length INTEGER NOT NULL CHECK (byte_length > 0),
  published_at TIMESTAMPTZ NOT NULL,
  -- Shareholding: stated by the exchange. Transcript: the last quarter
  -- that had ended when it was published.
  quarter_end DATE NOT NULL,
  -- letter_only: a cover letter without the transcript. scanned: images,
  -- no text layer. Neither can support a quote.
  content_state TEXT NOT NULL CHECK (content_state IN ('text', 'letter_only', 'scanned', 'xbrl')),
  -- [{"page": 1, "text": "…"}], page numbers as in the PDF.
  pages JSONB NOT NULL CHECK (jsonb_typeof(pages) = 'array'),
  extractor TEXT CHECK (length(extractor) <= 64),
  -- {promoterPct, publicPct, employeeTrustPct, statedInDocument}
  shareholding JSONB,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((kind = 'shareholding') = (content_state = 'xbrl')),
  CHECK ((kind = 'shareholding') = (shareholding IS NOT NULL)),
  CHECK ((kind = 'concall_transcript') = (extractor IS NOT NULL)),
  CHECK (content_state <> 'text' OR jsonb_array_length(pages) > 0),
  CHECK ((published_at AT TIME ZONE 'Asia/Kolkata')::date >= quarter_end)
);
CREATE INDEX idx_filings_symbol_quarter ON filings(symbol, kind, quarter_end DESC);

-- NSE serves only the current pledge figure, so each day's reading is kept.
CREATE TABLE promoter_pledge_readings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  symbol TEXT NOT NULL CHECK (symbol ~ '^[A-Z0-9&.-]{1,20}$'),
  isin TEXT NOT NULL CHECK (isin ~ '^IN[A-Z0-9]{9}[0-9]$'),
  observed_on DATE NOT NULL,
  -- The date of the shareholding the exchange measured against.
  as_of DATE NOT NULL,
  -- Null when the company has no promoter shares.
  pledged_pct_of_promoter NUMERIC(5, 2) CHECK (pledged_pct_of_promoter BETWEEN 0 AND 100),
  pledged_shares BIGINT NOT NULL CHECK (pledged_shares >= 0),
  promoter_shares BIGINT NOT NULL CHECK (promoter_shares >= pledged_shares),
  source_url TEXT NOT NULL CHECK (source_url LIKE 'https://%'),
  sha256 TEXT NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (symbol, observed_on),
  CHECK ((promoter_shares = 0) = (pledged_pct_of_promoter IS NULL))
);

ALTER TABLE filings ENABLE ROW LEVEL SECURITY; -- no policies: deny all clients
ALTER TABLE promoter_pledge_readings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON filings, promoter_pledge_readings FROM PUBLIC, anon, authenticated;
REVOKE UPDATE, DELETE, TRUNCATE ON filings, promoter_pledge_readings FROM service_role;

CREATE OR REPLACE FUNCTION refuse_filing_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION '%: % refused (insert-only)', TG_TABLE_NAME, TG_OP USING ERRCODE = '42501';
END $$;

CREATE TRIGGER filings_insert_only BEFORE UPDATE OR DELETE ON filings
  FOR EACH ROW EXECUTE FUNCTION refuse_filing_change();
CREATE TRIGGER filings_no_truncate BEFORE TRUNCATE ON filings
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_filing_change();
CREATE TRIGGER pledge_readings_insert_only BEFORE UPDATE OR DELETE ON promoter_pledge_readings
  FOR EACH ROW EXECUTE FUNCTION refuse_filing_change();
CREATE TRIGGER pledge_readings_no_truncate BEFORE TRUNCATE ON promoter_pledge_readings
  FOR EACH STATEMENT EXECUTE FUNCTION refuse_filing_change();

// lib/registry/equityIdentityBuild.ts — builds the canonical identity table
// from the AUTHORITATIVE NSE EQUITY_L snapshot (data/security-master/*.csv),
// the reviewed ticker aliases and the seed registry names.
//
// This is the SAME resolution logic the security-master generator documents
// in data/security-master/SOURCES.md, reused for the app-facing identity
// table (one resolution rule, rule 14):
//
//  1. Exact symbol match in the official listing.
//  2. Punctuation-normalized symbol match (BAJAJAUTO ↔ BAJAJ-AUTO, M&M).
//  3. Reviewed rename alias (tickerAliases.json old → canonical seed key),
//     resolved in reverse against the official symbol.
//  4. Name agreement (lib/db/nameAgreement) — never a one-token guess.
//  5. Otherwise UNRESOLVED: isin null, source seed:placeholder, reason kept.
//
// The module is pure (no fs, no STOCKS import): the generator script and the
// drift test supply the CSV text and seed rows.

import { nameTokens } from "@/lib/db/nameAgreement";
import { isinChecksumValid, normalizeIdentitySymbol, type IdentityStatus } from "./equityIdentity";

export interface CsvEquityRow {
  symbol: string;
  companyName: string;
  series: string;
  listedOn: string | null;
  isin: string;
}

export interface IdentitySeedInput {
  symbol: string;
  name: string;
  exchange: string;
}

export interface IdentityTableRecord {
  exchange: string;
  exchangeSymbol: string | null;
  isin: string | null;
  companyName: string | null;
  status: IdentityStatus;
  source: string;
  listedOn: string | null;
  limitations: string[];
  /** The product seed name; present on UNRESOLVED rows for curation traceability. */
  seedName?: string | null;
}

export interface IdentityTableFile {
  schemaVersion: 1;
  source: {
    file: string;
    snapshotDate: string;
    dataRows: number;
    /** SHA-256 recorded in data/security-master/SOURCES.md (the original download). */
    recordedSha256: string | null;
    provenance: string;
  };
  records: Record<string, IdentityTableRecord>;
}

export interface IdentityBuildStats {
  total: number;
  official: number;
  aliasResolved: number;
  nameResolved: number;
  unresolved: number;
  invalidIsin: number;
  exchangeCorrections: number;
  /** Weaker name/alias bindings stripped when one ISIN bound several app symbols. */
  collisionDowngrades: number;
}

/** Minimal RFC-4180-ish line parser (the NSE file has no quoted commas today). */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

const MONTHS: Record<string, number> = {
  JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
  JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11,
};

/** NSE dates are DD-MMM-YYYY; emit ISO YYYY-MM-DD (null when unparseable). */
export function nseDateToIso(raw: string | undefined): string | null {
  if (!raw) return null;
  const m = /^(\d{2})-([A-Z]{3})-(\d{4})$/i.exec(raw.trim());
  if (!m) return null;
  const day = Number(m[1]);
  const month = MONTHS[m[2]!.toUpperCase()];
  const year = Number(m[3]);
  if (month === undefined || day < 1 || day > 31) return null;
  const mm = String(month + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

export function parseNseEquityCsv(text: string): CsvEquityRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const header = parseCsvLine(lines[0]!).map((h) => h.replace(/^\uFEFF/, ""));
  const col = (name: string): number => header.findIndex((h) => h.toUpperCase() === name);
  const iSymbol = col("SYMBOL");
  const iName = col("NAME OF COMPANY");
  const iSeries = col("SERIES");
  const iListed = col("DATE OF LISTING");
  const iIsin = col("ISIN NUMBER");
  const rows: CsvEquityRow[] = [];
  for (const line of lines.slice(1)) {
    const f = parseCsvLine(line);
    const symbol = f[iSymbol] ?? "";
    if (!symbol) continue;
    rows.push({
      symbol,
      companyName: f[iName] ?? "",
      series: f[iSeries] ?? "",
      listedOn: nseDateToIso(f[iListed]),
      isin: (f[iIsin] ?? "").trim(),
    });
  }
  return rows;
}

interface Indexes {
  bySymbol: Map<string, CsvEquityRow>;
  byNorm: Map<string, CsvEquityRow[]>;
}

function buildIndexes(rows: readonly CsvEquityRow[]): Indexes {
  const bySymbol = new Map<string, CsvEquityRow>();
  const byNorm = new Map<string, CsvEquityRow[]>();
  for (const row of rows) {
    bySymbol.set(row.symbol.toUpperCase(), row);
    const norm = normalizeIdentitySymbol(row.symbol);
    const list = byNorm.get(norm) ?? [];
    list.push(row);
    byNorm.set(norm, list);
  }
  return { bySymbol, byNorm };
}

function bind(
  row: CsvEquityRow,
  status: IdentityStatus,
  source: string,
  extraLimitations: string[] = [],
): IdentityTableRecord {
  const isinValid = isinChecksumValid(row.isin);
  return {
    exchange: "NSE",
    exchangeSymbol: row.symbol,
    isin: isinValid ? row.isin : null,
    companyName: row.companyName || null,
    // A checksum-invalid official ISIN must never back an OFFICIAL/NAME claim.
    status: isinValid ? status : "UNRESOLVED",
    source: isinValid ? source : "seed:placeholder",
    listedOn: row.listedOn,
    limitations: [
      ...extraLimitations,
      ...(isinValid ? [] : [`official ISIN ${row.isin} failed check-digit validation — identity withheld`]),
    ],
  };
}

/**
 * Resolve every seed symbol to one identity record. The returned record
 * map has EXACTLY one entry per seed symbol (the whole universe — C37).
 */
export function buildIdentityRecords(
  seeds: readonly IdentitySeedInput[],
  csvText: string,
  aliases: Record<string, string>,
  snapshotDate: string,
): { records: Record<string, IdentityTableRecord>; stats: IdentityBuildStats } {
  const rows = parseNseEquityCsv(csvText);
  const { bySymbol, byNorm } = buildIndexes(rows);
  const sourceBase = `nse:equity_l:${snapshotDate}`;

  // old alias symbol -> canonical seed key (the JSON is old -> canonical).
  const reverseAliases = new Map<string, string[]>();
  for (const [oldSym, canonical] of Object.entries(aliases)) {
    const list = reverseAliases.get(canonical.toUpperCase()) ?? [];
    list.push(oldSym.toUpperCase());
    reverseAliases.set(canonical.toUpperCase(), list);
  }

  const records: Record<string, IdentityTableRecord> = {};
  const stats: IdentityBuildStats = {
    total: seeds.length,
    official: 0,
    aliasResolved: 0,
    nameResolved: 0,
    unresolved: 0,
    invalidIsin: 0,
    exchangeCorrections: 0,
    collisionDowngrades: 0,
  };

  for (const seed of seeds) {
    const key = seed.symbol.toUpperCase();
    const limitations: string[] = [];
    let exchange = (seed.exchange || "").toUpperCase();
    if (exchange !== "NSE" && exchange !== "BSE") {
      limitations.push(`seed exchange ${JSON.stringify(seed.exchange)} is not a valid venue — treated as NSE for the NSE-only registry`);
      exchange = "NSE";
      stats.exchangeCorrections += 1;
    }

    let record: IdentityTableRecord | null = null;

    // 1. Exact official symbol.
    const exact = bySymbol.get(key);
    if (exact) record = bind(exact, "OFFICIAL", sourceBase);

    // 2. Punctuation-normalized symbol (unique only).
    if (!record) {
      const normMatches = byNorm.get(normalizeIdentitySymbol(key)) ?? [];
      if (normMatches.length === 1) {
        const row = normMatches[0]!;
        record = bind(row, "OFFICIAL", sourceBase, [
          `symbol punctuation normalized: app ${key} ↔ official ${row.symbol}`,
        ]);
      }
    }

    // 3. Reviewed rename aliases (reverse lookup).
    if (!record) {
      for (const oldSym of reverseAliases.get(key) ?? []) {
        const aliasRow = bySymbol.get(oldSym) ?? (byNorm.get(normalizeIdentitySymbol(oldSym)) ?? [])[0];
        if (aliasRow) {
          record = bind(aliasRow, "ALIAS_RESOLVED", `${sourceBase}+tickerAliases:T12`, [
            `app symbol ${key} reaches official symbol ${aliasRow.symbol} through reviewed alias key ${oldSym}`,
          ]);
          break;
        }
      }
    }

    // 4. Name containment — the SOURCES.md rule 2 used by the authoritative
    //    security-master generator: EVERY seed name token must be contained
    //    in the official name, and exactly ONE official row may match. The
    //    looser symmetric ≥2-token `agreesEnough` rule is reserved for the
    //    direct-symbol name gate in populateSecurityMasterImpl; using it for
    //    name-only discovery bound RRVL ("Reliance Retail Ventures") to an
    //    unrelated micro-cap sharing only generic tokens (independent audit
    //    finding B1). Generic tokens alone can never satisfy containment
    //    because the distinctive seed tokens must also be present.
    if (!record) {
      const seedTokens = nameTokens(seed.name);
      // A single distinctive token is usually an acronym (GSPL, HEG). The
      // name-agreement gate's own rule is that one shared token is never
      // enough to prove identity — an acronym can expand to a different
      // listed entity (the GSPL→GSPLTRANS case). Such renames need a sourced
      // name_overrides entry and stay UNRESOLVED until curated.
      const nameCandidates = seedTokens.size >= 2
        ? rows.filter((r) => {
            const officialTokens = nameTokens(r.companyName);
            for (const token of seedTokens) if (!officialTokens.has(token)) return false;
            return true;
          })
        : [];
      if (nameCandidates.length === 1) {
        record = bind(nameCandidates[0]!, "NAME_RESOLVED", `${sourceBase}+name-containment`);
      } else if (nameCandidates.length > 1) {
        limitations.push(`name containment matched ${nameCandidates.length} official rows — ambiguous, left unresolved`);
      }
    }

    // 5. Fail-closed unresolved. The seed display name is retained only as
    //    `seedName` for curation; `companyName` stays null so no consumer can
    //    mistake an unconfirmed seed name for the official company identity.
    if (!record) {
      record = {
        exchange,
        exchangeSymbol: null,
        isin: null,
        companyName: null,
        seedName: seed.name || null,
        status: "UNRESOLVED",
        source: "seed:placeholder",
        listedOn: null,
        limitations: [
          ...limitations,
          "no authoritative NSE EQUITY_L row bound by symbol, alias or full name containment — identity unconfirmed; no ISIN invented",
        ],
      };
      stats.unresolved += 1;
    } else {
      record.limitations = [...limitations, ...record.limitations];
      if (record.status === "OFFICIAL") stats.official += 1;
      else if (record.status === "ALIAS_RESOLVED") stats.aliasResolved += 1;
      else if (record.status === "NAME_RESOLVED") stats.nameResolved += 1;
    }

    if (record.isin === null && record.status !== "UNRESOLVED") stats.invalidIsin += 1;
    records[key] = record;
  }

  // ── Whole-universe identity collision pass (C34/C37) ──────────────────
  // In this NSE-only table one ISIN must identify exactly one app symbol.
  // A name-only match can be a false friend (e.g. "Kapil Raj Feeds (Avanti)"
  // matching Avanti Feeds and borrowing its ISIN). When several app symbols
  // carry the same ISIN, keep the highest-confidence binding and DOWNGRADE
  // the weaker ones to UNRESOLVED — the borrowed identity is removed rather
  // than silently shared. NSE/BSE dual listings are distinct exchanges and
  // are handled by the exchange-scoped registry, not this NSE-only table.
  const confidence: Record<IdentityStatus, number> = {
    OFFICIAL: 3,
    ALIAS_RESOLVED: 2,
    NAME_RESOLVED: 1,
    UNRESOLVED: 0,
  };
  const byIsin = new Map<string, string[]>();
  for (const [symbol, record] of Object.entries(records)) {
    if (!record.isin) continue;
    const group = byIsin.get(record.isin) ?? [];
    group.push(symbol);
    byIsin.set(record.isin, group);
  }
  for (const [isin, symbols] of byIsin) {
    if (symbols.length < 2) continue;
    const ranked = symbols
      .map((symbol) => ({ symbol, rank: confidence[records[symbol]!.status] }))
      .sort((a, b) => b.rank - a.rank || (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0));
    // v88eqid2: only a STRICTLY higher confidence may keep the ISIN. Two bindings
    // at the same confidence are equally unproven — both are downgraded; there is
    // no alphabetical "winner" (independent review finding on #684).
    const keep = ranked.filter((r) => r.rank > (ranked[1]?.rank ?? -1)).map((r) => r.symbol);
    for (const { symbol } of ranked) {
      if (keep.includes(symbol)) continue;
      const weak = records[symbol]!;
      const previousStatus = weak.status;
      weak.limitations = [
        ...weak.limitations,
        keep.length === 0
          ? `identity collision: ISIN ${isin} is claimed by ${symbols.join(", ")} at equal confidence — none is authoritatively bound, so all were downgraded to UNRESOLVED rather than sharing the identity`
          : `identity collision: ISIN ${isin} is authoritatively bound to ${keep.join(", ")}; the weaker ${previousStatus} binding was downgraded to UNRESOLVED rather than sharing the identity`,
      ];
      weak.isin = null;
      weak.exchangeSymbol = null;
      weak.companyName = null;
      weak.listedOn = null;
      weak.status = "UNRESOLVED";
      weak.source = "seed:placeholder";
      stats.collisionDowngrades += 1;
      stats.unresolved += 1;
      if (previousStatus === "NAME_RESOLVED") stats.nameResolved -= 1;
      else if (previousStatus === "ALIAS_RESOLVED") stats.aliasResolved -= 1;
      else if (previousStatus === "OFFICIAL") stats.official -= 1;
    }
  }

  return { records, stats };
}

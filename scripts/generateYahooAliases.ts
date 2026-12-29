// scripts/generateYahooAliases.ts (round 21, LP3; round 24 merge)
//
// Builds lib/registry/yahooAliases.json from the committed verification
// artifacts (round 21 + round 24). Every mapping in an artifact passed
// BOTH pre-registered gates:
//   1. the OLD symbol returns nothing on the product's own transport
//      (v7/spark .NS+.BO in round 21; v8/chart .NS+.BO in round 24 —
//      chart 404 implies spark omission for the same instrument), and
//      the CURRENT symbol returns an INR observation;
//   2. the provider's disclosed instrument name agrees with the seed row's
//      company name (normalized token overlap >= 0.6, or the candidate
//      ticker text equals the seed company name — the round-24 FIRSTCRY
//      lesson: 'FirstCry' seed name, FIRSTCRY.NS ticker, 'Brainbees
//      Solutions Limited' provider name).
//
// Judgment-call EXCLUSIONS are encoded here, with reasons, so the decision
// is auditable in code rather than buried in a notebook:
//   - TATAMOTORS: RESOLVED round 29 (2026-12-29) — the founder's
//     directive ("wire unavailable surfaces with the best possible data")
//     settled the demerger's identity question: the seed row keeps the
//     parent identity, served by TMCV "TATA MOTORS LIMITED". The round-24
//     ambiguity exclusion is retired; see EXCLUDED below and
//     docs/evidence/round29/.
//   - KWALITY: the bare seed name "Kwality" matched both Kwality
//     Pharmaceuticals (KPL) and a second Kwality entity at overlap 1.0;
//     the seed row's company identity is not provider-establishable.
//
// Round-24 artifact rows that are NOT renames (duplicate-seed-row
// MCXINDIA->MCX, ambiguous-identity TATAMOTORS, candidate-rejected
// WELSPUNIND->WELCORP) carry their own decision strings and are skipped
// by the decision === "rename" filter below; their evidence lives in
// docs/evidence/round24/.

import fs from "node:fs";
import { STOCKS } from "../data/stocks";

const DEFAULT_ARTIFACTS = [
  "docs/evidence/round21/unavailable-symbols-verification.json",
  "docs/evidence/round24/unavailable-symbols-verification-round24.json",
  "docs/evidence/round29/unavailable-symbols-verification-round29.json",
];
const ARTIFACTS = process.argv.slice(2).length > 0
  ? process.argv.slice(2)
  : DEFAULT_ARTIFACTS;
const OUT = "lib/registry/yahooAliases.json";

const EXCLUDED: Record<string, string> = {
  // TATAMOTORS: RESOLVED round 29 (2026-12-29, founder directive "wire
  // unavailable surfaces with the best possible data") — the seed row
  // keeps the parent identity, served by TMCV "TATA MOTORS LIMITED"; the
  // round-24 ambiguity exclusion is retired. No TATAMOTORS entry remains.
  // The round-29 duplicate-seed rows (the current symbol is ALREADY a
  // STOCKS key; aliasing would serve one instrument under two row keys —
  // the D1-02 registry-merge lane owns the dedupe):
  GUJGASLTD: "Duplicate seed row (round 29): GSPL is itself a STOCKS key (Gujarat Gas merged into GSPL).",
  UJJIVAN: "Duplicate seed row (round 29): UJJIVANSFB is itself a STOCKS key (Ujjivan Financial merged into the SFB).",
  WELSPUNIND: "Duplicate seed row (round 29): WELSPUNLIV is itself a STOCKS key (Welspun India renamed Welspun Living).",
  IBULHSGFIN: "Duplicate seed row (round 29): SAMMAANCAP is itself a STOCKS key (Indiabulls Housing renamed Sammaan Capital).",
  KALYANAJW: "Duplicate seed row (round 29): KALYANKJIL is itself a STOCKS key (the seed ticker was wrong; Kalyan Jewellers trades as KALYANKJIL).",
  KWALITY:
    "Bare seed name 'Kwality' matched two different companies (Kwality Pharmaceuticals KPL and a second Kwality entity) at overlap 1.0; identity not provider-establishable.",
  // The five below are DUPLICATE SEED ROWS, not renames: the seed universe
  // holds the old symbol AND the current symbol as two separate rows for
  // the same instrument (T12's merge missed these pairs). The correct fix
  // is a registry merge (D1-02 follow-up) — aliasing would paper over a
  // seed-universe defect by serving one instrument's observation under two
  // row keys. Reported to the founder in the round-21 evidence.
  BLUESTAR:
    "Duplicate seed row: BLUESTARCO is itself a STOCKS key (current Blue Star symbol); the BLUESTAR row is the old symbol of the same instrument.",
  COLGATE:
    "Duplicate seed row: COLPAL is itself a STOCKS key; the COLGATE row is the old symbol of the same instrument.",
  INFOEDGE:
    "Duplicate seed row: NAUKRI is itself a STOCKS key; the INFOEDGE row is the old symbol of the same instrument.",
  JAINIRRIG:
    "Duplicate seed row: JISLJALEQS is itself a STOCKS key; the JAINIRRIG row is the old symbol of the same instrument.",
  TASYBITE:
    "Duplicate seed row: TASTYBITE is itself a STOCKS key; the TASYBITE row is a typo/old symbol of the same instrument.",
  // Round-29 audit (2026-12-29): the seed universe gained SHRIRAMFIN since
  // round 24, so the round-21 rename SRTRANSFIN -> SHRIRAMFIN became a
  // duplicate seed row — aliasing it now would serve one instrument under
  // two row keys. Recorded in the round-29 artifact; the registry-merge
  // lane (D1-02) owns the dedupe.
  SRTRANSFIN:
    "Duplicate seed row (round 29): SHRIRAMFIN is itself a STOCKS key; the SRTRANSFIN row is the old symbol of the same instrument.",
};

interface ArtifactRow {
  symbol: string;
  seedName: string;
  oldProbeNS: string;
  oldProbeBO: string;
  decision: string;
  acceptedAlias: string | null;
  evidence: string;
}

interface ArtifactFile {
  rows: ArtifactRow[];
}

function fail(msg: string): never {
  console.error(`[generateYahooAliases] REFUSING: ${msg}`);
  process.exit(1);
}

// Deterministic order: artifacts load in the declared order and rows keep
// their file order; the output map is key-sorted regardless.
const rows: ArtifactRow[] = [];
for (const path of ARTIFACTS) {
  if (!fs.existsSync(path)) fail(`artifact not found: ${path}`);
  const artifact = JSON.parse(fs.readFileSync(path, "utf8")) as ArtifactFile;
  if (!Array.isArray(artifact.rows)) fail(`artifact ${path} has no rows array`);
  rows.push(...artifact.rows);
}

const map: Record<string, string> = {};
// Collect ALL collisions before writing anything: a value that is itself a
// STOCKS key means the seed universe holds the same instrument TWICE (an
// old and a current symbol as separate rows). Aliasing such a pair would
// create two cache rows and split freshness — the duplicate-row defect
// belongs to the registry work (D1-02), not to this map.
const collisions: string[] = [];
for (const row of rows) {
  if (row.decision !== "rename" || !row.acceptedAlias) continue;
  if (!EXCLUDED[row.symbol] && STOCKS[row.acceptedAlias]) collisions.push(`${row.symbol} -> ${row.acceptedAlias}`);
}
if (collisions.length > 0) {
  fail(`alias values that are themselves STOCKS keys (duplicate seed rows): ${collisions.join("; ")}`);
}
for (const row of rows) {
  if (row.decision !== "rename" || !row.acceptedAlias) continue;
  if (EXCLUDED[row.symbol]) {
    console.log(`[generateYahooAliases] excluded ${row.symbol} -> ${row.acceptedAlias} (${EXCLUDED[row.symbol]})`);
    continue;
  }
  if (row.oldProbeNS !== "miss" || row.oldProbeBO !== "miss") {
    fail(`${row.symbol}: accepted row must have missed on BOTH suffixes (NS=${row.oldProbeNS} BO=${row.oldProbeBO})`);
  }
  if (row.acceptedAlias === row.symbol) {
    fail(`${row.symbol}: identity mapping is not an alias`);
  }
  // Artifact precedence: a LATER artifact re-decides a symbol an earlier
  // one already accepted — the round-29 re-audit re-verified TATAMOTORS
  // (round 21 accepted TMCV, round 24 marked it ambiguous, round 29
  // re-accepted TMCV under the founder's 2026-12-29 directive). Two rows
  // for one key are allowed ONLY when they agree on the alias; a real
  // conflict still fails.
  if (map[row.symbol]) {
    if (map[row.symbol] === row.acceptedAlias) continue;
    fail(`${row.symbol}: conflicting alias across artifacts (${map[row.symbol]} vs ${row.acceptedAlias})`);
  }
  map[row.symbol] = row.acceptedAlias;
}

const values = Object.values(map);
if (new Set(values).size !== values.length) fail("alias values are not unique");

const ordered: Record<string, string> = {};
for (const k of Object.keys(map).sort()) ordered[k] = map[k];

const doc = {
  $comment:
    "LP3 (rounds 21 + 24, extended round 29): registry symbol -> CURRENT Yahoo/NSE provider identifier for the PRICE TRANSPORT only. " +
    "Generated by scripts/generateYahooAliases.ts from the committed verification artifacts " +
    "(docs/evidence/round21/unavailable-symbols-verification.json + docs/evidence/round24/unavailable-symbols-verification-round24.json + docs/evidence/round29/unavailable-symbols-verification-round29.json; " +
    "provider probes: old symbol dead on both suffixes; current symbol returns INR; provider instrument name agrees with the seed row name). " +
    "Concept note: this is the provider-identifier map (what Yahoo serves), NOT the registry rename map " +
    "(lib/registry/tickerAliases.json — what users may type); the two legitimately differ where Yahoo lags or leads the registry (ABCL, ZENSAR, PURAVANKARA). " +
    "Cache rows stay keyed by the REQUESTED registry symbol; never key a cache row from this map.",
  ...ordered,
};

fs.writeFileSync(OUT, JSON.stringify(doc, null, 2) + "\n");
console.log(`[generateYahooAliases] wrote ${OUT} with ${Object.keys(ordered).length} entries`);

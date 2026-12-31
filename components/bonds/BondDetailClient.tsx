'use client';

import { useEffect, useState, type CSSProperties } from 'react';

import type { Bond } from '../../data/bonds';
import { usePrice } from '../../hooks/useLivePrices';
import { AssetPriceChart } from '../terminal/AssetPriceChart';
import { AssetTerminal } from '../terminal/AssetTerminal';
import { adaptBond } from '../../lib/adapters/bondAdapter';
import type { UniversalAsset } from '../../lib/types/asset';
import { dataQualityFromAssetInputs, verdictsAllowed } from '../../lib/dataQuality';
import { ProvenanceChip, chipStateForPresentation } from '../shared/ProvenanceChip';
import { presentationState } from '../../lib/pricePresentation';
import { bondQuotePresentation } from '../../lib/bonds/quotePresentation';
// cross-asset-evidence-and-copy: the metric-level Evidence Drawer — the
// stock detail's [data-evidence] convention, on the bond page too.
import { EvidenceDrawer } from '../ui/EvidenceDrawer';
import { EvidenceRecordList } from '../shared/EvidenceRecordList';
import {
  bondQuoteEvidenceRecords,
  evidenceRecordsForTrigger,
} from '../../lib/assetsDetail/evidence';
import type { StockEvidenceRecord } from '../../lib/stockDetail/evidence';

function scoreColor(v: number) {
  return v >= 75 ? '#22C55E' : v >= 55 ? '#D4AF37' : '#EF4444';
}

// C36 (task bond-in10ys-stale-and-fields): NO ingest observes these fields —
// the static registry rows are null (S0G-2) and the yield feed carries no
// bond analytics — so each renders its explicit Unavailable state with the
// why; the em dash IS the value. Never an invented number, never a static
// registry value dressed as an observation.
const BOND_METRIC_WHY: Record<string, string> = {
  'Clean Price': 'Unavailable — no observed clean price',
  'Modified Duration': 'Unavailable — no observed modified duration',
  'Coupon': 'Unavailable — no observed coupon',
  'Spread': 'Unavailable — no observed spread',
};

// cross-asset-evidence-and-copy: the [data-evidence] key each metric-grid
// tile opens (the drawer is wired by the document-level listener below).
const BOND_TILE_EVIDENCE: Record<string, string> = {
  'YTM': 'bond.ytm',
  'Clean Price': 'bond.clean_price',
  'Modified Duration': 'bond.modified_duration',
  'Coupon': 'bond.coupon',
  'Spread': 'bond.spread',
};

const evidenceTriggerStyle: CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: 0.5,
  fontFamily: 'monospace',
  padding: '2px 8px',
  borderRadius: 4,
  border: '1px solid rgba(212,175,55,0.35)',
  background: 'transparent',
  color: '#D4AF37',
  cursor: 'pointer',
};

export function BondDetailClient({ bond, renderedAtMs }: { bond: Bond; renderedAtMs: number }) {
  const { price: livePriceData } = usePrice(bond.symbol);
  // G7 (audit 2026-10-02, Coder Directions): value + source state + observation
  // time travel TOGETHER. A live observation renders as LIVE; the static
  // registry price renders as REFERENCE — never "LIVE PRICE" over a fallback
  // value. An unobserved change renders as an em dash, never a fabricated
  // 0.00% (a zero change is a real market observation, not unavailability).
  // Full-tab audit 2026-12-27: liveness keyed on price-presence, so a
  // CACHED stored yield wore the "LIVE PRICE" hero label. The state now
  // derives from the entry status via the ONE presentation owner; the
  // static registry price never feeds the hero or the chart asset.
  const priceSt = presentationState(livePriceData);
  const hasObservedPrice = priceSt === 'live' || priceSt === 'cached';
  const displayPrice = hasObservedPrice ? (livePriceData!.price as number) : null;
  // Bond feeds carry the day's YIELD move in `change` (percentage points;
  // lib/livePrice's FRED and proxy paths both leave changePercent24h null),
  // so the day's move reads `change` — never the percent field.
  const displayChange: number | null = livePriceData?.change ?? null;
  // Task bond-in10ys-stale-and-fields (2027-01-01): the observation's OWN
  // disclosed time (the wire's `lastUpdated` carries the FRED series period
  // for cached replays — corrective gate 3) plus the display clock decide
  // freshness: a replay older than the monthly release cycle renders
  // STALE, never CACHED (C35 — the 2026-08-01 observation wore CACHED for
  // five months on the live page). The clock is the page's regeneration
  // clock on first paint (Rule 18 — SSR and hydration agree byte-for-byte)
  // and flips to the viewer's clock on the first post-hydration tick (the
  // Round-53 LivePriceWidget pattern); staleness is monotonic, so the flip
  // can only ever be CACHED → STALE, never the reverse.
  const [displayNow, setDisplayNow] = useState<number>(renderedAtMs);
  useEffect(() => {
    const first = setTimeout(() => setDisplayNow(Date.now()), 0);
    return () => clearTimeout(first);
  }, []);
  const observedIso = livePriceData?.lastUpdated ?? null;
  // Task bond-yield-label (2026-12-31): for every bond this page serves the
  // observed number is a YIELD in percent (lib/livePrice stores the provider
  // yield in the quote's price field), so the page says YIELD, never PRICE,
  // and the YTM block shows that same observation instead of a placeholder.
  const quote = bondQuotePresentation(priceSt, displayPrice, observedIso, displayNow);

  // cross-asset-evidence-and-copy: the metric-level Evidence Drawer — the
  // same 9-field record shape the stock detail shows (source, observation
  // age, freshness, limitations), built ONLY from what this page's wire
  // actually observed. Fields with no upstream data render as explicit
  // UNAVAILABLE records (C36) — never an invented observation.
  const evidenceRecords: StockEvidenceRecord[] = bondQuoteEvidenceRecords({
    symbol: bond.symbol,
    entry: livePriceData,
    nowMs: displayNow,
  });
  const [evidenceDrawer, setEvidenceDrawer] = useState<{ title: string; records: StockEvidenceRecord[] } | null>(null);
  // The stock detail's shared [data-evidence] convention: any control on the
  // page naming a registered key opens the drawer for that metric.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const key = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-evidence]')?.dataset.evidence;
      if (!key) return;
      const opened = evidenceRecordsForTrigger(evidenceRecords, key);
      if (opened !== null) setEvidenceDrawer(opened);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [evidenceRecords]);

  // S0G-2: seed rows carry null numerics. Derived scores below use 0
  // placeholders only when unobserved — all verdict renders are gated
  // by verdictsAllowedHere, so placeholders never surface as verdicts.
  const hasObs = bond.duration !== null && bond.spread !== null && bond.ytm !== null
    && bond.couponRate !== null && bond.maturityYears !== null && bond.price !== null;
  const durationScore =
    bond.duration === null ? 0 :
    bond.duration < 3 ? 85 :
    bond.duration < 7 ? 70 :
    bond.duration < 12 ? 55 : 40;

  const creditScore =
    // Round-5 audit (finding 5): 'SOV' = sovereign obligation — the highest
    // credit quality in this taxonomy, not the fallback bucket.
    bond.rating === 'SOV' ? 95 :
    bond.rating === 'AAA' ? 90 :
    bond.rating === 'AA+' ? 80 :
    bond.rating === 'AA' ? 70 : 50;

  const spreadScore =
    bond.spread === null ? 0 :
    bond.spread < 25 ? 90 :
    bond.spread < 75 ? 70 :
    bond.spread < 150 ? 55 : 40;

  // AUDIT P0: convexity/DV01/real-yield/term-premium/duration-bucket and
  // curve-position were arithmetic on the static registry's inconsistent
  // coupon/ytm/duration — removed; those panels render unavailable.

  const termPremium =
    (bond.ytm === null || bond.couponRate === null) ? null
    : Number(Math.max(0, bond.ytm - bond.couponRate).toFixed(2));

  const curveRegime =
    bond.maturityYears === null || bond.ytm === null ? "UNAVAILABLE"
    : bond.maturityYears >= 10 && bond.ytm > 7
      ? "STEEPENING"
      : bond.maturityYears >= 10
      ? "NEUTRAL"
      : "FRONT-END DOMINATED";

  const overall = Math.round(
    (durationScore + creditScore + spreadScore) / 3
  );

  // P0-5 (round 47, founder order: every surface calls the ONE verdict
  // gate): the bond-rishi heuristic scores read duration, credit and
  // spread from the STATIC bond registry (data/bonds.ts); a live price
  // observation cannot make the verdict inputs live. Mixed provenance
  // rolls up to "seed" — no verdict until live-sourced inputs land.
  const bondQuality = dataQualityFromAssetInputs({
    price: { source: priceSt === 'live' ? 'live' : 'reference', value: displayPrice },
    duration: { source: 'reference', value: bond.duration },
    ytm: { source: 'reference', value: bond.ytm },
    spread: { source: 'reference', value: bond.spread ?? null },
  });
  const verdictsAllowedHere = verdictsAllowed(bondQuality);

  const bondRishis = [
    {
      name: 'Bill Gross',
      tag: 'Bond King',
      score: Math.round((durationScore * 0.40) + (spreadScore * 0.35) + (creditScore * 0.25)),
      signal: bond.duration !== null && bond.duration <= 5 ? 'DURATION CONTROLLED' : 'WATCH RATE RISK',
      thesis: bond.duration !== null && bond.duration <= 5 ? 'Shorter duration keeps rate shocks contained.' : 'Extended duration needs tighter rate-risk discipline.' ,
    },
    {
      name: 'Jeffrey Gundlach',
      tag: 'DoubleLine',
      // S0G audit: a null term premium (unobserved ytm/coupon) is
      // insufficient data for the score — null, never a 0-premium
      // fabrication absorbed into the weighted sum (T11).
      score: termPremium === null ? null : Math.round((spreadScore * 0.40) + (Math.max(0, 100 - Math.abs(termPremium) * 10) * 0.30) + (durationScore * 0.30)),
      signal: termPremium === null ? 'INSUFFICIENT DATA' : curveRegime === 'STEEPENING' ? 'CURVE COMPENSATION' : 'CURVE IS FLAT',
      thesis: termPremium === null ? 'No observed term premium — no verdict, never an estimate.' : termPremium > 0 ? 'Positive term premium supports selective carry.' : 'Curve compensation is thin; prefer quality and carry.',
    },
    {
      name: 'Mohamed El-Erian',
      tag: 'Macro Strategist',
      score: Math.round((creditScore * 0.45) + (durationScore * 0.25) + (spreadScore * 0.30)),
      signal: creditScore >= 80 ? 'QUALITY DEFENSIVE' : 'RISK SELECTIVE',
      thesis: creditScore >= 80 ? 'High-grade balance sheets fit defensive macro portfolios.' : 'Watch liquidity and spread volatility.',
    },
  ];


  // Commit 4 (audit 2026-12): the UniversalAsset is built by the ONE
  // bondAdapter (lib/adapters) — the live price observation and the
  // honest null change (rule 16) override the adapter's seed YTM, and
  // the display country/type travel as optional header fields instead
  // of the hand-rolled inline shape.
  const chartAsset = {
    ...adaptBond(bond),
    price: displayPrice,
    // Commit L3 (§9): null is a real state — an unobserved change stays
    // null (rendered as an em dash below), never a 0.00% filler. The unused
    // marketCap/volume24h shape-fillers are OMITTED (absence ≠ 0).
    change24h: displayChange,
    country: bond.country,
    sector: bond.type,
  } as unknown as UniversalAsset;

  return (
    <main style={{ maxWidth: 1400, margin: '0 auto', padding: 24 }}>
      <div style={{ marginBottom: 24 }}>
        <div style={{ marginBottom: 24 }}>
          {/* Universal asset header (Commit 4: adapters wired; the
              AI-context disclosure shows the exact prompt block the
              evidence pipeline assembles for this asset). */}
          {hasObservedPrice ? (
            <>
              <div style={{ marginBottom: 12 }}>
                <AssetTerminal asset={chartAsset} />
              </div>
              <AssetPriceChart asset={chartAsset} />
            </>
          ) : (
            <div style={{ border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: 20, color: '#888', fontSize: 13 }}>
              Price chart unavailable — no observed bond price (live or cached); static registry prices are withheld (AUDIT P0).
            </div>
          )}
        </div>
        <div style={{ fontSize: 12, color: '#888', marginBottom: 8 }}>
          BONDS
        </div>

        <h1 style={{ fontSize: 32, marginBottom: 8 }}>
          {bond.name}
        </h1>

        <div style={{ color: '#999' }}>
          {bond.issuer} • {bond.type} • {bond.country}
        </div>
      </div>


      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        marginBottom: 24,
        padding: '16px 20px',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: 12
      }}>
        <div>
          <div style={{ fontSize: 12, color: '#888', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>{quote.headline}</span>
            <ProvenanceChip state={chipStateForPresentation(priceSt)} label={quote.chipLabel} title={quote.chipTitle} />
            <button type="button" data-evidence="bond.yield" aria-label="Observed bond yield evidence" style={evidenceTriggerStyle}>
              Evidence
            </button>
          </div>
          <div style={{ fontSize: 36, fontWeight: 700, fontFamily: 'monospace' }}>
            {quote.yieldText}
          </div>
          <div style={{ fontSize: 13, fontFamily: 'monospace', marginTop: 4,
            color: displayChange === null ? 'var(--text-muted)' : displayChange >= 0 ? '#22C55E' : '#EF4444' }}>
            {displayChange === null ? '— 24h change not observed' : `${displayChange >= 0 ? '+' : ''}${displayChange.toFixed(2)} ${quote.changeUnit}`}
          </div>
          {/* Task bond-in10ys-stale-and-fields (defect 5): the yield
              presentation carries the risk notice — a yield is a return,
              not a risk-free number for an investor; it carries duration
              risk (price falls when rates rise). */}
          <div style={{ fontSize: 12, color: '#D4AF37', marginTop: 8, letterSpacing: 0.3 }}>
            Never risk-free — carries duration risk
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 12, color: '#888', display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-end' }}>
            <span>YTM · {quote.ytmState}</span>
            <button type="button" data-evidence="bond.ytm" aria-label="Yield to maturity evidence" style={evidenceTriggerStyle}>
              Evidence
            </button>
          </div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>{quote.yieldText}</div>
          <div style={{ fontSize: 12, color: '#888', marginTop: 4 }}>Duration: —</div>
        </div>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))',
        gap: 16,
        marginBottom: 24
      }}>
        {/* cross-asset-evidence-and-copy: every headline metric tile opens
            its evidence record (BOND_TILE_EVIDENCE) — the observed YTM (the
            same single yield observation) and each analytics field no ingest
            observes, which stays its explicit Unavailable why (C36). */}
        {[
          ['YTM', quote.yieldText],
          ['Clean Price', `—`],
          ['Modified Duration', `—`],
          ['Coupon', `—`],
          ['Spread', `—`],
          ['Rating', bond.rating],
          ['Maturity', bond.maturityDate]
        ].map(([label,value]) => (
          <div key={label} style={{
            border:'1px solid rgba(255,255,255,0.1)',
            borderRadius:12,
            padding:16
          }}>
            <div style={{ fontSize:12,color:'#888' }}>{label}</div>
            <div style={{ fontSize:22,fontWeight:700 }}>{value}</div>
            {BOND_METRIC_WHY[label] && (
              <div style={{ fontSize:11, color:'#94A3B8', marginTop:4 }}>{BOND_METRIC_WHY[label]}</div>
            )}
            {BOND_TILE_EVIDENCE[label] && (
              <button type="button" data-evidence={BOND_TILE_EVIDENCE[label]} aria-label={`${label} evidence`} style={{ ...evidenceTriggerStyle, marginTop: 6 }}>
                Evidence
              </button>
            )}
          </div>
        ))}
      </div>

      <div style={{
        display:'grid',
        gridTemplateColumns:'repeat(auto-fit,minmax(280px,1fr))',
        gap:16
      }}>
        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>Duration Risk</h3>
          <div style={{ fontSize:28, fontWeight:700, color:'#94A3B8' }}>
            —
          </div>
          <div>Unavailable — static reference duration withheld</div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>Credit Quality</h3>
          <div style={{ fontSize:28, fontWeight:700, color:'#94A3B8' }}>
            —
          </div>
          {/* bond-in10ys-stale-and-fields (defect 6): no credit observation
              exists — SOV is the registry's sovereign-identity marker, and
              sovereigns carry no CRA rating. */}
          <div>No observed credit quality — {bond.rating} is the registry&apos;s sovereign-identity marker, not a CRA rating</div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>Spread Analysis</h3>
          <div style={{ fontSize:28, fontWeight:700, color:'#94A3B8' }}>
            —
          </div>
          {/* PR-W2 (2026-12-26): a missing observation carries no unit —
              the old copy dressed a null value as a bps figure. */}
          <div>No spread observation disclosed</div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>Convexity</h3>
          <div style={{ fontSize:28, fontWeight:700, color:'#94A3B8' }}>
            —
          </div>
          <div>Unavailable — no observed convexity</div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>DV01</h3>
          <div style={{ fontSize:28, fontWeight:700, color:'#94A3B8' }}>
            —
          </div>
          <div>Unavailable — no observed DV01</div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>Overall Bond Score <span style={{ fontSize: 10, fontWeight: 400, color: '#94A3B8' }}>(heuristic reference — not the canonical Rishi consensus)</span></h3>
          <div style={{
            fontSize:32,
            fontWeight:700,
            color: verdictsAllowedHere ? scoreColor(overall) : '#94A3B8'
          }}>
            {verdictsAllowedHere ? overall : '—'}
          </div>
          {!verdictsAllowedHere && (
            <div style={{ fontSize: 11, color: '#94A3B8', marginTop: 6 }}>
              No Verdict — the duration, credit and spread inputs are static reference data.
            </div>
          )}
        </div>
      </div>
    
      <div style={{
        display:'grid',
        gridTemplateColumns:'repeat(auto-fit,minmax(280px,1fr))',
        gap:16,
        marginTop:16
      }}>
        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>Yield Curve Position</h3>
          <div style={{ fontSize:24, fontWeight:700 }}>
            —
          </div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>Duration Bucket</h3>
          <div style={{ fontSize:24, fontWeight:700 }}>
            —
          </div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>Real Yield</h3>
          <div style={{ fontSize:24, fontWeight:700 }}>
            —
          </div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>Term Premium</h3>
          <div style={{ fontSize:24, fontWeight:700 }}>
            —
          </div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>±100 bps Rate Shock</h3>
          {/* C36 (bond-in10ys-stale-and-fields, defect 6): the shock table is
              DERIVED from modified duration and convexity — neither is
              observed, so every cell stays the em dash and the reason is
              printed beside it. Never an invented shocked price. */}
          <div style={{ fontSize:24, fontWeight:700, color:'#94A3B8' }}>
            —
          </div>
          <div style={{ fontSize:11, color:'#94A3B8', marginTop:6 }}>
            Unavailable — the ±100 bps shock needs an observed modified duration and convexity; neither is observed
          </div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>Curve Regime</h3>
          <div style={{ fontSize:24, fontWeight:700 }}>
            —
          </div>
        </div>
      </div>

      <div style={{ marginTop: 24, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: 20 }}>
        <div style={{ fontSize: 12, color: '#888', marginBottom: 12, letterSpacing: 1 }}>BOND RISHIS · HEURISTIC REFERENCE</div>
        <div style={{ fontSize: 8, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 12, opacity: 0.8 }}>Deterministic heuristic reference scores — not the canonical Rishi consensus engine (lib/scoring)</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 16 }}>
          {bondRishis.map(r => (
            <div key={r.name} style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 16, background: 'rgba(255,255,255,0.02)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{r.name}</div>
                  <div style={{ fontSize: 11, color: '#888', marginTop: 2 }}>{r.tag}</div>
                </div>
                {/* S0G audit: a null score (insufficient data, T11) renders
                    the em dash — never a color lookup on null. */}
                <div style={{ fontSize: 26, fontWeight: 700, color: verdictsAllowedHere && r.score !== null ? scoreColor(r.score) : '#94A3B8' }}>{verdictsAllowedHere && r.score !== null ? r.score : '—'}</div>
              </div>
              <div style={{ marginTop: 10, fontSize: 11, color: verdictsAllowedHere && r.score !== null ? scoreColor(r.score) : '#94A3B8', fontWeight: 700, letterSpacing: 0.6 }}>{verdictsAllowedHere && r.score !== null ? r.signal : 'NO VERDICT — SEED DATA'}</div>
              <div style={{ marginTop: 8, fontSize: 12, color: '#cbd5e1', lineHeight: 1.5 }}>
                {verdictsAllowedHere
                  ? r.thesis
                  : 'No verdict — this framework reads duration, credit and spread from the static reference registry. Verdicts return when live-sourced bond inputs land.'}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* cross-asset-evidence-and-copy: the metric-level Evidence Drawer —
          the shared 9-field records for whatever [data-evidence] control the
          viewer opened (the stock detail's own drawer shape). */}
      <EvidenceDrawer
        open={evidenceDrawer !== null}
        title={evidenceDrawer?.title ?? 'Evidence'}
        onClose={() => setEvidenceDrawer(null)}
      >
        <EvidenceRecordList records={evidenceDrawer?.records ?? []} nowMs={displayNow} />
      </EvidenceDrawer>
    </main>
  );
}

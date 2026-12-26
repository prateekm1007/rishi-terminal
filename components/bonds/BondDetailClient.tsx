'use client';

import type { Bond } from '../../data/bonds';
import { usePrice } from '../../hooks/useLivePrices';
import { bondMaturityState } from '../../lib/bonds/maturity';
import { AssetPriceChart } from '../terminal/AssetPriceChart';
import { AssetTerminal } from '../terminal/AssetTerminal';
import { adaptBond } from '../../lib/adapters/bondAdapter';
import type { UniversalAsset } from '../../lib/types/asset';
import { dataQualityFromAssetInputs, verdictsAllowed } from '../../lib/dataQuality';

function scoreColor(v: number) {
  return v >= 75 ? '#22C55E' : v >= 55 ? '#D4AF37' : '#EF4444';
}

export function BondDetailClient({ bond }: { bond: Bond }) {
  const { price: livePriceData } = usePrice(bond.symbol);
  // Derived from the recorded date, never stored (one source of truth).
  const maturityState = bondMaturityState(bond.maturityDate);
  // G7 (audit 2026-10-02, Coder Directions): value + source state + observation
  // time travel TOGETHER. A live observation renders as LIVE; the static
  // registry price renders as REFERENCE — never "LIVE PRICE" over a fallback
  // value. An unobserved change renders as an em dash, never a fabricated
  // 0.00% (a zero change is a real market observation, not unavailability).
  // PR-L: a positive number alone is not liveness — the wire's own status
  // decides. The bond "price" on the wire is a YIELD LEVEL (the static
  // registry carries it as STATIC); QA saw that static 6.85 rendered
  // under a "LIVE PRICE" label next to "YTM · REFERENCE" — the exact
  // contradiction this gate removes.
  const isLiveObservation =
    livePriceData?.status === 'LIVE' &&
    typeof livePriceData.price === 'number' &&
    livePriceData.price > 0;
  const displayPrice = isLiveObservation ? (livePriceData!.price as number) : bond.ytm;
  const displayChange: number | null = livePriceData?.changePercent24h ?? null;
  const maturity = bondMaturityState(bond.maturityDate);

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
    price: { source: isLiveObservation ? 'live' : 'reference', value: displayPrice },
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
          {isLiveObservation ? (
            <>
              <div style={{ marginBottom: 12 }}>
                <AssetTerminal asset={chartAsset} />
              </div>
              <AssetPriceChart asset={chartAsset} />
            </>
          ) : (
            <div style={{ border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: 20, color: '#888', fontSize: 13 }}>
              Price chart unavailable — no live bond price observation (static registry prices are withheld).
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

        {/* W6.4 (master brief PR-W6): the LIST page labelled a matured
            instrument, but its detail page did not — IN182DTB matured on
            2026-11-15 and still presented as a live instrument with no
            replacement date invented (the data fix is FD-9). */}
        {maturityState === 'matured' && (
          <div
            data-bond-matured
            style={{
              marginTop: 16,
              padding: '12px 16px',
              borderRadius: 10,
              background: 'rgba(239,68,68,0.10)',
              border: '1px solid rgba(239,68,68,0.4)',
              color: '#FCA5A5',
              fontSize: 12,
              lineHeight: 1.6,
            }}
          >
            <strong style={{ letterSpacing: 1 }}>MATURED</strong> — this instrument reached its recorded
            maturity date on {bond.maturityDate} and is shown as historical reference only. It is not
            a current instrument; no replacement date is asserted here.
          </div>
        )}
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
          {/* PR-L: the displayed number is a YIELD (%, per annum) — the label
              says so, LIVE only for a wire-observed LIVE status, and a
              matured instrument is badged exactly as the list page does. */}
          <div style={{ fontSize: 12, color: '#888', marginBottom: 4 }}>
{maturity === 'matured' ? (
              <span style={{ color: '#F59E0B', fontWeight: 700, letterSpacing: 1 }}>MATURED · </span>
            ) : null}
            {isLiveObservation ? 'LIVE YIELD' : 'REFERENCE YIELD (static registry)'}
          </div>
          <div style={{ fontSize: 36, fontWeight: 700, fontFamily: 'monospace' }}>
            {isLiveObservation && displayPrice !== null ? displayPrice.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'}
          </div>
          <div style={{ fontSize: 13, fontFamily: 'monospace', marginTop: 4,
            color: displayChange === null ? 'var(--text-muted)' : displayChange >= 0 ? '#22C55E' : '#EF4444' }}>
            {displayChange === null ? '— 24h change not observed' : `${displayChange >= 0 ? '+' : ''}${displayChange.toFixed(2)}%`}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 12, color: '#888' }}>
            YTM <span style={{ color: '#94A3B8' }}>· UNAVAILABLE</span>
          </div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>—</div>
          <div style={{ fontSize: 12, color: '#888', marginTop: 4 }}>Duration: —</div>
        </div>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))',
        gap: 16,
        marginBottom: 24
      }}>
        {[
          ['YTM', `—`],
          ['Duration', `—`],
          ['Spread', `—`],
          ['Coupon', `—`],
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
          <div>{bond.rating}</div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>Spread Analysis</h3>
          <div style={{ fontSize:28, fontWeight:700, color:'#94A3B8' }}>
            —
          </div>
          <div>Unavailable — no spread observation for this instrument</div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>Convexity</h3>
          <div style={{ fontSize:28, fontWeight:700 }}>
            —
          </div>
        </div>

        <div style={{ border:'1px solid rgba(255,255,255,0.1)', borderRadius:12, padding:20 }}>
          <h3>DV01</h3>
          <div style={{ fontSize:28, fontWeight:700 }}>
            —
          </div>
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
          <h3>Rate Sensitivity</h3>
          <div style={{ fontSize:24, fontWeight:700 }}>
            —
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
        <div style={{ fontSize: 8, color: 'var(--text-muted)', letterSpacing: 1, marginBottom: 12, opacity: 0.8 }}>Deterministic heuristic reference scores — not the canonical Rishi consensus engine</div>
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
    </main>
  );
}

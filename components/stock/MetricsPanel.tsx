'use client';
import { useLanguage } from '@/lib/language';
import { useFundamentals } from '@/hooks/useFundamentals';
import { MetricCard, StatGroup } from './StyleGuide';
import { DataValue } from '@/components/DataValue';
import type { ResolvedStockMetrics } from '@/lib/scoring';
import { derivedSourced, dropSeedPlaceholderZero, overlaySourced, type Sourced } from '@/lib/types/sourced';

interface Props {
  /**
   * N1 (round 3): the server-computed seed-baseline resolution (RSC
   * props from /stock/[symbol]). The live fundamentals fetched below
   * overlay it with overlaySourced — same pick() policy as the engine:
   * only a finite, strictly-positive live value overrides the baseline.
   */
  resolved: ResolvedStockMetrics;
}

function getColor(
  value: number | null,
  threshold: number,
  inverse = false,
): 'green' | 'yellow' | 'red' | undefined {
  if (value === null) return undefined; // DataValue shows "—"; keep neutral card
  const good = inverse ? value < threshold : value > threshold;
  if (good) return 'green';
  if (Math.abs(value - threshold) < threshold * 0.2) return 'yellow';
  return 'red';
}

/**
 * Panel-level provenance chip (auditor 2026-12-25, C35): derived from the
 * PROVENANCE OF THE DISPLAYED VALUES, never from whether the fundamentals
 * fetch succeeded (the old `isLive = source !== 'static'` flag claimed
 * LIVE for a panel still showing seed-baseline values). Every displayed
 * value vendor-sourced AND carrying a disclosed observation time → LIVE;
 * every one seed → SEED; anything else (mixed, or a derived ratio whose
 * operands are not all live) → MIXED. Values that render nothing (null)
 * do not vote.
 *
 * PR-W (1d821355, C35): vendor-sourced but UNDATED values (the Screener
 * scrape carries lastUpdated null) are not LIVE — the TCS
 * key-metrics chip showed green LIVE over undated vendor-sourced figures
 * on a seed record. LIVE requires a disclosed as-of on every present
 * field.
 */
export type PanelChipState = "LIVE" | "UNSTAMPED" | "SEED" | "MIXED" | null;

export function panelChipState(
  fields: readonly Sourced<number>[],
  asOf?: string | null,
): PanelChipState {
  const present = fields.filter((f) => f.value !== null);
  if (present.length === 0) return null;
  if (present.every((f) => f.source.startsWith("vendor:"))) {
    // PR-W5.4 (auditor 2026-12-26, live `360ONE` finding, #555): every displayed
    // value may be vendor-sourced and the panel still not be LIVE. The
    // live `/api/fundamentals` body for 360ONE is
    // `{"source":"screener","lastUpdated":null,...}` — a vendor payload
    // that disclosed NO observation time. A green LIVE dot over an
    // unstamped payload is a freshness claim the data cannot support
    // (C1/Rule 16), so the panel says what it knows: vendor-sourced,
    // unstamped.
    //
    // PR-W (1d821355, C35, #542) reached the same verdict from the
    // displayed fields' own as-of. When the caller passes the payload
    // stamp (MetricsPanel passes `lastUpdated`), #555's rule decides;
    // a one-argument call falls back to the fields' disclosed as-of.
    // Either way an undated vendor set is UNSTAMPED (rendered
    // "VENDOR · NO AS-OF"), never LIVE.
    if (arguments.length >= 2) return asOf ? "LIVE" : "UNSTAMPED";
    return present.every((f) => f.asOf !== null && f.asOf !== "") ? "LIVE" : "UNSTAMPED";
  }
  if (present.every((f) => f.source === "seed")) return "SEED";
  return "MIXED";
}

/**
 * Key metrics (P0-06): the ONLY merge path is resolveStockMetrics — the
 * panel never mixes its own sources, and every number renders through
 * <DataValue> with source + as-of provenance. Derived ratios are marked
 * `derived` and claim an as-of only when their live inputs have one (R1).
 */
export function MetricsPanel({ resolved }: Props) {
  const { t } = useLanguage();
  const { fundamentals } = useFundamentals(resolved.symbol);

  if (!resolved) return null;

  // Live overlay on the server-resolved baseline (N1: the engine stays
  // server-side; overlaySourced applies the field's admissibility rule —
  // G5: the canonical field key is passed so legitimate zero/negative
  // observations override the baseline instead of being reinterpreted).
  const live = fundamentals;
  const vendor = live?.source;
  const asOf = live?.lastUpdated || null;
  const o = (base: Sourced<number>, v: number | null | undefined, field: string) =>
    overlaySourced(base, v, vendor, asOf, field);

  const s = {
    pe:      o(resolved.sourced.pe,      live?.pe,          'pe'),
    roe:     o(resolved.sourced.roe,     live?.roe,         'roe'),
    roce:    o(resolved.sourced.roce,    live?.roce,        'roce'),
    de:      o(resolved.sourced.de,      live?.debtToEquity,'de'),
    opm:     o(resolved.sourced.opm,     live?.opm,         'opm'),
    revcagr: o(resolved.sourced.revcagr, live?.revCagr3y,   'revcagr'),
    epscagr: o(resolved.sourced.epscagr, live?.epsCagr,     'epscagr'),
    // H3: live.marketCap is already ₹ Cr (the /api/fundamentals contract
    // unit) — the ÷1e7 here turned 1,577,229 Cr into 0.16, which then
    // replaced a valid 1.7M Cr baseline and exploded FCF yield to 28M %.
    mktcap:  o(resolved.sourced.mktcap,  live?.marketCap,   'mktcap'),
    bvps:    o(resolved.sourced.bvps,    live?.bookValue,   'bvps'),
    promo:   o(resolved.sourced.promo,   live?.promoterHolding, 'promo'),
    pb:      resolved.sourced.pb,
    fcfMargin: resolved.sourced.fcfMargin,
  };

  // Y4 (Round 12): a seed-sourced ZERO is the June placeholder for
  // "unknown" (the founder's live greps: "Promoter Hold0.0%",
  // "D/E Ratio0.0x" on BANDHANBNK). Lift every placeholder zero to null
  // at this boundary so <DataValue> renders "—"; a LIVE 0 (a real
  // debt-free D/E from a vendor) survives the overlay path untouched.
  const metricsSourced = {
    pe: dropSeedPlaceholderZero(s.pe),
    roe: dropSeedPlaceholderZero(s.roe),
    roce: dropSeedPlaceholderZero(s.roce),
    de: dropSeedPlaceholderZero(s.de),
    opm: dropSeedPlaceholderZero(s.opm),
    revcagr: dropSeedPlaceholderZero(s.revcagr),
    epscagr: dropSeedPlaceholderZero(s.epscagr),
    mktcap: dropSeedPlaceholderZero(s.mktcap),
    bvps: dropSeedPlaceholderZero(s.bvps),
    promo: dropSeedPlaceholderZero(s.promo),
    pb: dropSeedPlaceholderZero(s.pb),
    fcfMargin: dropSeedPlaceholderZero(s.fcfMargin),
  };

  // Y4 (Round 12): banking-sector metrics. D/E, OPM and FCF yield are
  // meaningless or distorted for banks under leverage-based accounting
  // (the seed's bank D/E 0 is a placeholder; its OPM 32-44% is a
  // non-bank formula). P/B and ROE stay — the standard bank lenses.
  // NIM and GNPA remain blocked on the banking data feed (FD-16).
  const isBank = resolved.stock.sector === 'Banking';

  const asOfOf = (...parts: Sourced<number>[]) =>
    parts.every(p => p.asOf) ? (parts.find(p => p.asOf) as Sourced<number>).asOf : null;

  // Derived valuation ratios — computed from the same sourced inputs
  // (live when a live overlay arrived, seed baseline otherwise).
  const peg: Sourced<number> = derivedSourced(
    metricsSourced.pe.value !== null && metricsSourced.epscagr.value !== null && metricsSourced.epscagr.value > 0
      ? metricsSourced.pe.value / metricsSourced.epscagr.value
      : null,
    asOfOf(s.pe, s.epscagr),
  );
  const fcfYield: Sourced<number> = derivedSourced(
    metricsSourced.mktcap.value !== null && resolved.stock.fcf > 0 && metricsSourced.mktcap.value > 0
      ? (resolved.stock.fcf / metricsSourced.mktcap.value) * 100
      : null,
    s.mktcap.asOf,
  );

  const metrics = [
    { label: 'P/E Ratio',    sourced: metricsSourced.pe,      unit: 'x',    threshold: 20,  inverse: true  },
    { label: 'ROE',          sourced: metricsSourced.roe,     unit: '%',    threshold: 15,  inverse: false },
    { label: 'ROCE',         sourced: metricsSourced.roce,    unit: '%',    threshold: 15,  inverse: false },
    // Y4: hidden for banks (isBank) — leverage accounting makes them misleading.
    { label: 'D/E Ratio',    sourced: metricsSourced.de,      unit: 'x',    threshold: 1,   inverse: true,  bankHidden: true },
    { label: 'OPM',          sourced: metricsSourced.opm,     unit: '%',    threshold: 10,  inverse: false, bankHidden: true },
    { label: 'Revenue CAGR', sourced: metricsSourced.revcagr, unit: '%',    threshold: 15,  inverse: false },
    { label: 'EPS CAGR',     sourced: metricsSourced.epscagr, unit: '%',    threshold: 15,  inverse: false },
    { label: 'Mkt Cap',      sourced: metricsSourced.mktcap,  unit: 'K Cr', threshold: 100, inverse: false, scale: 1000 },
  ].filter(m => !(isBank && m.bankHidden));

  // C35 (auditor 2026-12-25): the panel chip reads the provenance of the
  // DISPLAYED set — a successful fundamentals fetch no longer claims
  // LIVE for values the seed baseline still supplied.
  const chip = panelChipState(metrics.map((m) => m.sourced), asOf);

  return (
    <div className="card-sacred p-6">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div className="philosophy-heading text-lg">{t("common.keyMetrics")}</div>
        {chip && (
          <div
            title={
              chip === 'UNSTAMPED'
                ? `Values are vendor-sourced${vendor ? ` (${vendor})` : ''}, which disclosed no observation time — not claimed as live.`
                : undefined
            }
            data-chip={chip}
            style={{
              padding: '4px 10px',
              background: chip === 'LIVE' ? 'rgba(34,197,94,0.15)' : chip === 'SEED' ? 'rgba(148,163,184,0.15)' : 'rgba(245,158,11,0.15)',
              border: `1px solid ${chip === 'LIVE' ? 'rgba(34,197,94,0.4)' : chip === 'SEED' ? 'rgba(148,163,184,0.4)' : 'rgba(245,158,11,0.4)'}`,
              borderRadius: 6,
              fontSize: 10,
              color: chip === 'LIVE' ? '#22C55E' : chip === 'SEED' ? '#94A3B8' : '#F59E0B',
              fontWeight: 700,
              letterSpacing: 1,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', background: chip === 'LIVE' ? '#22C55E' : chip === 'SEED' ? '#94A3B8' : '#F59E0B' }} />
            {chip === 'UNSTAMPED' ? 'VENDOR · NO AS-OF' : chip}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        {metrics.map((m, idx) => {
          const display: Sourced<number> =
            m.scale && m.sourced.value !== null
              ? { ...m.sourced, value: m.sourced.value / m.scale }
              : m.sourced;
          return (
            <MetricCard
              key={idx}
              label={m.label}
              value={<DataValue sourced={display} unit={m.unit} />}
              color={getColor(m.sourced.value, m.threshold, m.inverse)}
            />
          );
        })}
      </div>

      <div className="pt-6 border-t border-border-primary">
        <div className="philosophy-subheading text-xs mb-4">{t("common.valuationSnapshot")}</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <StatGroup title="P/B Ratio" stats={[
            { label: 'Price / Book', value: <DataValue sourced={metricsSourced.pb} digits={2} unit="x" /> },
            // P1-PB-PRICE-BASIS (founder audit 2026-10-11): the P/B names
            // its price operand — the same displayed quote the header
            // renders, or the seed registry price when no quote was
            // observed. One basis, stated, never silently mixed.
            { label: 'Basis', value: (
              <span style={{ fontSize: 11, color: '#94A3B8' }}>
                {resolved.pbPriceBasis === 'displayed' ? 'on displayed price' : 'seed-price basis'}
              </span>
            ) },
          ]} />
          <StatGroup title="PEG Ratio" stats={[
            { label: 'P/E / Growth', value: <DataValue sourced={peg} digits={2} /> }
          ]} />
          {isBank ? (
            <StatGroup title="Banking note" stats={[
              { label: 'D/E · OPM · FCF yield', value: <span style={{ fontSize: 12, color: '#94A3B8' }}>hidden for banks — leverage accounting makes them misleading; NIM / GNPA arrive with the banking data feed (FD-16)</span> }
            ]} />
          ) : (
            <StatGroup title="FCF Yield" stats={[
              { label: 'FCF / Mkt Cap', value: <DataValue sourced={fcfYield} digits={2} unit="%" /> }
            ]} />
          )}
          <StatGroup title="Promoter" stats={[
            { label: 'Promoter Hold', value: <DataValue sourced={metricsSourced.promo} unit="%" /> }
          ]} />
        </div>
      </div>
    </div>
  );
}

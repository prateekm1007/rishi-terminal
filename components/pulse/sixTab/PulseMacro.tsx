'use client';

/**
 * PulseMacro — the locked design's fourth tab ("Macro & Brief"): the
 * annual structural baseline (World Bank, ANNUAL OK) split cleanly apart
 * from the withdrawn high-frequency indicators (zero 2025
 * self-contradiction), the US 3M–30Y vs India 10Y yield curve (the chart
 * badges a past-window India observation STALE with its own date — never
 * a CACHED claim), the interactive USD/INR shock slider, and the 4-column
 * archival morning brief.
 */
import { YieldCurveChart } from '@/components/pulse/YieldCurveChart';
import { FxShockSlider } from '@/components/pulse/FxShockSlider';
import { ScrollRegion } from '@/components/pulse/ScrollRegion';
import type { QuoteLike } from '@/lib/pulse/yieldCurve';

export interface WbIndicator { code: string; label: string; unit: string; value: number; year: number }
export interface WbData { country: string; source: string; fetchedAt: string; indicators: WbIndicator[] }

interface MacroIndicatorRow {
  label: string;
  value?: string | null;
  unit?: string;
  asOf?: string;
  description?: string;
  signal?: string;
}

interface BriefColumn { heading: string; body: string }

// World Bank annual values render display-rounded at the cell (the payload
// keeps the exact figure) — a raw −0.5174694602815826 is unreadable and
// jams the Value/Year columns.
function wbFmt(v: number): string {
  if (!Number.isFinite(v)) return '—';
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

interface Props {
  wbMacro: WbData | null;
  wbDone: boolean;
  withdrawn: MacroIndicatorRow[];
  yieldQuotes: Record<string, QuoteLike> | null;
  nowMs: number;
  fxBase: number | null;
  sensitivity: Array<{ sector: string; revenue: string; cost: string; inrWeak: string; inrStrong: string; bias: string; examples?: string }>;
  brief: BriefColumn[];
  regimeLabel: string;
}

export function PulseMacro({
  wbMacro, wbDone, withdrawn, yieldQuotes, nowMs, fxBase, sensitivity, brief, regimeLabel,
}: Props) {
  return (
    <section className="mp-panel" id="panel-macro" role="tabpanel" data-mp-tab="macro">
      <div className="mp-dateline">
        <span className="mp-mono">Macro &amp; Morning Brief</span>
        <span className="mp-tag mp-tag-stale">Monthly Regime Unsourced</span>
        <span className="mp-tag mp-tag-cached">World Bank annual OK</span>
      </div>
      <h1 className="mp-h1">Structural macro stays measured; monthly policy regime awaits fresh prints.</h1>
      <p className="mp-deck">
        Annual structural data (World Bank, statistical year shown per row) is split from the
        withdrawn monthly indicators so an annual figure never contradicts a withheld monthly one
        on the same screen.
      </p>

      <div className="mp-split-2 mp-sec mp-rule-top">
        <div>
          <h2 className="mp-h2">Annual structural baseline (India)</h2>
          <p className="mp-small mp-mute">Source: World Bank annual series · statistical year shown per row</p>
          <ScrollRegion className="mp-table-wrap" label="World Bank annual baseline table">
            <table className="mp-table">
              <thead>
                <tr><th>Indicator</th><th className="r">Value</th><th>Year</th><th>Cycle Status</th></tr>
              </thead>
              <tbody>
                {(wbMacro?.indicators ?? []).map((ind) => (
                  <tr key={ind.code}>
                    <td><strong>{ind.label}</strong></td>
                    <td className="r mp-mono">{wbFmt(ind.value)}{ind.unit ? ` ${ind.unit}` : ''}</td>
                    <td className="mp-mono">{ind.year}</td>
                    <td><span className="mp-tag mp-tag-cached">ANNUAL OK</span></td>
                  </tr>
                ))}
                {wbDone && (!wbMacro || (wbMacro.indicators ?? []).length === 0) ? (
                  <tr><td colSpan={4} className="mp-mute">No World Bank observation on record — nothing is estimated.</td></tr>
                ) : null}
                {!wbDone ? (
                  <tr><td colSpan={4} className="mp-mute">Loading the annual baseline…</td></tr>
                ) : null}
              </tbody>
            </table>
          </ScrollRegion>
        </div>

        <div className="mp-aside">
          <h2 className="mp-h2">High-frequency indicators (withdrawn)</h2>
          <p className="mp-small mp-mute">
            Withheld until a datable in-cycle observation lands — the regime reads
            “{regimeLabel}”.
          </p>
          <ScrollRegion className="mp-table-wrap" label="Withdrawn high-frequency indicators table">
            <table className="mp-table">
              <thead>
                <tr><th>Indicator</th><th>Disposition</th></tr>
              </thead>
              <tbody>
                {withdrawn.map((row) => (
                  <tr key={row.label}>
                    <td><strong>{row.label}</strong></td>
                    <td><span className="mp-tag mp-tag-mut">{row.asOf ? `Awaiting release (last held ${row.asOf})` : 'Awaiting release'}</span></td>
                  </tr>
                ))}
                {withdrawn.length === 0 ? (
                  <tr><td colSpan={2} className="mp-mute">No withdrawn rows configured.</td></tr>
                ) : null}
              </tbody>
            </table>
          </ScrollRegion>
        </div>
      </div>

      <div className="mp-sec mp-rule-hair">
        <YieldCurveChart quotes={yieldQuotes} nowMs={nowMs} />
        <p className="mp-caption">
          Each point carries its own observation stamp; an India 10Y observation past the cache
          window keeps its value and is badged STALE with its own date — never disguised as
          CACHED.
        </p>
      </div>

      {fxBase !== null ? (
        <div className="mp-sec mp-rule-hair">
          <FxShockSlider matrix={sensitivity as any} baseUsdInr={fxBase} />
        </div>
      ) : (
        <div className="mp-sec mp-rule-hair">
          <p className="mp-small mp-mute">
            The USD/INR shock slider needs an observed spot — no USD/INR observation is on
            record, so no shock is simulated.
          </p>
        </div>
      )}

      <div className="mp-sec mp-rule-hair">
        <h2 className="mp-h2">
          Archival morning brief
          <span className="mp-tag mp-tag-mut">STATIC REFERENCE</span>
        </h2>
        <div className="mp-cols-4">
          {brief.map((col) => (
            <div key={col.heading}>
              <h3 className="mp-h3">{col.heading}</h3>
              <p className="mp-small">{col.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

'use client';
// P2-STORYBOOK-DOCK: Pro Mode — the 6-card live KPI strip, the comparative
// chart (inline SVG — LwcSeriesChart renders ONE series and is not reusable
// for two), the filterable feed with filter pills, and — P3-BARS-REPLAY — the
// real intraday Bar Replay panel (strictly closed 10m–4H candles, zero-hindsight
// VWAP / S-R / volume, Delta Card); no upstream → its honest unavailable state,
// never a fake pane. Every `Ask Rishi →` routes through the shell's ONE handoff.
import type { ReactNode } from 'react';
import { FEED_FILTERS, type FeedCategory, type StorybookAsset } from '@/lib/storybook/assetConfig';
import { kpiContext } from '@/lib/storybook/askRishi';
import type { Pt } from '@/lib/storybook/facts';
import { seriesPath } from '@/lib/storybook/storyEvents';
import type { Tr } from '@/lib/storybook/hero';
import { BarReplayPanel } from '@/components/replay/BarReplayPanel';

export interface Kpi { label: string; value: string; unit: string | null; dateMs: number | null; observed: boolean }
export interface FeedItem { id: string; title: string; source: string; date: string | null; category: FeedCategory; url: string | null; handoff: string }
export interface ProModeProps {
  asset: StorybookAsset; symbol: string; name: string; tr: Tr; accent: string;
  kpis: readonly Kpi[];
  compare: { label: string; note: string; points: Pt[]; loading: boolean; error: boolean };
  selfPoints: Pt[];
  feed: { items: readonly FeedItem[]; filter: string; onFilter: (f: string) => void };
  extras: ReactNode;
  evidenceNote: ReactNode;
  onHandoff: (message: string) => void;
}
const W = 600, H = 160;

export function ProMode({ asset, symbol, name, tr, accent, kpis, compare, selfPoints, feed, extras, evidenceNote, onHandoff }: ProModeProps) {
  const self = seriesPath(selfPoints, W, H);
  const other = seriesPath(compare.points, W, H);
  return (
    <div className="sb-pro" data-storybook-mode-panel="pro">
      <section className="sb-kpis" aria-label={tr('pro.kpi')}>
        {kpis.map((k, i) => (
          <article key={`${k.label}-${i}`} className={`sb-kpi${k.observed ? '' : ' sb-kpi-missing'}`} data-kpi-observed={k.observed ? 'true' : 'false'}>
            <span className="sb-kpi-label">{k.label}</span>
            <span className="sb-kpi-value">{k.value}{k.unit ? <small> {k.unit}</small> : null}</span>
            <button type="button" className="sb-ask" data-ask-rishi-handoff={kpiContext(k.label, k.value, k.unit, k.dateMs)} onClick={() => onHandoff(kpiContext(k.label, k.value, k.unit, k.dateMs))}>{tr('story.ask')}</button>
          </article>
        ))}
      </section>

      <section className="sb-compare" aria-label={tr('pro.compare')}>
        <h3>{tr('pro.compare')} · {symbol} vs {compare.label}</h3>
        <p className="sb-muted">{compare.note} · {tr('pro.normalised')}</p>
        {compare.loading && <div className="sb-chart-empty">{tr('chart.loading')}</div>}
        {!compare.loading && (compare.error || (!self && !other)) && <div className="sb-chart-empty" role="status">{tr('chart.noData')}</div>}
        {(self || other) && !compare.loading && (
          <div className="sb-chart-box sb-chart-box-sm" style={{ aspectRatio: `${W} / ${H}` }}>
            <svg viewBox={`0 0 ${W} ${H}`} className="sb-chart-svg" role="img" aria-label={tr('pro.compare')}>
              {self && <path d={self.line} fill="none" stroke={accent} strokeWidth="2" />}
              {other && <path d={other.line} fill="none" stroke="#94a3b8" strokeWidth="2" strokeDasharray="4 3" />}
            </svg>
            <span className="sb-legend"><i style={{ background: accent }} /> {symbol} <i className="sb-legend-other" /> {compare.label}</span>
          </div>
        )}
        <BarReplayPanel asset={asset} symbol={symbol} name={name} />
      </section>

      {extras}

      <section className="sb-feed" aria-label={tr('pro.feed')}>
        <div className="sb-pills" role="group" aria-label={tr('pro.feedFilter')}>
          {FEED_FILTERS[asset].map((f) => (
            <button key={f} type="button" className="sb-pill" aria-pressed={feed.filter === f} onClick={() => feed.onFilter(f)}>{f}</button>
          ))}
        </div>
        {feed.items.length === 0 && <div className="sb-chart-empty" role="status">{tr('pro.noFeed')}</div>}
        <ul className="sb-feed-list" data-feed-count={feed.items.length}>
          {feed.items.map((it) => (
            <li key={it.id} className={`sb-feed-row sb-cat-${it.category.toLowerCase()}`} data-feed-category={it.category}>
              <span className="sb-feed-cat">{it.category}</span>
              {it.url ? <a href={it.url} rel="noopener noreferrer" target="_blank">{it.title}</a> : <span>{it.title}</span>}
              <span className="sb-muted">{it.source} · {it.date ?? '—'}</span>
              <button type="button" className="sb-ask" data-ask-rishi-handoff={it.handoff} onClick={() => onHandoff(it.handoff)}>{tr('story.ask')}</button>
            </li>
          ))}
        </ul>
      </section>
      <section className="sb-evidence" aria-label={tr('pro.evidence')}>{evidenceNote}</section>
    </div>
  );
}

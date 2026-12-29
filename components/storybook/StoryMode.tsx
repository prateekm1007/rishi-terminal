'use client';
// P2-STORYBOOK-DOCK: Story Mode — hero narrative, verdict badge, the chart
// with timeframe pills + turning-point dots + Story Strip, three chapter
// beats and the "Your Turn" poll. Everything rendered here arrives from the
// shell as data computed by the pure builders; this file adds no numbers.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { STORYBOOK_TIMEFRAMES, type StorybookAsset, type StorybookTimeframe } from '@/lib/storybook/assetConfig';
import { istDate, quoteText, type Pt } from '@/lib/storybook/facts';
import type { HeroNarrative, Tr } from '@/lib/storybook/hero';
import { rollUpAskRishiContext } from '@/lib/storybook/askRishi';
import { placeStoryDots, seriesPath, STORY_CHART_LAYOUT, storyEventContext, type StoryEvent } from '@/lib/storybook/storyEvents';
import { BarReplayPanel } from '@/components/replay/BarReplayPanel'; // P3-BARS-REPLAY

export interface ChartFacts { points: Pt[]; loading: boolean; error: string | null; source: string | null }
export interface StoryModeProps {
  asset: StorybookAsset; symbol: string; name: string;
  tr: Tr; accent: string;
  tf: StorybookTimeframe; onTf: (tf: StorybookTimeframe) => void;
  chart: ChartFacts;
  hero: HeroNarrative;
  verdict: { tone: 'score' | 'none'; text: string; scoresCount: number };
  verdictNote: string | null;
  events: readonly StoryEvent[];
  beats: ReadonlyArray<{ title: string; text: string }>;
  poll: { question: string; options: readonly string[]; vote: number | null; onVote: (i: number) => void };
  onHandoff: (message: string) => void;
}
type Selection = { kind: 'turn'; index: number } | { kind: 'event'; id: string };

const { w: W, h: H, pad } = STORY_CHART_LAYOUT;

export function StoryMode({ asset, symbol, name, tr, accent, tf, onTf, chart, hero, verdict, verdictNote, events, beats, poll, onHandoff }: StoryModeProps) {
  const [sel, setSel] = useState<Selection | null>(null);
  const points = chart.points;
  // 22 viewBox units ≈ 12.5 CSS px at the dock's 340px width: the 24x24 dot targets
  // (see .sb-dot) at the series' extreme points stay inside the chart box's clip.
  const path = seriesPath(points, W, H, pad);
  const dated = events.filter((e): e is StoryEvent & { t: number } => e.t !== null);
  // Dated events first, then the most prominent turning points — each only where its
  // 24x24 target clears every dot already placed, at most 8 (placeStoryDots contract).
  // The clearance follows the REAL chart width (the box is ~238 CSS px on a 320px
  // phone and ~966 px on desktop): 24 CSS px is ceil(24 · W / boxWidth) viewBox
  // units, so a narrow phone never gets overlapping targets. Dots appear only after
  // the box has been measured once (no flash of a different dot set).
  const hasSeries = path !== null; // the chart box (and so the thing to measure) exists only with a series
  const boxRef = useRef<HTMLDivElement>(null);
  const [minSep, setMinSep] = useState<number | null>(null);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setMinSep(Math.ceil((24 * W) / Math.max(1, el.clientWidth)) + 2);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasSeries]);
  const dots = minSep === null ? { turns: [], events: [] } : placeStoryDots(points, dated, STORY_CHART_LAYOUT, { minSepUnits: minSep });
  const turns = dots.turns;
  const inRange = dots.events;
  const nearest = (t: number) => { let bi = 0, bd = Infinity; points.forEach((p, i) => { const d = Math.abs(p.t - t); if (d < bd) { bd = d; bi = i; } }); return points[bi]; };

  let story: ReactNode = null;
  if (sel && sel.kind === 'turn' && turns[sel.index] && path) {
    const tp = turns[sel.index];
    const msg = rollUpAskRishiContext({ tag: tr('story.turn'), date: istDate(tp.t), numbers: [{ label: asset, value: quoteText(asset, tp.v), unit: null }], source: chart.source ? `${chart.source} series · ${tf}` : `${tf} series` });
    story = (
      <div className="sb-story-card" data-story-selected="turn">
        <strong>{tr('story.turn')} · {tr(tp.kind === 'high' ? 'story.high' : 'story.low')}</strong>
        <span>{istDate(tp.t) ?? '—'} · {quoteText(asset, tp.v)} · {tf} · {tr('chart.seriesPoint')}</span>
        <button type="button" className="sb-ask" data-ask-rishi-handoff={msg} onClick={() => onHandoff(msg)}>{tr('story.ask')}</button>
      </div>
    );
  }
  const selEvent = sel && sel.kind === 'event' ? events.find((e) => e.id === sel.id) ?? null : null;
  if (selEvent) {
    const msg = storyEventContext(selEvent, tr('story.event'));
    story = (
      <div className="sb-story-card" data-story-selected="event">
        <strong>{tr('story.event')} · {selEvent.category}</strong>
        <span>{selEvent.pubDate ?? '—'} · {selEvent.source}</span>
        <p>{selEvent.headline}</p>
        {selEvent.url && <a href={selEvent.url} rel="noopener noreferrer" target="_blank" className="sb-muted">{tr('story.openSource')}</a>}
        <button type="button" className="sb-ask" data-ask-rishi-handoff={msg} onClick={() => onHandoff(msg)}>{tr('story.ask')}</button>
      </div>
    );
  }

  return (
    <div className="sb-story" data-storybook-mode-panel="story">
      <section className="sb-hero" aria-label={tr('hero.label')}>
        <p className="sb-hero-headline">{hero.headline}</p>
        {/* Always rendered (min-height = one clause line) so late live clauses never reflow the hero. */}
        <ul className="sb-hero-clauses" data-hero-clauses={hero.clauses.length}>{hero.clauses.map((c, i) => <li key={i}>{c}</li>)}</ul>
        <div className="sb-verdict-row">
          <span className={`sb-verdict sb-verdict-${verdict.tone}`} data-verdict-badge={verdict.tone}>
            <span className="sb-verdict-label">{tr('v.label')}</span>
            <span className="sb-verdict-value">{verdict.text}</span>
            {verdict.tone === 'score' && <span className="sb-verdict-count">· {verdict.scoresCount} {tr('v.scores')}</span>}
          </span>
          {verdictNote && <span className="sb-muted sb-verdict-note">{verdictNote}</span>}
        </div>
        <p className="sb-obs">{hero.observedAt ? `${tr('c.observedUtc')} ${hero.observedAt}` : tr('c.noObservedTime')} · {symbol} · {name}</p>
      </section>

      <section className="sb-chart" aria-label={tr('chart.label')}>
        <div className="sb-pills" role="group" aria-label={tr('chart.pills')}>
          {/* P3-BARS-REPLAY: the 10m pill lives in Story Mode — it jumps to the Bar
              Replay panel mounted in the chart slot below (10m–4H candles). */}
          <button type="button" className="sb-pill" data-tf="10m" data-replay-jump="true" title={tr('chart.jumpReplay')}
            onClick={() => document.querySelector('.p3-replay')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>10m</button>
          {STORYBOOK_TIMEFRAMES.map((p) => (
            <button key={p.id} type="button" className="sb-pill" aria-pressed={p.id === tf} disabled={p.disabled}
              title={p.note ?? undefined} data-tf={p.id}
              onClick={() => { if (!p.disabled) onTf(p.id as StorybookTimeframe); }}>
              {p.label}{p.note ? <small> {p.note}</small> : null}
            </button>
          ))}
        </div>
        <div data-storybook-chart-slot data-asset={asset} data-symbol={symbol} data-tf={tf} data-dots={turns.length + inRange.length}>
          {chart.loading && <div className="sb-chart-empty" aria-live="polite">{tr('chart.loading')}</div>}
          {!chart.loading && chart.error && <div className="sb-chart-empty" role="status">{tr('chart.error')}</div>}
          {!chart.loading && !chart.error && !path && <div className="sb-chart-empty" role="status">{tr('chart.noData')}</div>}
          {path && (
            <div className="sb-chart-box" ref={boxRef} style={{ aspectRatio: `${W} / ${H}` }}>
              <svg viewBox={`0 0 ${W} ${H}`} className="sb-chart-svg" role="img" aria-label={tr('chart.label')}>
                <path d={path.area} fill={accent} fillOpacity="0.08" />
                <path d={path.line} fill="none" stroke={accent} strokeWidth="2" />
              </svg>
              {turns.map((tp, i) => (
                <button key={`t-${i}`} type="button" className="sb-dot" data-dot-kind={tp.kind} aria-pressed={sel?.kind === 'turn' && sel.index === i}
                  aria-label={`${tr(tp.kind === 'high' ? 'story.high' : 'story.low')} ${istDate(tp.t) ?? ''} ${quoteText(asset, tp.v)}`}
                  style={{ left: `${(path.xs(tp.t) / W) * 100}%`, top: `${(path.ys(tp.v) / H) * 100}%` }}
                  onClick={() => setSel({ kind: 'turn', index: i })} />
              ))}
              {inRange.map((e) => { const p = nearest(e.t as number); return (
                <button key={`e-${e.id}`} type="button" className="sb-dot sb-dot-event" data-dot-kind="event" aria-pressed={sel?.kind === 'event' && sel.id === e.id}
                  aria-label={`${tr('story.event')} ${e.pubDate ?? ''} ${e.headline}`}
                  style={{ left: `${(path.xs(p.t) / W) * 100}%`, top: `${(path.ys(p.v) / H) * 100}%` }}
                  onClick={() => setSel({ kind: 'event', id: e.id })} />
              ); })}
            </div>
          )}
        </div>
        {/* P3-BARS-REPLAY: the real intraday Bar Replay (strictly closed 10m–4H bars,
            zero-hindsight VWAP / S-R / volume, the 10m-before Delta Card). Its "Ask what
            changed →" hands the verbatim context to the dock via the shell's rishi:ask
            listener. Yahoo data renders with its own delayed observation label; no
            upstream → the honest unavailable state. */}
        <BarReplayPanel asset={asset} symbol={symbol} name={name} />
        <div className="sb-strip" data-story-strip data-event-count={dated.length}>
          <span className="sb-strip-hint">{tr('chart.slot')}</span>
          {dated.length === 0 && <span className="sb-muted" data-story-strip-empty="true">{tr('chart.noEvents')}</span>}
          {dated.slice(0, 6).map((e) => (
            <button key={e.id} type="button" className={`sb-chip sb-chip-event sb-cat-${e.category.toLowerCase()}`} onClick={() => setSel({ kind: 'event', id: e.id })}>
              {e.category} · {e.pubDate ? e.pubDate.slice(0, 10) : '—'} · {e.headline}
            </button>
          ))}
          {story}
        </div>
      </section>

      <section className="sb-beats" aria-label={tr('b.label')}>
        {beats.map((b, i) => (
          <article key={i} className="sb-beat" data-beat={i}><h3>{b.title}</h3><p>{b.text}</p></article>
        ))}
      </section>

      <section className="sb-poll" aria-label={poll.question}>
        <h3>{poll.question}</h3>
        <div className="sb-poll-options" role="group">
          {poll.options.map((o, i) => (
            <button key={i} type="button" className="sb-chip" aria-pressed={poll.vote === i} data-poll-option={i} onClick={() => poll.onVote(i)}>{o}</button>
          ))}
        </div>
        <p className="sb-muted">{tr('poll.saved')}</p>
      </section>
    </div>
  );
}
